/**
 * Dirty-flag logic for the code panels (BPMN XML, DMN XML, Form JSON).
 *
 * The panel counts as having unapplied changes only when the user has edited
 * it and its normalized content differs from `lastSyncedXml` — the XML/JSON
 * most recently loaded into the editor from the diagram, or most recently
 * applied / reverted.
 *
 * Programmatic updates (a diagram->XML refresh, an Apply, a Revert, opening a
 * document) must always refresh both the panel content AND `lastSyncedXml`
 * together, so they never set the flag. Only user edits (typing / pasting in
 * the editor) set it.
 */

/**
 * Normalize document text for dirty comparison: unify line endings
 * (`\r\n` / `\r` -> `\n`) and trim surrounding whitespace. Re-serialization by
 * bpmn-js/dmn-js (pretty-printing, auto-layout injected `bpmndi`, namespace
 * re-ordering) must not read as a user edit.
 */
export function normalizeXml(value: string): string {
  return (value ?? "").replace(/\r\n?/g, "\n").trim();
}

/**
 * True when the user-edited panel content differs from the last synced XML.
 * Used for the "modified" state and for deciding whether to show the
 * "unapplied changes" confirm before a diagram->panel refresh.
 */
export function isDocumentDirty(currentValue: string, lastSyncedXml: string): boolean {
  return normalizeXml(currentValue) !== normalizeXml(lastSyncedXml);
}
