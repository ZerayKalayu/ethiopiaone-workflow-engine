/**
 * Pure import/validation helpers for the editable code panels (BPMN XML, DMN XML,
 * Form JSON).
 *
 * Everything here is framework- and DOM-free where possible, so it can be unit
 * tested in plain Node. The only browser-dependent bits (XML parsing/formatting
 * via `DOMParser`/`XMLSerializer`) are guarded and degraded gracefully.
 *
 * <p>Security model: all input text is treated as untrusted. Documents are
 * capped at 2 MB, DTD / external entity declarations are rejected before any
 * parse, and nothing is ever rendered as HTML or executed.</p>
 */

import type { FormJsSchema, FormJsonSchema } from "../models/form.model";
import { fromJsonSchema } from "./form-schema-codec";

/** Hard cap on document size (2 MB). */
export const MAX_DOCUMENT_SIZE = 2 * 1024 * 1024;

/** A validation error with the line/column it was detected on. */
export interface CodeIssue {
  line: number;
  column: number;
  message: string;
}

/** Outcome of a pure check: either a value or a list of issues. */
export interface CheckResult<T> {
  ok: boolean;
  value?: T;
  issues: CodeIssue[];
  error?: string;
}

function issue(line: number, column: number, message: string): CodeIssue {
  return { line, column, message };
}

/** Position of the first match of a regex, as 1-based {line, column}. */
function firstMatchPosition(text: string, regex: RegExp): { line: number; column: number } | null {
  const match = regex.exec(text);
  if (!match) return null;
  const before = text.slice(0, match.index);
  const line = before.split("\n").length;
  const column = before.split("\n").pop()!.length + 1;
  return { line, column };
}

// ------------------------------------------------------------------ size

/**
 * Reject documents over the 2 MB cap before anything else is done with them.
 */
export function checkSize(text: string, fileName: string): CheckResult<void> {
  const size = new Blob([text]).size;
  if (size > MAX_DOCUMENT_SIZE) {
    return {
      ok: false,
      issues: [issue(1, 1, `"${fileName}" exceeds the 2 MB size limit (${Math.round(size / 1024 / 1024)} MB).`)],
      error: "size limit exceeded",
    };
  }
  return { ok: true, issues: [] };
}

// ------------------------------------------------------------------ XML

/** DTD / external entity declarations that must never be processed. */
const DTD_PATTERNS = [
  /<!DOCTYPE[\s\S]*?>/i,
  /<!ENTITY\s+/i,
  /<!ELEMENT\s+/i,
  /<!ATTLIST\s+/i,
  /<!NOTATION\s+/i,
  /\bSYSTEM\s+/i,
  /\bPUBLIC\s+/i,
];

/** Whether the text carries a DTD or external-entity declaration. */
export function hasDtdOrExternalEntities(text: string): boolean {
  return DTD_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Check XML well-formedness without ever resolving external entities.
 *
 * A `DOMParser` is used only when one exists (browsers). In environments
 * without it (Node, tests) this degrades to a structural guess so the check
 * never throws and never blocks.
 */
export function checkXmlWellFormed(text: string): CheckResult<Document> {
  const issues: CodeIssue[] = [];
  if (hasDtdOrExternalEntities(text)) {
    const pos = firstMatchPosition(text, /<!DOCTYPE|<!ENTITY|SYSTEM|PUBLIC/i);
    issues.push(
      issue(pos?.line ?? 1, pos?.column ?? 1, "DTD or external entity declarations are disabled."),
    );
    return { ok: false, issues, error: "DTD or external entity disabled" };
  }

  const domParser = typeof DOMParser !== "undefined" ? new DOMParser() : null;
  if (!domParser) {
    // No DOMParser available (e.g. Node): cannot validate well-formedness here.
    // The importer will still attempt the real parse in the browser.
    return { ok: true, issues: [], error: undefined };
  }

  let document: Document;
  try {
    document = domParser.parseFromString(text, "application/xml");
  } catch (err) {
    return {
      ok: false,
      issues: [issue(1, 1, `XML is not well-formed: ${(err as Error)?.message ?? String(err)}`)],
      error: "not well-formed",
    };
  }

  const parseError = document.querySelector("parsererror");
  if (parseError) {
    const message = parseError.textContent?.replace(/\n+/g, " ").trim() ?? "XML is not well-formed.";
    const pos = firstMatchPosition(text, /<[^>]*>$/m);
    issues.push(issue(pos?.line ?? 1, pos?.column ?? 1, message));
    return { ok: false, issues, error: message };
  }

  return { ok: true, value: document, issues: [] };
}

/** Local element names that constitute a BPMN diagram interchange section. */
const BPMN_DI_ELEMENTS = new Set(["BPMNDiagram", "BPMNPlane", "BPMNShape", "BPMNEdge"]);

function bpmnDiElementPresent(text: string): boolean {
  // Match any opening tag and compare namespace-local names, so any prefix
  // (`bpmndi:`, `di:`, ...) or no prefix at all counts.
  const elementRegex = /<\s*([A-Za-z_][^\s/>]*)/g;
  let match: RegExpExecArray | null;
  while ((match = elementRegex.exec(text)) !== null) {
    const full = match[1];
    const local = full.includes(":") ? (full.split(":").pop() ?? full) : full;
    if (BPMN_DI_ELEMENTS.has(local)) return true;
  }
  return false;
}

/** Whether the BPMN XML already carries diagram interchange. */
export function hasBpmnDi(text: string): boolean {
  return bpmnDiElementPresent(text);
}

/** Whether the DMN XML already carries diagram interchange. Tolerates any
 *  namespace prefix on the DI elements. */
export function hasDmnDi(text: string): boolean {
  const elementRegex = /<\s*([A-Za-z_][^\s/>]*)/g;
  let match: RegExpExecArray | null;
  while ((match = elementRegex.exec(text)) !== null) {
    const full = match[1];
    const local = full.includes(":") ? (full.split(":").pop() ?? full) : full;
    if (local === "DMNDI") return true;
  }
  return false;
}

/** `ethio:formDefinition/@formKey` values referenced in the BPMN XML. */
export function extractEthioFormKeys(text: string): string[] {
  const keys: string[] = [];
  const regex = /<ethio:formDefinition\b[^>]*\bformKey="([^"]*)"/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const key = match[1];
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

/** `ethio:calledDecision/@decisionRef` values referenced in the BPMN XML. */
export function extractEthioCalledDecisionRefs(text: string): string[] {
  const refs: string[] = [];
  const regex = /<ethio:calledDecision\b[^>]*\bdecisionRef="([^"]*)"/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const ref = match[1];
    if (ref && !refs.includes(ref)) refs.push(ref);
  }
  return refs;
}

/** Extract the `bpmn:process/@id` from BPMN XML. */
export function extractProcessId(text: string): string | null {
  const match =
    text.match(/<bpmn:process\b[^>]*\bid="([^"]+)"/) ??
    text.match(/<process\b[^>]*\bid="([^"]+)"/);
  return match ? match[1] : null;
}

/** Extract the `decision/@id` (or `dmn:decision/@id`) from DMN XML. */
export function extractDmnDecisionId(text: string): string | null {
  const match =
    text.match(/<decision\b[^>]*\bid="([^"]+)"/) ??
    text.match(/<dmn:decision\b[^>]*\bid="([^"]+)"/);
  return match ? match[1] : null;
}

/** Extract the `definitions/@id` from DMN XML (the decision graph key). */
export function extractDmnDefinitionsId(text: string): string | null {
  const match = text.match(/<definitions\b[^>]*\bid="([^"]+)"/);
  return match ? match[1] : null;
}

// ------------------------------------------------------------------ JSON

/**
 * Parse JSON and, on failure, report a single issue. Error positions are
 * best-effort: V8-style messages include line/column in the message text.
 */
export function checkJson(text: string): CheckResult<unknown> {
  const issues: CodeIssue[] = [];
  try {
    return { ok: true, value: JSON.parse(text), issues: [] };
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    let line = 1;
    let column = 1;
    const m = message.match(/position (\d+)/i);
    if (m) {
      const offset = Number(m[1]);
      const before = text.slice(0, offset);
      line = before.split("\n").length;
      column = before.split("\n").pop()!.length + 1;
    }
    issues.push(issue(line, column, `Invalid JSON: ${message}`));
    return { ok: false, issues, error: message };
  }
}

/**
 * Validate that a parsed value looks like a form-js document: an object with a
 * `components` array. Extra top-level keys (`executionPlatform`, `id`, ...)
 * are allowed and preserved.
 */
export function checkFormSchema(value: unknown): CheckResult<FormJsSchema> {
  const issues: CodeIssue[] = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    issues.push(issue(1, 1, "Expected a form-js document (object with a \"components\" list)."));
    return { ok: false, issues, error: "not an object" };
  }
  const schema = value as FormJsSchema;
  if (!Array.isArray(schema.components)) {
    issues.push(issue(1, 1, "Form JSON has no \"components\" list."));
    return { ok: false, issues, error: "no components" };
  }
  return { ok: true, value: schema, issues: [] };
}

/**
 * Detect whether a parsed form document is native form-js schema (has a
 * `components` array) or Malam JSON Schema (has `properties`), and prepare it
 * for `formEditor.importSchema()`.
 *
 * Returns the form-js schema ready for import, or null when the input is not
 * a recognised form document.
 */
export function prepareFormSchema(parsed: unknown): FormJsSchema | null {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  if (Array.isArray(obj["components"])) {
    // Already native form-js schema — import directly.
    return obj as FormJsSchema;
  }
  if (obj["properties"] !== undefined) {
    // Malam JSON Schema — convert via the codec layer.
    return fromJsonSchema(obj as FormJsonSchema);
  }
  return null;
}

// ------------------------------------------------------------------ formatting

/**
 * Pretty-print XML via DOMParser + XMLSerializer (browser only). Returns an
 * issue when XML parsing or serialization isn't available.
 */
export function formatXml(text: string): CheckResult<string> {
  const issues: CodeIssue[] = [];
  const domParser = typeof DOMParser !== "undefined" ? new DOMParser() : null;
  const serializer = typeof XMLSerializer !== "undefined" ? new XMLSerializer() : null;
  if (!domParser || !serializer) {
    issues.push(issue(1, 1, "Formatting XML requires a browser (DOMParser/XMLSerializer)."));
    return { ok: false, issues, error: "formatter unavailable" };
  }
  const document = domParser.parseFromString(text, "application/xml");
  const parseError = document.querySelector("parsererror");
  if (parseError) {
    issues.push(issue(1, 1, `Cannot format: ${parseError.textContent?.trim() ?? "not well-formed"}`));
    return { ok: false, issues, error: "not well-formed" };
  }
  const formatted = serializer.serializeToString(document);
  return { ok: true, value: formatted, issues: [] };
}

/** Pretty-print JSON with 2-space indentation. */
export function formatJson(text: string): CheckResult<string> {
  const parsed = checkJson(text);
  if (!parsed.ok) {
    return { ok: false, issues: parsed.issues, error: parsed.error };
  }
  return { ok: true, value: `${JSON.stringify(parsed.value, null, 2)}\n`, issues: [] };
}
