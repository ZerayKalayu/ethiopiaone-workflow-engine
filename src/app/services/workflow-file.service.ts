import { Injectable } from "@angular/core";
import {
  DEFAULT_FILE_FILTER_ID,
  FileFilterOption,
  WorkflowFileKind,
  acceptAttribute,
  detectKind,
  fileFilter,
  pickerTypesForKind,
  pickerTypesForOpen,
} from "./workflow-file-types";

/**
 * A file the user opened, whatever its kind. `content` is the raw text: XML for
 * `.bpmn`/`.dmn`, JSON for `.form`. `kind` is detected from the extension by the
 * service that opened it, so callers never have to branch on the file name.
 * `handle` is a FileSystemFileHandle when the browser supports the File System
 * Access API; otherwise it is null and saves fall back to downloads.
 */
export interface OpenedFile {
  fileName: string;
  content: string;
  kind: WorkflowFileKind;
  handle: any | null;
}

/** The result of a successful Save / Save As. */
export interface SavedFile {
  fileName: string;
  handle: any | null;
}

/**
 * What an Open attempt produced. Cancelling and picking an unsupported file are
 * different outcomes — the first is silence, the second needs a validation
 * message — so they are not collapsed into a single `null`.
 */
export type OpenResult =
  | { status: "cancelled" }
  | { status: "unsupported"; fileName: string }
  | { status: "opened"; file: OpenedFile };

/** One entry in the single, cross-kind recents list. */
export interface RecentFile {
  id: string;
  fileName: string;
  kind: WorkflowFileKind;
  handle: any;
  openedAt: number;
}

const FALLBACK_MIME = "application/xml";
const FORM_MIME = "application/json";
const SVG_MIME = "image/svg+xml";
const RECENT_LIMIT = 10;
const DB_NAME = "atlas-workflow-modeler";
const DB_VERSION = 2;
const RECENTS_STORE = "recents";

/**
 * Local-file I/O for the modeler, in the spirit of Camunda Modeler: one Open,
 * one Save, one Save As and one recents list, whichever of the three editors the
 * file belongs to. The kind is carried on the result rather than branching the
 * call site, so opening a file is a single code path for BPMN, DMN and Form.
 *
 * <p>Chromium browsers get true in-place saves through the File System Access
 * API, and the native dialog supplies the "File name:" field plus the
 * "Files Supported" dropdown from {@link FILE_FILTERS}. Everywhere else Open
 * uses a hidden file input and Save downloads a blob, so the app still works
 * without silently losing data.
 */
@Injectable({ providedIn: "root" })
export class WorkflowFileService {
  /** True when real open/save-to-disk is available (Chromium/Edge). */
  supportsNativeFiles(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof (window as any).showOpenFilePicker === "function" &&
      typeof (window as any).showSaveFilePicker === "function"
    );
  }

  /**
   * Opens the native picker and reports what happened.
   *
   * <p>The dialog is handed every filter in the registry so its own "Files
   * Supported" dropdown offers All Supported / BPMN / DMN / Forms / All Files; the
   * entry for `filterId` leads the list, which is how the API expresses a default.
   * A kind-scoped action (Import .dmn…) therefore opens with ".dmn" preselected.</p>
   *
   * <p>Kind detection happens here rather than at the call site: a file picked
   * through "All Files" still has to be classified, and one that is not a
   * diagram this modeler edits must be rejected — with a message — before it
   * reaches an editor.</p>
   */
  async open(filterId: string = DEFAULT_FILE_FILTER_ID): Promise<OpenResult> {
    const filter = fileFilter(filterId);
    if (!this.supportsNativeFiles()) return this.openViaInput(filter);
    try {
      const [handle] = await (window as any).showOpenFilePicker({
        multiple: false,
        types: pickerTypesForOpen(filterId),
      });
      return await this.readPicked(handle);
    } catch (err) {
      // The picker rejects with AbortError when the dialog is dismissed; that is
      // a cancellation, not a failure.
      if (isAbort(err)) return { status: "cancelled" };
      throw err;
    }
  }

  /** Writes content to an existing handle. */
  async writeToHandle(handle: any, content: string): Promise<void> {
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  /** Reads content back out of a previously opened handle. */
  async readHandle(handle: any): Promise<string> {
    const file = await handle.getFile();
    return file.text();
  }

  /**
   * Ensures we may read (and, when requested, write) a stored handle.
   * Browsers drop permission between sessions, so recents must re-ask.
   */
  async ensurePermission(handle: any, mode: "read" | "readwrite"): Promise<boolean> {
    if (!handle?.queryPermission) return true;
    const options = { mode };
    if ((await handle.queryPermission(options)) === "granted") return true;
    if ((await handle.requestPermission(options)) === "granted") return true;
    return false;
  }

  /**
   * Prompts for a location/name and writes there. The picker type follows the
   * document's own kind, so a DMN never gets saved behind a `.bpmn` filter.
   */
  async saveAs(
    content: string,
    suggestedName: string,
    kind: WorkflowFileKind,
  ): Promise<SavedFile | null> {
    if (!this.supportsNativeFiles()) {
      this.download(suggestedName, content, kind === "form" ? FORM_MIME : FALLBACK_MIME);
      return { fileName: suggestedName, handle: null };
    }
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName,
        types: pickerTypesForKind(kind),
      });
      await this.writeToHandle(handle, content);
      await this.addRecent(handle.name, kind, handle);
      return { fileName: handle.name, handle };
    } catch (err) {
      if (isAbort(err)) return null;
      throw err;
    }
  }

  /** Plain anchor download — the universal fallback for Save/Export. */
  download(fileName: string, content: string, mimeType?: string): void {
    const blob = new Blob([content], { type: mimeType || FALLBACK_MIME });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  /** Download an SVG export. */
  downloadSvg(fileName: string, svg: string): void {
    this.download(fileName, svg, SVG_MIME);
  }

  // ------------------------------------------------------- recents (one list)

  /**
   * The single recents list for every supported kind, newest first, capped at
   * {@link RECENT_LIMIT}.
   *
   * <p>Entries whose file has been moved or deleted are dropped here rather than
   * left to fail on click: `getFile()` on a stale handle rejects with
   * `NotFoundError`, which is the closest a browser gets to "does this file
   * still exist". Without this the menu fills up with dead entries that only
   * discover they are dead when picked.</p>
   */
  async listRecents(): Promise<RecentFile[]> {
    const all = await this.readAllRecents();
    const alive: RecentFile[] = [];
    for (const entry of all) {
      if (await this.stillExists(entry)) alive.push(entry);
      else await this.deleteEntry(entry.id);
    }
    return alive.sort((a, b) => b.openedAt - a.openedAt).slice(0, RECENT_LIMIT);
  }

  /** Records a file as most recently opened. No-op without a persisted handle. */
  async addRecent(fileName: string, kind: WorkflowFileKind, handle: any): Promise<void> {
    if (!handle) return;
    try {
      const db = await this.openDb();
      const record: RecentFile = {
        id: recentKey(fileName, kind),
        fileName,
        kind,
        handle,
        openedAt: Date.now(),
      };
      await this.putEntry(db, record);
      await this.trimRecents(db);
    } catch (err) {
      // Recents are a convenience: a browser without IndexedDB, a quota error or
      // a denied database must not stop the file from opening. Logged rather than
      // swallowed silently, because a broken store is otherwise invisible — the
      // list simply never appears.
      console.warn("Could not record the recent file", err);
    }
  }

  async removeRecent(id: string): Promise<void> {
    try {
      const db = await this.openDb();
      await this.deleteEntryById(db, id);
    } catch {
      // ignore
    }
  }

  // ------------------------------------------------------------------ private

  /** Turns a native-picker handle into an {@link OpenResult}. */
  private async readPicked(handle: any): Promise<OpenResult> {
    const kind = detectKind(handle.name);
    if (!kind) return { status: "unsupported", fileName: handle.name };
    const file = await handle.getFile();
    const content = await file.text();
    await this.addRecent(handle.name, kind, handle);
    return { status: "opened", file: { fileName: handle.name, content, kind, handle } };
  }

  private async stillExists(entry: RecentFile): Promise<boolean> {
    if (!entry?.handle?.getFile) return false;
    try {
      await entry.handle.getFile();
      return true;
    } catch {
      return false;
    }
  }

  private async readAllRecents(): Promise<RecentFile[]> {
    try {
      const db = await this.openDb();
      return await new Promise<RecentFile[]>((resolve, reject) => {
        const request = db
          .transaction(RECENTS_STORE, "readonly")
          .objectStore(RECENTS_STORE)
          .getAll();
        request.onsuccess = () => resolve((request.result ?? []) as RecentFile[]);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return [];
    }
  }

  private async putEntry(db: IDBDatabase, record: RecentFile): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECENTS_STORE, "readwrite");
      tx.objectStore(RECENTS_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private async deleteEntryById(db: IDBDatabase, id: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECENTS_STORE, "readwrite");
      tx.objectStore(RECENTS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private async deleteEntry(id: string): Promise<void> {
    await this.deleteEntryById(await this.openDb(), id);
  }

  /**
   * Keeps only the newest {@link RECENT_LIMIT} entries in the store.
   *
   * <p>The entries past the cut are the ones deleted — the newest slice is the
   * list being kept, so deleting it wholesale would empty the list on every
   * single open.</p>
   */
  private async trimRecents(db: IDBDatabase): Promise<void> {
    const all = await this.readAllRecents();
    const pastTheCut = all.sort((a, b) => b.openedAt - a.openedAt).slice(RECENT_LIMIT);
    if (pastTheCut.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECENTS_STORE, "readwrite");
      const store = tx.objectStore(RECENTS_STORE);
      pastTheCut.forEach((entry) => store.delete(entry.id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(RECENTS_STORE)) {
          db.createObjectStore(RECENTS_STORE, { keyPath: "id" });
          return;
        }
        // v1 kept BPMN and DMN recents in one store with no kind and no kind in
        // the key, so a decision table and a diagram could collide. Both are
        // still readable — the extension says which is which — so migrate in
        // place rather than dropping the user's history.
        const store = request.transaction!.objectStore(RECENTS_STORE);
        store.openCursor().onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
          if (!cursor) return;
          const record = cursor.value as RecentFile;
          if (!record.kind) {
            const kind = detectKind(record.fileName) ?? "bpmn";
            cursor.update({ ...record, id: recentKey(record.fileName, kind), kind });
          }
          cursor.continue();
        };
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  /** Open-via-`<input>` fallback for browsers without the File System Access API. */
  private openViaInput(filter: FileFilterOption): Promise<OpenResult> {
    return new Promise<OpenResult>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = acceptAttribute(filter);
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          resolve({ status: "cancelled" });
          return;
        }
        const kind = detectKind(file.name);
        if (!kind) {
          resolve({ status: "unsupported", fileName: file.name });
          return;
        }
        const reader = new FileReader();
        reader.onload = () =>
          resolve({
            status: "opened",
            file: {
              fileName: file.name,
              content: String(reader.result ?? ""),
              kind,
              handle: null,
            },
          });
        reader.onerror = () => resolve({ status: "cancelled" });
        reader.readAsText(file);
      };
      input.click();
    });
  }
}

/** True when an error is the picker reporting that the user dismissed it. */
function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

/**
 * Recents key. The kind is part of it because the id has to be derivable from
 * the file alone for the v1 migration to rewrite it, and because two documents
 * with the same name in different formats are two entries.
 */
function recentKey(fileName: string, kind: WorkflowFileKind): string {
  return `${kind}:${fileName.trim().toLowerCase()}`;
}
