/**
 * The single registry of "what kind of file is this", shared by every part of
 * the app that opens, saves or filters a workflow file.
 *
 * <p>Before this existed, BPMN, DMN and Form each carried their own duplicate
 * copy of the extension logic: a picker accept-map here, an `accept` string on a
 * hidden `<input>` there, a branch in the session, a branch in the recents list.
 * Adding a fourth kind would have meant touching all of them again. Everything
 * now derives from {@link FILE_FILTERS}: the native dialog's filter dropdown,
 * the `<input>` fallback's `accept`, the "unsupported file type" check, the
 * icon in the recents list and which editor a file opens in.</p>
 *
 * <p>The browser owns the presentation. `showOpenFilePicker` renders the
 * descriptions from {@link FILE_FILTERS} as a native "Files Supported" dropdown
 * and shows its own "File name:" field, so there is no dialog to build here —
 * only the list of choices to hand it, in order, with "All Supported" first.</p>
 */

/** The three things this modeler can edit. Each has exactly one extension. */
export type WorkflowFileKind = "bpmn" | "dmn" | "form";

/** One entry in the native open dialog's "Files Supported" dropdown. */
export interface FileFilterOption {
  /** Stable id, used to preselect a filter (e.g. the Import .bpmn entry). */
  id: string;
  /** What the dropdown shows, e.g. "All Supported Files". */
  label: string;
  /** Extensions for the native picker and the `<input accept>` fallback. */
  extensions: string[];
  /** Kinds this filter admits. Empty means "anything". */
  kinds: WorkflowFileKind[];
}

/** The canonical extension per kind — the one file type each kind opens in. */
export const SUPPORTED_EXTENSIONS: Readonly<Record<WorkflowFileKind, string>> = {
  bpmn: ".bpmn",
  dmn: ".dmn",
  form: ".form",
};

/**
 * The filter dropdown, in the order the dialog shows it. "All Supported" is
 * first because it is what Camunda Modeler offers and what the user asked for
 * as the default: one entry that opens all three editors.
 */
export const FILE_FILTERS: readonly FileFilterOption[] = [
  {
    id: "all-supported",
    label: "All Supported Files",
    extensions: [".bpmn", ".dmn", ".form"],
    kinds: ["bpmn", "dmn", "form"],
  },
  {
    id: "bpmn",
    label: "BPMN Diagrams",
    extensions: [".bpmn"],
    kinds: ["bpmn"],
  },
  {
    id: "dmn",
    label: "DMN Diagrams",
    extensions: [".dmn"],
    kinds: ["dmn"],
  },
  {
    id: "form",
    label: "Forms",
    extensions: [".form"],
    kinds: ["form"],
  },
  {
    // Not a kind filter but a UI convenience: reveal everything, so a user can
    // pick up a `.xml`/`.txt` export. The kind is still detected afterwards and
    // an unrecognised extension is rejected by the caller.
    id: "all-files",
    label: "All Files",
    extensions: ["*.*"],
    kinds: [],
  },
];

/** The filter a plain "Open File…" starts on. */
export const DEFAULT_FILE_FILTER_ID = "all-supported";

/** What the File System Access API accepts as an extension in an accept-map. */
const NATIVE_EXTENSION = /^\.[A-Za-z0-9]+$/;

/**
 * The MIME type each extension is advertised under. A picker accept-map is keyed
 * by MIME type, so one filter that admits several extensions needs one entry per
 * MIME type — "All Supported Files" carries `.bpmn`/`.dmn` as XML and `.form` as
 * JSON. Every extension still appears exactly once in the map, which is what the
 * spec requires.
 */
const EXTENSION_MIME: Readonly<Record<string, string>> = {
  ".bpmn": "application/xml",
  ".dmn": "application/xml",
  ".form": "application/json",
};

/** The MIME type for an extension, defaulting to XML like BPMN and DMN. */
function mimeFor(extension: string): string {
  return EXTENSION_MIME[extension] ?? "application/xml";
}

/** Look up a filter by id, falling back to the default for an unknown id. */
export function fileFilter(id?: string): FileFilterOption {
  return (
    FILE_FILTERS.find((candidate) => candidate.id === id) ??
    FILE_FILTERS.find((candidate) => candidate.id === DEFAULT_FILE_FILTER_ID)!
  );
}

/**
 * How a filter reads in one line, e.g. "All Supported Files (*.bpmn; *.dmn;
 * *.form)". This is what the dropdown entry shows in browsers that only render
 * a description, and it is what tooltips and the menu's own labels quote.
 */
export function filterLabel(filter: FileFilterOption): string {
  return `${filter.label} (${filter.extensions.join("; ")})`;
}

/** All extensions this app can open, for `<input accept>` fallbacks. */
export function acceptAttribute(filter: FileFilterOption): string {
  return filter.extensions.join(",");
}

/**
 * The accept-map for a filter: MIME type to extensions.
 *
 * <p>A filter with no expressible extension — "All Files" — produces an empty
 * map. That is deliberate and legal: the File System Access spec allows an
 * accept-type with no MIME types, and Chromium accepts it (verified by calling
 * `showOpenFilePicker` with it and getting past argument validation to the
 * user-gesture check). It is the native way of saying "no restriction", so the
 * "All Files (*.*)" entry still appears in the dropdown instead of being silently
 * dropped for being inexpressible.</p>
 */
export function acceptMapFor(filter: FileFilterOption): Record<string, string[]> {
  const accept: Record<string, string[]> = {};
  for (const extension of filter.extensions.filter((candidate) =>
    NATIVE_EXTENSION.test(candidate),
  )) {
    const mime = mimeFor(extension);
    (accept[mime] ??= []).push(extension);
  }
  return accept;
}

/**
 * The accept-types array for `showOpenFilePicker`.
 *
 * <p>Every entry in {@link FILE_FILTERS} becomes one dropdown choice, in order.
 * The native dialog shows its own "Files Supported" dropdown and preselects the
 * first entry, so "All Supported Files" leads the list for a plain Open File…
 * while a kind-scoped action (Import .dmn…) can pass its own id to have that
 * entry lead instead — the API has no "selected index" option, so order is how a
 * default is expressed.</p>
 */
export function pickerTypesForOpen(preferredId?: string): unknown[] {
  const preferred = fileFilter(preferredId);
  const ordered =
    preferred.id === DEFAULT_FILE_FILTER_ID
      ? FILE_FILTERS
      : [preferred, ...FILE_FILTERS.filter((candidate) => candidate.id !== preferred.id)];
  return ordered.map((filter) => ({
    description: filterLabel(filter),
    accept: acceptMapFor(filter),
  }));
}

/** The single picker accept-type for one kind, used by Save As. */
export function pickerTypesForKind(kind: WorkflowFileKind): unknown[] {
  const filter = fileFilter(kind);
  return [{ description: filterLabel(filter), accept: acceptMapFor(filter) }];
}

/**
 * The kind a file name implies, or null when the extension is not one this
 * modeler edits. Drives both "which editor opens it" and the validation message
 * for an unsupported pick.
 */
export function detectKind(fileName: string): WorkflowFileKind | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(SUPPORTED_EXTENSIONS.bpmn)) return "bpmn";
  if (lower.endsWith(SUPPORTED_EXTENSIONS.dmn)) return "dmn";
  if (lower.endsWith(SUPPORTED_EXTENSIONS.form)) return "form";
  return null;
}

/** The file name every kind is saved under, e.g. `Untitled Process.bpmn`. */
export function withExtension(name: string, kind: WorkflowFileKind): string {
  const extension = SUPPORTED_EXTENSIONS[kind];
  return name.toLowerCase().endsWith(extension) ? name : `${name}${extension}`;
}

/** Human label for a kind, used in validation messages. */
export const KIND_LABELS: Readonly<Record<WorkflowFileKind, string>> = {
  bpmn: "BPMN Diagram",
  dmn: "DMN Diagram",
  form: "Form",
};

/** The message shown when a picked file is not a diagram this modeler edits. */
export function unsupportedFileMessage(fileName: string): string {
  const extensions = Object.values(SUPPORTED_EXTENSIONS).join(", ");
  return `"${fileName}" is not a supported file. Supported extensions: ${extensions}.`;
}
