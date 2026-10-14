import { Injectable, computed, inject, signal } from "@angular/core";
import { Observable, map, of, switchMap, tap, throwError } from "rxjs";
import { WorkflowDefinition } from "../models/workflow.model";
import { BpmnDefinition } from "../models/bpmn.model";
import { DmnDefinition } from "../models/dmn.model";
import { FormDocument, FormJsonSchema, FormJsSchema } from "../models/form.model";
import {
  buildEmptyFormSchema,
  fieldKeys,
  fromJsonSchema,
  toJsonSchema,
} from "../modeler/form-schema-codec";
import { buildDefaultBpmnXml } from "../modeler/default-bpmn-template";
import {
  buildPassportExampleXml,
  PASSPORT_EXAMPLE_NAME,
  PASSPORT_EXAMPLE_PROCESS_ID,
} from "../modeler/example-bpmn";
import {
  buildDmnExampleXml,
  DMN_EXAMPLE_DEFINITIONS_ID,
  DMN_EXAMPLE_NAME,
  slugify,
} from "../modeler/example-dmn";
import {
  buildFormExampleSchema,
  FORM_EXAMPLE_KEY,
  FORM_EXAMPLE_NAME,
} from "../modeler/example-form";
import { normaliseFormKey } from "../modeler/ethio-extensions";
import {
  CustomWorkflowService,
  DeployedDefinition,
  DeployedDmn,
  DeployedForm,
  PackageValidationReport,
  ProcessModelPackage,
  SaveFormRequest,
} from "../core/services/custom-workflow.service";
import {
  OpenedFile,
  SavedFile,
  WorkflowFileService,
} from "./workflow-file.service";
import { WorkflowFileKind, withExtension } from "./workflow-file-types";

/**
 * The outcome of a "Deploy Process Model" run: the DRAFT package that was
 * created, the validator's report for it, and the PUBLISHED package — or
 * `null` when errors in the report blocked the publish step.
 */
export interface ProcessModelDeployResult {
  created: ProcessModelPackage;
  report: PackageValidationReport;
  published: ProcessModelPackage | null;
}

/**
 * One open document shown as a tab. The session keeps the *live* document of the
 * active tab in the per-kind signals below (that is what the editors read and
 * write); a tab entry is the snapshot taken when you switch away, so switching
 * back can restore it without the editor having to survive off-screen — the
 * "re-import on switch" model, not the keep-every-editor-alive one.
 */
export interface OpenTab {
  id: string;
  kind: WorkflowFileKind;
  document: BpmnDefinition | DmnDefinition | FormDocument;
  fileName: string;
  handle: unknown | null;
  dirty: boolean;
  /**
   * The document's latest serialised content, as its editor produced it the last
   * time it was on screen. A BPMN/DMN editor only serialises itself while it
   * exists, so this is what Save All and the deploy bundle read for an off-screen
   * tab; the live document object is the source of truth while the tab is active.
   */
  content: string | null;
}

/** A tab as the strip needs it: identity and state, never the document body. */
export interface TabSummary {
  id: string;
  kind: WorkflowFileKind;
  name: string;
  fileName: string;
  dirty: boolean;
  active: boolean;
}

/**
 * Holds the single document currently open in the editor, mirroring how a
 * desktop modeler works: the file on disk is the source of truth, the in-memory
 * document is what is being edited, and `dirty` tracks unsaved edits.
 *
 * Provided at root so the document survives the welcome <-> modeler navigation.
 */
@Injectable({ providedIn: "root" })
export class WorkflowSessionService {
  private readonly files = inject(WorkflowFileService);
  private readonly engine = inject(CustomWorkflowService);

  private readonly _bpmnDocument = signal<BpmnDefinition | null>(null);
  private readonly _dmnDocument = signal<DmnDefinition | null>(null);
  private readonly _formDocument = signal<FormDocument | null>(null);
  private readonly _mode = signal<WorkflowFileKind | null>(null);
  private readonly _fileName = signal<string>("");
  private readonly _dirtyKinds = signal<ReadonlySet<WorkflowFileKind>>(
    new Set<WorkflowFileKind>(),
  );
  private readonly _deploying = signal(false);

  /**
   * The open documents, in tab order, and which one is active. The live
   * document of the active tab lives in the per-kind signals above; every other
   * tab holds a snapshot taken when it was last on screen.
   */
  private readonly _tabs = signal<OpenTab[]>([]);
  private readonly _activeTabId = signal<string | null>(null);

  /**
   * The most recently *activated* tab of each kind, by tab id.
   *
   * <p>This is what makes the deploy rule (D2) answerable: a package ships the
   * active BPMN plus the newest DMN and form, which are almost never the ones at
   * the end of the tab strip. "Last tab of this kind in the strip" would be the
   * wrong answer - activating an older tab makes it the current one without
   * moving it.</p>
   */
  private readonly _lastActiveByKind: Partial<Record<WorkflowFileKind, string>> = {};

/**
   * The file each open document is bound to. One handle and one name per kind, so
   * switching between the three editors never loses where a document came from,
   * where it saves back to, or what it is called — which is what lets Save All
   * write a document that is not the one on screen.
   */
  private readonly handles: Partial<Record<WorkflowFileKind, any>> = {};
  private readonly names: Record<WorkflowFileKind, string> = { bpmn: "", dmn: "", form: "" };
  private idCounter = 0;

  readonly bpmnDocument = this._bpmnDocument.asReadonly();
  readonly dmnDocument = this._dmnDocument.asReadonly();
  readonly formDocument = this._formDocument.asReadonly();
  /** Which document type the editor currently shows ('bpmn', 'dmn', 'form', or none). */
  readonly mode = this._mode.asReadonly();
  readonly fileName = this._fileName.asReadonly();
  readonly deploying = this._deploying.asReadonly();
  readonly activeTabId = this._activeTabId.asReadonly();

  /**
   * The open documents as the tab strip needs them. The active tab's live state
   * (its up-to-the-minute dirty flag, in particular) comes from the per-kind
   * signals, so a dot appears the moment a document is edited without waiting
   * for a switch.
   */
  readonly tabs = computed<TabSummary[]>(() => {
    const activeId = this._activeTabId();
    return this._tabs().map((tab) => {
      const active = tab.id === activeId;
      const live = active ? this.documentForKind(tab.kind) : null;
      return {
        id: tab.id,
        kind: tab.kind,
        name: live?.name ?? (tab.document as { name?: string }).name ?? tab.fileName,
        fileName: tab.fileName,
        dirty: active ? this._dirtyKinds().has(tab.kind) : tab.dirty,
        active,
      };
    });
  });

  /**
   * Unsaved edits in the *active* document. Derived from the per-kind set so
   * Save All knows exactly which of the open documents need writing, while the
   * beforeunload prompt and the toolbar dot only care about what is on screen.
   */
  readonly dirty = computed(() => {
    const mode = this._mode();
    return mode !== null && this._dirtyKinds().has(mode);
  });

  /** The document currently being edited (BPMN or DMN, per {@link mode}). */
  readonly document = this._bpmnDocument.asReadonly();

  readonly supportsNativeFiles = computed(() => this.files.supportsNativeFiles());

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", (event) => {
        if (this.hasDirtyTab()) {
          event.preventDefault();
          event.returnValue = "";
        }
      });
    }
  }

  /** Whether any open tab - active or not - has unsaved edits. */
  hasDirtyTab(): boolean {
    const activeId = this._activeTabId();
    return this._tabs().some(
      (tab) => (tab.id === activeId ? this._dirtyKinds().has(tab.kind) : tab.dirty),
    );
  }

  hasDocument(): boolean {
    return (
      this._bpmnDocument() !== null ||
      this._dmnDocument() !== null ||
      this._formDocument() !== null
    );
  }

  /** The name one kind's document is saved under, which may differ per kind. */
  fileNameFor(kind: WorkflowFileKind): string {
    return this.names[kind];
  }

  /**
   * Records a document's file name. `_fileName` only ever mirrors the active
   * kind — that is what the editor shows — while `names` keeps every kind's name
   * so an off-screen document can still be written.
   */
  private setFileName(kind: WorkflowFileKind, fileName: string): void {
    this.names[kind] = fileName;
    if (this._mode() === kind) this._fileName.set(fileName);
  }

  private setDirty(kind: WorkflowFileKind, dirty: boolean): void {
    if (this._dirtyKinds().has(kind) === dirty) return;
    const next = new Set(this._dirtyKinds());
    if (dirty) next.add(kind);
    else next.delete(kind);
    this._dirtyKinds.set(next);
  }

  /** The kinds with unsaved edits, in menu order. Drives Save All Files. */
  dirtyKinds(): WorkflowFileKind[] {
    return (["bpmn", "dmn", "form"] as WorkflowFileKind[]).filter((kind) =>
      this._dirtyKinds().has(kind),
    );
  }

  /** A brand new, unsaved diagram (the equivalent of File > New). */
  newDocument(name = "Untitled Process"): WorkflowDefinition {
    const processId = this.nextProcessId();
    const def = this.createDocument(processId, name, buildDefaultBpmnXml(processId, name));
    this.handles.bpmn = null;
    this._mode.set("bpmn");
    this.setFileName("bpmn", withExtension(name, "bpmn"));
    this.setDirty("bpmn", true);
    return def;
  }

  /** A brand new, unsaved DMN diagram (the equivalent of File > New). */
  newDmnDocument(name = "Untitled Decision"): DmnDefinition {
    const decisionId = this.nextDmnId();
    const def = this.createDmnDocument(decisionId, name, buildDefaultDmnXml(decisionId, name));
    this.handles.dmn = null;
    this._mode.set("dmn");
    this.setFileName("dmn", withExtension(name, "dmn"));
    this.setDirty("dmn", true);
    return def;
  }

  /**
   * A brand new, unsaved form (File > New File > Form).
   *
   * <p>A form has two homes, deliberately. On disk it is a `.form` file holding
   * the form-js document — that is what Save / Save As write, and what Open
   * reads. On the server it is a `form_definition` row, created as a DRAFT by
   * {@link deployForm} and versioned from there. Draft or published, the
   * server copy is not required for the file to exist.</p>
   */
  newFormDocument(name = "Untitled Form"): FormDocument {
    const formId = this.nextFormId();
    const def = this.createFormDocument(formId, name, buildEmptyFormSchema());
    this.handles.form = null;
    this._mode.set("form");
    this.setFileName("form", withExtension(name, "form"));
    this.setDirty("form", true);
    return def;
  }

  /**
   * There is deliberately no combined `adoptOpened`: the session holds state and
   * the modeler page owns the three editors, so the caller routes on
   * `file.kind` and hands the file to the matching method below. The "which
   * editor for which extension" rule lives in exactly one place — the page's
   * `adopt()` — rather than being duplicated here.
   */

  /** Adopts a BPMN file the user just opened. */
  adoptBpmnFile(file: OpenedFile): WorkflowDefinition {
    const processId = extractProcessId(file.content) ?? stripExtension(file.fileName);
    const def = this.createDocument(processId, stripExtension(file.fileName), file.content);
    this.handles.bpmn = file.handle;
    this._mode.set("bpmn");
    this.setFileName("bpmn", file.fileName);
    this.setDirty("bpmn", false);
    return def;
  }

  /** Adopts a DMN file the user just opened. */
  adoptDmnFile(file: OpenedFile): DmnDefinition {
    const decisionId = extractDmnDecisionId(file.content) ?? stripDmnExtension(file.fileName);
    const def = this.createDmnDocument(decisionId, stripDmnExtension(file.fileName), file.content);
    this.handles.dmn = file.handle;
    this._mode.set("dmn");
    this.setFileName("dmn", file.fileName);
    this.setDirty("dmn", false);
    return def;
  }

  /**
   * Adopts a `.form` file. Its content is the form-js document, which is what
   * the editor imports, so opening is a parse with no conversion.
   */
  adoptFormFile(file: OpenedFile): FormDocument {
    const name = stripFormExtension(file.fileName);
    const def = this.createFormDocument(this.nextFormId(), name, parseFormFile(file.content, name));
    this.handles.form = file.handle;
    this._mode.set("form");
    this.setFileName("form", file.fileName);
    this.setDirty("form", false);
    return def;
  }

  /** Starts a new unsaved document seeded with the worked passport example. */
  adoptExample(): WorkflowDefinition {
    const xml = buildPassportExampleXml(PASSPORT_EXAMPLE_PROCESS_ID, PASSPORT_EXAMPLE_NAME);
    const def = this.createDocument(PASSPORT_EXAMPLE_PROCESS_ID, PASSPORT_EXAMPLE_NAME, xml);
    this.handles.bpmn = null;
    this._mode.set("bpmn");
    this.setFileName("bpmn", `${PASSPORT_EXAMPLE_NAME}.bpmn`);
    this.setDirty("bpmn", true);
    return def;
  }

  /** Seeds a new unsaved DMN document with the passport service-fee table. */
  adoptExampleDmn(): DmnDefinition {
    const xml = buildDmnExampleXml();
    const def = this.createDmnDocument(DMN_EXAMPLE_DEFINITIONS_ID, DMN_EXAMPLE_NAME, xml);
    this.handles.dmn = null;
    this._mode.set("dmn");
    this.setFileName("dmn", `${DMN_EXAMPLE_NAME}.dmn`);
    this.setDirty("dmn", true);
    return def;
  }

  /**
   * Seeds a new unsaved form with the passport intake example. The key is pinned
   * to the one the BPMN example's user task binds, so opening both examples
   * yields a package that validates.
   */
  adoptExampleForm(): FormDocument {
    const def = this.createFormDocument(
      this.nextFormId(),
      FORM_EXAMPLE_NAME,
      buildFormExampleSchema(),
      FORM_EXAMPLE_KEY,
    );
    this.handles.form = null;
    this._mode.set("form");
    this.setFileName("form", `${FORM_EXAMPLE_NAME}.form`);
    this.setDirty("form", true);
    return def;
  }

  rename(name: string): void {
    if (this._mode() === "dmn") {
      this.renameDmn(name);
      return;
    }
    if (this._mode() === "form") {
      this.renameForm(name);
      return;
    }
    const def = this._bpmnDocument();
    if (!def) return;
    this._bpmnDocument.set({ ...def, name, updatedAt: new Date().toISOString() });
    this.setDirty("bpmn", true);
  }

  renameDmn(name: string): void {
    const def = this._dmnDocument();
    if (!def) return;
    this._dmnDocument.set({ ...def, name, updatedAt: new Date().toISOString() });
    this.setDirty("dmn", true);
  }

  renameForm(name: string): void {
    const def = this._formDocument();
    if (!def) return;
    this._formDocument.set({ ...def, name, updatedAt: new Date().toISOString() });
    this.setDirty("form", true);
  }

  markDirty(): void {
    this.setDirty("bpmn", true);
  }

  markDmnDirty(): void {
    this.setDirty("dmn", true);
  }

  markFormDirty(): void {
    this.setDirty("form", true);
  }

  clear(): void {
    this._bpmnDocument.set(null);
    this._dmnDocument.set(null);
    this._formDocument.set(null);
    this._mode.set(null);
    this._fileName.set("");
    this.names.bpmn = "";
    this.names.dmn = "";
    this.names.form = "";
    this._dirtyKinds.set(new Set<WorkflowFileKind>());
    this.handles.bpmn = null;
    this.handles.dmn = null;
    this.handles.form = null;
    this._tabs.set([]);
    this._activeTabId.set(null);
    this._lastActiveByKind.bpmn = undefined;
    this._lastActiveByKind.dmn = undefined;
    this._lastActiveByKind.form = undefined;
  }

  // --------------------------------------------------------------------- tabs

  /**
   * The live document of one kind, whichever signal holds it. Used by the tab
   * layer to snapshot the active document and to restore a stored one.
   */
  private documentForKind(
    kind: WorkflowFileKind,
  ): BpmnDefinition | DmnDefinition | FormDocument | null {
    if (kind === "bpmn") return this._bpmnDocument();
    if (kind === "dmn") return this._dmnDocument();
    return this._formDocument();
  }

  private setDocumentForKind(
    kind: WorkflowFileKind,
    document: BpmnDefinition | DmnDefinition | FormDocument,
  ): void {
    if (kind === "bpmn") this._bpmnDocument.set(document as BpmnDefinition);
    else if (kind === "dmn") this._dmnDocument.set(document as DmnDefinition);
    else this._formDocument.set(document as FormDocument);
  }

  /**
   * Records the document a new/open/example action just put in the live signals
   * as a brand new tab, and makes it active. Call *after* the opening action has
   * run, once the live signals hold the new document.
   */
  registerActiveTab(): void {
    const kind = this._mode();
    if (!kind) return;
    const document = this.documentForKind(kind);
    if (!document) return;

    const id = `tab_${Date.now().toString(36)}_${(this.idCounter += 1)}`;
    const tab: OpenTab = {
      id,
      kind,
      document,
      fileName: this.names[kind],
      handle: this.handles[kind] ?? null,
      dirty: this._dirtyKinds().has(kind),
      content: null,
    };
    this._tabs.set([...this._tabs(), tab]);
    this._activeTabId.set(id);
    this._lastActiveByKind[kind] = id;
  }

  /** The most recently activated tab of one kind, or null if none is open. */
  tabIdForKind(kind: WorkflowFileKind): string | null {
    return this._lastActiveByKind[kind] ?? null;
  }

  /**
   * A summary of what a Process Model deploy would ship: the BPMN that has to be
   * active, and the newest DMN and form alongside it.
   *
   * <p>Each entry names the tab it came from, so the choice can be shown to the
   * user before anything is sent - the whole point of fixing D2 is that the set
   * is unambiguous *and visible* rather than merely defined.</p>
   */
  deploySelection(): {
    bpmn: TabSummary | null;
    dmn: TabSummary | null;
    form: TabSummary | null;
  } {
    const summary = (kind: WorkflowFileKind): TabSummary | null => {
      const id = this._lastActiveByKind[kind];
      if (id === undefined) return null;
      return this.tabs().find((tab) => tab.id === id) ?? null;
    };
    return { bpmn: summary("bpmn"), dmn: summary("dmn"), form: summary("form") };
  }

  /**
   * Records the content a tab's editor last produced. The caller supplies it,
   * because only the editor that had the document mounted can serialise it; this
   * is what lets an off-screen tab be saved without switching back to it.
   */
  setTabContent(id: string, content: string | null): void {
    this._tabs.update((tabs) =>
      tabs.map((tab) => (tab.id === id ? { ...tab, content } : tab)),
    );
  }

  /** The stored content of a tab, or null if it never came off an editor. */
  tabContent(id: string): string | null {
    return this._tabs().find((tab) => tab.id === id)?.content ?? null;
  }

  /** Copies the live editing state of the active tab back into its entry. */
  snapshotActiveTab(): void {
    const id = this._activeTabId();
    const kind = this._mode();
    if (id === null || kind === null) return;
    const document = this.documentForKind(kind);
    if (!document) return;

    this._tabs.set(
      this._tabs().map((tab) =>
        tab.id === id
          ? {
              ...tab,
              kind,
              document,
              fileName: this.names[kind],
              handle: this.handles[kind] ?? null,
              dirty: this._dirtyKinds().has(kind),
            }
          : tab,
      ),
    );
  }

  /** Loads a stored tab into the live signals, so the editors re-import it. */
  private loadTab(tab: OpenTab): void {
    this.setDocumentForKind(tab.kind, tab.document);
    this.handles[tab.kind] = tab.handle;
    this.names[tab.kind] = tab.fileName;
    this._mode.set(tab.kind);
    this._fileName.set(tab.fileName);
    // The live dirty set describes the *active* document only, so it is rebuilt
    // from this tab rather than filtered - a dirty BPMN left behind by a previous
    // tab must not keep marking the toolbar while a clean DMN is on screen.
    this._dirtyKinds.set(new Set<WorkflowFileKind>(tab.dirty ? [tab.kind] : []));
    this._activeTabId.set(tab.id);
    this._lastActiveByKind[tab.kind] = tab.id;
  }

  /**
   * Makes one tab active. The outgoing tab's live state is snapshotted first so
   * its unsaved edits are not lost, then the target is restored. Returns false
   * when the tab is already active or unknown, so the caller can skip the
   * editor refresh it would otherwise do.
   */
  activateTab(id: string): boolean {
    if (id === this._activeTabId()) return false;
    const tab = this._tabs().find((candidate) => candidate.id === id);
    if (!tab) return false;
    this.snapshotActiveTab();
    this.loadTab(tab);
    return true;
  }

  /**
   * Closes one tab. When it was the active one, the nearest neighbour is
   * activated; when it was the last, the session is cleared. The caller owns the
   * unsaved-changes confirmation.
   */
  closeTab(id: string): void {
    const tabs = this._tabs();
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;

    const wasActive = this._activeTabId() === id;
    const remaining = tabs.filter((tab) => tab.id !== id);
    this._tabs.set(remaining);

    // A closed tab must not stay the remembered "current" one for its kind; the
    // MRU is derived by id, so pointing at a tab that no longer exists would make
    // deploySelection() silently skip that kind entirely.
    for (const kind of ["bpmn", "dmn", "form"] as WorkflowFileKind[]) {
      if (this._lastActiveByKind[kind] === id) {
        const next = remaining.filter((tab) => tab.kind === kind).pop();
        this._lastActiveByKind[kind] = next?.id;
      }
    }

    if (!wasActive) return;
    if (remaining.length === 0) {
      this.clear();
      return;
    }
    this.loadTab(remaining[Math.min(index, remaining.length - 1)]);
  }

  /** Whether one tab has unsaved edits, for the close prompt. */
  isTabDirty(id: string): boolean {
    const tab = this._tabs().find((candidate) => candidate.id === id);
    if (!tab) return false;
    return tab.id === this._activeTabId()
      ? this._dirtyKinds().has(tab.kind)
      : tab.dirty;
  }

  /** Merges a change into one tab's stored entry. */
  private patchTab(id: string, patch: Partial<OpenTab>): void {
    this._tabs.update((tabs) => tabs.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)));
  }

  /**
   * Writes one **off-screen** tab to its backing file.
   *
   * <p>The per-kind writers deliberately read the live document, because Save and
   * Save As only ever act on what is on screen. An off-screen tab has no editor
   * and its document is not the live one, so it is written from its own stored
   * entry instead - which is why the whole tab model carries `handle`, `fileName`
   * and `content` per tab rather than per kind.</p>
   *
   * <p>A tab with no handle (anything from New or an Example) has no file to write
   * back to, so it is routed through the same picker Save As uses. The caller
   * supplies the content: only an editor that had the document mounted could have
   * produced it, and the caller captures it as the tab goes off screen.</p>
   */
  async saveTab(tabId: string, content: string): Promise<SavedFile | null> {
    const tab = this._tabs().find((candidate) => candidate.id === tabId);
    if (!tab) return null;

    if (!tab.handle) {
      const fallback = this.withFallbackId(tab);
      const saved = await this.files.saveAs(content, tab.fileName || fallback, tab.kind);
      if (!saved) return null;
      await this.files.addRecent(saved.fileName, tab.kind, saved.handle);
      this.patchTab(tabId, {
        handle: saved.handle,
        fileName: saved.fileName,
        dirty: false,
        document: this.withWrittenContent(tab, content),
      });
      return saved;
    }

    await this.files.writeToHandle(tab.handle as any, content);
    await this.files.addRecent(tab.fileName, tab.kind, tab.handle);
    this.patchTab(tabId, {
      dirty: false,
      document: this.withWrittenContent(tab, content),
    });
    return { fileName: tab.fileName, handle: tab.handle };
  }

  /** The document's own id, for a Save As that has no earlier file name. */
  private withFallbackId(tab: OpenTab): string {
    const document = tab.document as any;
    const id = document?.processId ?? document?.decisionTableId ?? document?.id ?? tab.kind;
    return withExtension(String(id), tab.kind);
  }

  /**
   * A form's schema *is* its file content, so a written form changes nothing
   * about the document; a BPMN/DMN stores what was written as its XML.
   */
  private withWrittenContent(
    tab: OpenTab,
    content: string,
  ): BpmnDefinition | DmnDefinition | FormDocument {
    if (tab.kind === "form") return tab.document;
    return {
      ...(tab.document as BpmnDefinition | DmnDefinition),
      xml: content,
      updatedAt: new Date().toISOString(),
    } as BpmnDefinition | DmnDefinition;
  }

  /**
   * Saves the active document to its backing file. When it has none yet
   * (new/example, or a browser without the File System Access API) this falls
   * back to Save As. Returns null if the user cancelled the picker.
   */
  async save(content: string): Promise<SavedFile | null> {
    const kind = this._mode();
    if (!kind) return null;
    return this.writeKind(kind, content);
  }

  /** Prompts for a location and writes the active document there. */
  async saveAs(content: string): Promise<SavedFile | null> {
    const kind = this._mode();
    if (!kind) return null;
    if (kind === "form") return this.saveAsForm(content);
    if (kind === "dmn") return this.saveAsDmn(content);
    return this.saveAsBpmn(content);
  }

  /**
   * Routes one kind's content to that kind's writer. Saving is per document, not
   * per editor: each writer uses its own handle, its own file name and its own
   * serializer fallback, so the active editor is never involved.
   */
  private writeKind(kind: WorkflowFileKind, content: string): Promise<SavedFile | null> {
    if (kind === "form") return this.writeForm(content);
    if (kind === "dmn") return this.writeDmn(content);
    return this.writeBpmn(content);
  }

  /**
   * Writes every open tab with unsaved edits, leaving the editor and the active
   * tab exactly where they were.
   *
   * <p>Content is supplied per **tab id**: the on-screen tab is serialised live,
   * while every off-screen tab is written from the content its editor produced the
   * last time it was on screen - the state the user left it in. Each tab is written
   * with its own handle, file name and serializer, so one kind's output can never
   * land in another kind's file. Tabs with nothing to save are skipped, and a
   * cancelled picker for one document does not stop the others.</p>
   *
   * @param contents serialised content per tab id, for the tabs that are dirty.
   * @returns the file names written, in tab order.
   */
  async saveAll(contents: Record<string, string>): Promise<string[]> {
    const written: string[] = [];
    for (const tab of this._tabs()) {
      const content = contents[tab.id];
      if (content === undefined) continue;
      if (!this.isTabDirty(tab.id)) continue;

      const saved =
        tab.id === this._activeTabId()
          ? await this.writeKind(tab.kind, content)
          : await this.saveTab(tab.id, content);
      if (saved) written.push(saved.fileName);
    }
    return written;
  }

  /** Saves the current BPMN document to its backing handle (or Save As). */
  private async writeBpmn(content: string): Promise<SavedFile | null> {
    const def = this._bpmnDocument();
    if (!def) return null;

    const handle = this.handles.bpmn;
    if (handle) {
      await this.files.writeToHandle(handle, content);
      await this.files.addRecent(this.names.bpmn, "bpmn", handle);
      this.afterWrite(def, content);
      return { fileName: this.names.bpmn, handle };
    }

return this.saveAsBpmn(content);
  }

  /** Saves the current DMN document to its backing handle (or Save As). */
  private async writeDmn(content: string): Promise<SavedFile | null> {
    const def = this._dmnDocument();
    if (!def) return null;

    const handle = this.handles.dmn;
    if (handle) {
      await this.files.writeToHandle(handle, content);
      await this.files.addRecent(this.names.dmn, "dmn", handle);
      this.afterWriteDmn(def, content);
      return { fileName: this.names.dmn, handle };
    }

return this.saveAsDmn(content);
  }

  /** Saves the current form document to its backing handle (or Save As). */
  private async writeForm(content: string): Promise<SavedFile | null> {
    const def = this._formDocument();
    if (!def) return null;

    const handle = this.handles.form;
    if (handle) {
      await this.files.writeToHandle(handle, content);
      await this.files.addRecent(this.names.form, "form", handle);
      this.afterWriteForm(content);
      return { fileName: this.names.form, handle };
    }

return this.saveAsForm(content);
  }

  /** Prompts for a BPMN location and writes the XML there. */
  private async saveAsBpmn(content: string): Promise<SavedFile | null> {
    const def = this._bpmnDocument();
    if (!def) return null;

    const suggested = this.suggestedName("bpmn", def.processId);
    const saved = await this.files.saveAs(content, suggested, "bpmn");
    if (!saved) return null;

    this.handles.bpmn = saved.handle;
    this.setFileName("bpmn", saved.fileName);
    this.afterWrite(def, content);
    return saved;
  }

  /** Prompts for a DMN location and writes the XML there. */
  private async saveAsDmn(content: string): Promise<SavedFile | null> {
    const def = this._dmnDocument();
    if (!def) return null;

    const suggested = this.suggestedName("dmn", def.decisionTableId);
    const saved = await this.files.saveAs(content, suggested, "dmn");
    if (!saved) return null;

    this.handles.dmn = saved.handle;
    this.setFileName("dmn", saved.fileName);
    this.afterWriteDmn(def, content);
    return saved;
  }

  /** Prompts for a `.form` location and writes the form-js document there. */
  private async saveAsForm(content: string): Promise<SavedFile | null> {
    const def = this._formDocument();
    if (!def) return null;

    const suggested = this.suggestedName("form", def.id);
    const saved = await this.files.saveAs(content, suggested, "form");
    if (!saved) return null;

    this.handles.form = saved.handle;
    this.setFileName("form", saved.fileName);
    this.afterWriteForm(content);
    return saved;
  }

  /**
   * The name to offer in a Save As dialog: whatever is already open, or the
   * document's own id with the extension for its kind.
   */
  private suggestedName(kind: WorkflowFileKind, fallback: string): string {
    const current = this.names[kind];
    if (current) return current;
    return withExtension(fallback, kind);
  }

  /**
   * Promotes the current diagram to a new engine version. The document is the
   * source of truth, so the XML passed here is exactly what gets deployed.
   */
  deploy(xml: string): Observable<WorkflowDefinition> {
    const def = this._bpmnDocument();
    if (!def) throw new Error("No document is open");

    this._deploying.set(true);
    return this.engine
      .deployDefinition({
        definitionKey: def.processId,
        name: def.name,
        bpmnXml: xml,
      })
      .pipe(
        map((deployed) => this.applyDeployment(def, xml, deployed)),
        tap({
          next: (updated) => this._bpmnDocument.set(updated),
          finalize: () => this._deploying.set(false),
        }),
      );
  }

  /**
   * Records the editor's latest document. Called on every form-js `changed`
   * event, so the session always holds the exact schema that deploy will send.
   */
  updateFormSchema(schema: FormJsSchema): void {
    const def = this._formDocument();
    if (!def) return;
    this._formDocument.set({ ...def, schema, updatedAt: new Date().toISOString() });
    this.markFormDirty();
  }

  /**
   * Anchors the form to a catalog service. Required before the first deploy:
   * the backend rejects a form whose service id is not in `public_service`, and
   * there is no default we could guess.
   */
  setFormService(serviceId: string, serviceType?: string): void {
    const def = this._formDocument();
    if (!def) return;
    // The type is edited in its own field; omitting it here must not clear a
    // type that was already set, or every keystroke in the service-id box would
    // silently turn a per-type form back into a service-wide one.
    this._formDocument.set({ ...def, serviceId, serviceType: serviceType ?? def.serviceType });
  }

  /**
   * Scopes the form to one service type (the backend's type <em>code</em>,
   * upper-cased server-side). Blank means the form applies to every type of the
   * service - a different document, with its own version chain.
   */
  setFormServiceType(serviceType: string): void {
    const def = this._formDocument();
    if (!def) return;
    this._formDocument.set({ ...def, serviceType: serviceType || undefined });
  }

  /**
   * Sets the form's stable key - what a user task names in
   * `<ethio:formDefinition formKey="..."/>`. Normalised here exactly as the
   * backend normalises it, because the package validator compares the two
   * case-sensitively at publish time.
   */
  setFormKey(formKey: string): void {
    const def = this._formDocument();
    if (!def) return;
    this._formDocument.set({ ...def, formKey: normaliseFormKey(formKey) ?? undefined });
  }

  /**
   * Creates the form on the server as a DRAFT.
   *
   * The form-js document is converted to the JSON Schema the backend stores on
   * the way out. There is no update call: the backend versions a form by
   * appending a new DRAFT row for the same `(serviceId, serviceType)` and never
   * edits a live one, so each deploy is another POST and another version.
   */
  deployForm(): Observable<FormDocument> {
    const def = this._formDocument();
    if (!def) throw new Error("No form is open");
    if (!def.serviceId) {
      throw new Error("Select the service this form belongs to before deploying");
    }

    this._deploying.set(true);
    const jsonSchema = toJsonSchema(def.schema);
    const request: SaveFormRequest = {
      serviceId: def.serviceId,
      serviceType: def.serviceType,
      title: def.name,
      formKey: def.formKey,
      schema: jsonSchema,
      // Identity mapping: each field feeds the process variable of the same
      // name. An explicit map (rather than an empty one, which means the same
      // thing) keeps what the citizen submits inspectable in the database.
      variableMapping: Object.fromEntries(fieldKeys(jsonSchema).map((key) => [key, key])),
    };

    return this.engine.createForm(request).pipe(
      map((deployed) => this.applyFormDeployment(def, deployed)),
      tap({
        next: (updated) => {
          this._formDocument.set(updated);
          this.setDirty("form", false);
        },
        finalize: () => this._deploying.set(false),
      }),
    );
  }

  /**
   * Promotes the form to PUBLISHED, which is the state the publication gate in
   * `WfPackageService` requires before a package may reference it. Publishing
   * retires the previous published version of the same (service, type) pair.
   */
  publishForm(): Observable<FormDocument> {
    const def = this._formDocument();
    if (!def) throw new Error("No form is open");
    if (!def.serverId) throw new Error("Deploy the form before publishing it");

    this._deploying.set(true);
    return this.engine.publishForm(def.serverId).pipe(
      map((published) => ({
        ...def,
        deployed: true,
        status: published.status,
        version: published.version ?? def.version,
        updatedAt: new Date().toISOString(),
      })),
      tap({
        next: (updated) => this._formDocument.set(updated),
        finalize: () => this._deploying.set(false),
      }),
    );
  }

  /**
   * One click ships the whole process model: create the package from the BPMN,
   * the DMN it calls (when one is supplied — DMN and Form are both optional) and
   * the open form, run the backend's cross-document validation, and publish only
   * when no errors remain.
   *
   * <p>The BPMN XML is passed in freshly serialised by the page's editor,
   * because the on-screen document is the source of truth; the DMN comes
   * from the argument for the same reason. The form is taken from the
   * session as form-js keeps it current on every keystroke. A report with
   * errors still resolves (never rejects) with `published: null`, so the
   * caller can show the findings rather than an error toast.</p>
   */
  deployProcessModel(bpmnXml: string, dmnXml?: string | null): Observable<ProcessModelDeployResult> {
    const bpmn = this._bpmnDocument();
    if (!bpmn) return throwError(() => new Error("No BPMN document is open"));
    if (!bpmnXml || !bpmnXml.trim()) {
      return throwError(() => new Error("The diagram is empty - draw a process first"));
    }

    const body = new FormData();
    body.append("bpmn", new Blob([bpmnXml], { type: "application/xml" }), `${bpmn.processId || "process"}.bpmn`);
    // DMN is optional: attach a decision graph only when one was supplied.
    if (dmnXml && dmnXml.trim()) {
      body.append("dmn", new Blob([dmnXml], { type: "application/xml" }), "decision.dmn");
    }

    const form = this._formDocument();
    if (form) {
      if (!form.serviceId) {
        return throwError(
          () => new Error("Select the service this form belongs to before deploying the process model"),
        );
      }
      const jsonSchema = toJsonSchema(form.schema);
      const draft = {
        serviceId: form.serviceId,
        ...(form.serviceType ? { serviceType: form.serviceType } : {}),
        title: form.name,
        // The key the diagram's user task references; without it the package
        // validator cannot resolve <ethio:formDefinition formKey> and the
        // tasklist's by-key lookup would 404 after publish.
        ...(form.formKey ? { formKey: form.formKey } : {}),
        schema: jsonSchema,
        // Identity mapping, same rule as the standalone form deploy: each
        // field feeds the process variable of the same name.
        variableMapping: Object.fromEntries(fieldKeys(jsonSchema).map((key) => [key, key])),
      };
      body.append("form", new Blob([JSON.stringify(draft)], { type: "application/json" }), "form.json");
    }

    body.append("packageKey", bpmn.processId);
    body.append("name", bpmn.name || bpmn.processId);

    this._deploying.set(true);
    return this.engine.createPackage(body).pipe(
      switchMap((created) =>
        this.engine.validatePackage(created.id).pipe(
          switchMap((report) =>
            report.errors.length > 0
              ? of({ created, report, published: null })
              : this.engine.publishPackage(created.id).pipe(
                  map((published) => ({ created, report, published })),
                ),
          ),
        ),
      ),
      tap({ finalize: () => this._deploying.set(false) }),
    );
  }

  /**
   * Replaces the open form with a stored one, rebuilding the form-js document
   * from the JSON Schema the backend holds. This is the other half of
   * {@link deployForm}: the schema that goes out is the schema that comes back,
   * so a published form can be re-opened rather than only inspected.
   */
  loadForm(id: number): Observable<FormDocument> {
    this._deploying.set(true);
    return this.engine.getForm(id).pipe(
      map((form) => {
        const schema = form.schema ?? { type: "object", properties: {} };
        return {
          ...this.createFormDocument(
            this.nextFormId(),
            form.title ?? `Form ${form.id}`,
            fromJsonSchema(schema as FormJsonSchema),
          ),
          serverId: form.id,
          serviceId: form.serviceId,
          serviceType: form.serviceType ?? undefined,
          // What the server actually stores; an empty key on a pre-V45 row
          // stays empty rather than being re-derived from the title.
          formKey: form.formKey ?? undefined,
          version: form.version,
          lastDeployedVersion: form.version,
          deployed: true,
          status: form.status,
        };
      }),
      tap({
        next: (def) => {
          this._formDocument.set(def);
          this.setFileName("form", withExtension(def.name, "form"));
          this.setDirty("form", false);
        },
        finalize: () => this._deploying.set(false),
      }),
    );
  }

  /** Every form on the server, newest version first as the server returns them. */
  listForms() {
    return this.engine.listForms();
  }

  /**
   * Deploys the open DMN graph as a new version of itself.
   *
   * The key is left to the server, which takes it from the document's
   * `<definitions id>` - the same key the engine later resolves a decision
   * against, so deriving it here would only create a second opinion.
   */
  deployDmn(xml: string): Observable<DmnDefinition> {
    const def = this._dmnDocument();
    if (!def) throw new Error("No DMN document is open");

    this._deploying.set(true);
    return this.engine.deployDmn({ dmnXml: xml, name: def.name }).pipe(
      map((deployed) => this.applyDmnDeployment(def, xml, deployed)),
      tap({
        next: (updated) => {
          this._dmnDocument.set(updated);
          this.setDirty("dmn", false);
        },
        finalize: () => this._deploying.set(false),
      }),
    );
  }

  /**
   * Marks the deployed graph active for its key. A freshly deployed graph is
   * already active, so this is only meaningful after a newer version was
   * deactivated - but the call is idempotent, which makes it safe to always
   * offer.
   */
  publishDmn(): Observable<DmnDefinition> {
    const def = this._dmnDocument();
    if (!def) throw new Error("No DMN document is open");
    if (!def.serverId) throw new Error("Deploy the decision table before publishing it");

    this._deploying.set(true);
    return this.engine.publishDmn(def.serverId).pipe(
      map((published) => ({
        ...def,
        deployed: true,
        active: published.active,
        decisionTableId: published.dmnKey ?? def.decisionTableId,
        version: published.version ?? def.version,
        updatedAt: new Date().toISOString(),
      })),
      tap({
        next: (updated) => this._dmnDocument.set(updated),
        finalize: () => this._deploying.set(false),
      }),
    );
  }

  /** Every decision id a `<businessRuleTask>` can call right now. */
  listCallableDecisions() {
    return this.engine.listCallableDecisions();
  }

  private applyDmnDeployment(
    def: DmnDefinition,
    xml: string,
    deployed: DeployedDmn,
  ): DmnDefinition {
    return {
      ...def,
      xml,
      dmnKey: deployed.dmnKey ?? def.dmnKey,
      decisionIds: deployed.decisionIds ?? def.decisionIds,
      version: deployed.version,
      deployed: true,
      active: deployed.active,
      lastDeployedVersion: deployed.version,
      serverId: deployed.id,
      updatedAt: new Date().toISOString(),
    };
  }

  private applyFormDeployment(def: FormDocument, deployed: DeployedForm): FormDocument {
    return {
      ...def,
      serverId: deployed.id,
      version: deployed.version,
      lastDeployedVersion: deployed.version,
      deployed: true,
      status: deployed.status,
      updatedAt: new Date().toISOString(),
    };
  }

  private afterWrite(def: BpmnDefinition, xml: string): void {
    this._bpmnDocument.set({
      ...def,
      xml,
      updatedAt: new Date().toISOString(),
    });
    this.setDirty("bpmn", false);
  }

  private afterWriteDmn(def: DmnDefinition, xml: string): void {
    this._dmnDocument.set({
      ...def,
      xml,
      updatedAt: new Date().toISOString(),
    });
    this.setDirty("dmn", false);
  }

  /**
   * A form's schema *is* its file content, so writing it back changes nothing
   * about the document — only its dirty flag.
   */
  private afterWriteForm(_content: string): void {
    this.setDirty("form", false);
  }

  private applyDeployment(
    def: BpmnDefinition,
    xml: string,
    deployed: DeployedDefinition,
  ): BpmnDefinition {
    return {
      ...def,
      xml,
      version: deployed.version,
      deployed: true,
      lastDeployedVersion: deployed.version,
      serverId: deployed.id,
      updatedAt: new Date().toISOString(),
    };
  }

  private createDocument(
    processId: string,
    name: string,
    xml: string,
  ): BpmnDefinition {
    const now = new Date().toISOString();
    const existing = this._bpmnDocument();
    const def: BpmnDefinition = {
      id: `${processId}_${Date.now()}`,
      processId,
      name,
      xml,
      version: existing?.processId === processId ? existing.version : 1,
      createdAt: now,
      updatedAt: now,
      deployed: existing?.processId === processId ? existing.deployed : false,
      lastDeployedVersion:
        existing?.processId === processId ? existing.lastDeployedVersion : undefined,
      serverId: existing?.processId === processId ? existing.serverId : undefined,
    };
    this._bpmnDocument.set(def);
    return def;
  }

  private createDmnDocument(
    decisionId: string,
    name: string,
    xml: string,
  ): DmnDefinition {
    const now = new Date().toISOString();
    const existing = this._dmnDocument();
    const def: DmnDefinition = {
      id: `${decisionId}_${Date.now()}`,
      decisionTableId: decisionId,
      name,
      xml,
      version: existing?.decisionTableId === decisionId ? existing.version : 1,
      createdAt: now,
      updatedAt: now,
      deployed: existing?.decisionTableId === decisionId ? existing.deployed : false,
      lastDeployedVersion:
        existing?.decisionTableId === decisionId ? existing.lastDeployedVersion : undefined,
      serverId: existing?.decisionTableId === decisionId ? existing.serverId : undefined,
    };
    this._dmnDocument.set(def);
    return def;
  }

  private nextProcessId(): string {
    this.idCounter += 1;
    return `Process_${Date.now().toString(36)}_${this.idCounter}`;
  }

  private nextDmnId(): string {
    this.idCounter += 1;
    return `DecisionTable_${Date.now().toString(36)}_${this.idCounter}`;
  }

  private createFormDocument(
    formId: string,
    name: string,
    schema: FormJsSchema,
    formKey?: string,
  ): FormDocument {
    const now = new Date().toISOString();
    const def: FormDocument = {
      id: formId,
      name,
      schema,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deployed: false,
      // The convention from the design: a new form's key defaults to a slug of
      // its title, canonicalised the way the backend will store it. It stays
      // editable (and clearable) in the form strip. A caller may pin an explicit
      // key instead - the examples do, because their keys are fixed by the
      // diagram that binds them.
      formKey: normaliseFormKey(formKey ?? slugify(name)) ?? undefined,
    };
    this._formDocument.set(def);
    return def;
  }

  private nextFormId(): string {
    this.idCounter += 1;
    return `Form_${Date.now().toString(36)}_${this.idCounter}`;
  }
}

/**
 * Extract the process ID from BPMN XML.
 */
export function extractProcessId(xml: string): string | null {
  const match =
    xml.match(/<bpmn:process[^>]*\sid="([^"]+)"/) ?? xml.match(/<process[^>]*\sid="([^"]+)"/);
  return match?.[1] ?? null;
}

/**
 * Strip the .bpmn or .xml extension from a filename.
 */
export function stripExtension(fileName: string): string {
  return fileName.replace(/\.(bpmn|xml)$/i, "");
}

/**
 * Extract the decision table ID from DMN XML.
 */
export function extractDmnDecisionId(xml: string): string | null {
  const match =
    xml.match(/<decision[^>]*\sid="([^"]+)"/) ?? xml.match(/<dmn:decision[^>]*\sid="([^"]+)"/);
  return match?.[1] ?? null;
}

/**
 * Strip the .dmn or .xml extension from a filename.
 */
export function stripDmnExtension(fileName: string): string {
  return fileName.replace(/\.dmn$/i, "");
}

/** Strip the .form extension from a filename. */
export function stripFormExtension(fileName: string): string {
  return fileName.replace(/\.form$/i, "");
}

/**
 * Serialise the open form's schema as the `.form` file's content — the form-js
 * document, pretty-printed so a diff of two saves is readable. Deploy converts
 * the same schema to JSON Schema on the way out; the file keeps the authoring
 * shape so a round trip through disk cannot lose layout.
 */
export function serializeFormSchema(schema: FormJsSchema): string {
  return `${JSON.stringify(schema, null, 2)}\n`;
}

/**
 * Parse a `.form` file into a form-js schema.
 *
 * <p>A file that is not JSON, or is JSON without a `components` array, is not a
 * form this editor can import — so it is reported rather than silently opened as
 * an empty form, which would look like the user's work had been replaced by a
 * blank canvas.</p>
 */
export function parseFormFile(content: string, fileName: string): FormJsSchema {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error(`"${fileName}" is not a valid form: the file is not valid JSON.`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`"${fileName}" is not a valid form: expected a form-js document.`);
  }
  const schema = parsed as FormJsSchema;
  if (!Array.isArray(schema.components)) {
    throw new Error(`"${fileName}" is not a valid form: it has no "components" list.`);
  }
  return schema;
}

/**
 * Build default DMN XML for a new decision table. Valid DMN 1.3: a
 * `dmn:decision` with a nested `dmn:decisionTable` and the OMG 20191111
 * namespace (this is what dmn-moddle registers; the older
 * `.../20191101/dmn.xsd` namespace fails to parse).
 */
export function buildDefaultDmnXml(decisionId: string, name: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"
             id="Definitions_${decisionId}"
             name="${name}"
             namespace="https://ethiopiaone.io/dmn">
  <decision id="${decisionId}" name="${name}">
    <decisionTable id="${decisionId}_Table" hitPolicy="FIRST">
      <input id="${decisionId}_Input1" label="Input 1">
        <inputExpression id="${decisionId}_Expression1" typeRef="string">
          <text>input1</text>
        </inputExpression>
      </input>
      <output id="${decisionId}_Output1" name="Output" typeRef="string"/>
      <rule id="${decisionId}_Rule1">
        <inputEntry id="${decisionId}_Entry1_1"><text>"value1"</text></inputEntry>
        <outputEntry id="${decisionId}_Out1_1"><text>"result1"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>`;
}



