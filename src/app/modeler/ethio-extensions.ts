/**
 * Helpers to read/write the custom engine's `ethio:` extension children from
 * bpmn-js business objects. The engine parser matches extension elements by
 * local name and stores them under `<bpmn:extensionElements>`.
 */

/** Returns the first extension child whose local type name matches (e.g. "UserTask"). */
export function extensionElement(bo: any, localType: string): any | null {
  const values = bo?.extensionElements?.values ?? [];
  for (const v of values) {
    const t: string = v?.$type ?? "";
    const local = t.includes(":") ? t.split(":")[1] : t;
    if (local === localType) return v;
  }
  return null;
}

export function candidateGroupsOf(bo: any): string | null {
  const u = extensionElement(bo, "UserTask");
  const v = u?.candidateGroups;
  return v == null || String(v).trim() === "" ? null : String(v).trim();
}

export function taskDefinitionOf(bo: any): any | null {
  return extensionElement(bo, "TaskDefinition");
}

/** Service-task dispatch topic: ethio:taskDefinition/@type, falling back to the deprecated bpmn:@type attr. */
export function taskTopicOf(bo: any): string | null {
  const td = taskDefinitionOf(bo);
  const v = td?.type ?? bo?.type;
  return v == null || String(v).trim() === "" ? null : String(v).trim();
}

export interface HeaderRow {
  key?: string;
  value?: string;
}

export function headersOf(bo: any): HeaderRow[] {
  const td = taskDefinitionOf(bo);
  const th = td?.taskHeaders;
  const values: any[] = th?.values ?? [];
  return values.map((h: any) => ({ key: h?.key, value: h?.value }));
}

/**
 * <ethio:formDefinition formId="..." formKey="..."/> - the element the engine's
 * BpmnModelParser reads a user task's form binding from, at either level (direct
 * child or inside <bpmn:extensionElements>), so this matches both the same way
 * the parser does.
 */
export function formDefinitionOf(bo: any): any | null {
  return extensionElement(bo, "FormDefinition");
}

/**
 * The form id a user task is bound to, or null.
 *
 * Falls back to the legacy `formId` attribute on the bpmn element, which the
 * engine ignores. Returning it is deliberate: a document authored before
 * FormDefinition was a declared type must keep *showing* its binding, otherwise
 * opening it would silently look unbound. Writing goes through setFormIdOf(),
 * which migrates the value into the element and clears the attribute.
 */
export function formIdOf(bo: any): string | null {
  const fd = formDefinitionOf(bo);
  const v = fd?.formId ?? bo?.formId;
  return v == null || String(v).trim() === "" ? null : String(v).trim();
}

/** True when the binding only exists as the legacy attribute the engine ignores. */
export function hasLegacyFormIdAttribute(bo: any): boolean {
  if (formDefinitionOf(bo)?.formId) return false;
  const v = bo?.formId;
  return v != null && String(v).trim() !== "";
}

/**
 * Writes the form id onto the <ethio:formDefinition> element, creating it (and
 * the extensionElements container) if needed, and removes the legacy attribute so
 * there is only one place the binding lives. Clearing the last attribute drops
 * the empty element rather than leaving a stub the engine would still parse.
 */
export function setFormIdOf(bo: any, formId: string | null, moddle: any): any | null {
  const trimmed = formId == null ? "" : String(formId).trim();
  if (trimmed === "") {
    if (bo && "formId" in bo) bo.formId = undefined;
    const fd = formDefinitionOf(bo);
    if (fd?.formId) fd.formId = undefined;
    pruneFormDefinition(bo, fd);
    return null;
  }

  const fd = formDefinitionOf(bo) ?? createExtensionElement(bo, "FormDefinition", moddle);
  if (!fd) return null;
  fd.formId = trimmed;
  if (bo && "formId" in bo) bo.formId = undefined;
  return fd;
}

/** The form key a user task is bound to (a logical name, not the stored id). */
export function formKeyOf(bo: any): string | null {
  const fd = formDefinitionOf(bo);
  const v = fd?.formKey;
  return v == null || String(v).trim() === "" ? null : String(v).trim();
}

/**
 * Case canonical and trimmed, mirroring the backend's
 * `FormDefinitionService.normaliseKey`: the stored key is upper-cased and the
 * package validator compares the diagram's key against it case-sensitively, so
 * every key written from this app - diagram side and form strip alike - has to
 * be canonical here or the reference would never resolve.
 */
export function normaliseFormKey(value: string | null | undefined): string | null {
  const trimmed = value == null ? "" : String(value).trim();
  return trimmed === "" ? null : trimmed.toUpperCase();
}

/**
 * Writes the form key onto the <ethio:formDefinition> element, creating it (and
 * the extensionElements container) if needed. A key with no numeric form id is
 * the normal shape since D4: `formKey` is what the engine resolves at read time
 * (`BpmnXmlParser.formKey` prefers it over `formId`), so the element must be
 * kept even when only the key is set. Clearing the last attribute drops the
 * empty element rather than leaving a stub.
 */
export function setFormKeyOf(bo: any, formKey: string | null, moddle: any): any | null {
  const trimmed = normaliseFormKey(formKey);
  const existing = formDefinitionOf(bo);
  if (trimmed == null) {
    if (existing?.formKey) existing.formKey = undefined;
    pruneFormDefinition(bo, existing);
    return null;
  }
  const fd = existing ?? createExtensionElement(bo, "FormDefinition", moddle);
  if (!fd) return null;
  fd.formKey = trimmed;
  return fd;
}

/** Creates an extension child of the given type, adding <extensionElements> if needed. */
function createExtensionElement(bo: any, localType: string, moddle: any): any | null {
  if (!bo || !moddle) return null;
  let ext = bo.extensionElements;
  if (!ext) {
    ext = moddle.create("bpmn:ExtensionElements", {});
    bo.extensionElements = ext;
  }
  const values: any[] = ext.values ?? (ext.values = []);
  const created = moddle.create(`ethio:${localType}`, {});
  values.push(created);
  return created;
}

/**
 * Drops a now-empty <ethio:formDefinition> (and an <extensionElements> left with
 * no children). Only ever called for FormDefinition, so "empty" is checked
 * explicitly rather than by walking moddle's own bookkeeping properties.
 */
function pruneFormDefinition(bo: any, element: any | null): void {
  if (!element) return;
  const hasFormId = element.formId != null && String(element.formId).trim() !== "";
  const hasFormKey = element.formKey != null && String(element.formKey).trim() !== "";
  if (hasFormId || hasFormKey) return;
  const values = bo?.extensionElements?.values;
  if (!Array.isArray(values) || !values.includes(element)) return;
  bo.extensionElements.values = values.filter((v: any) => v !== element);
  if (bo.extensionElements.values.length === 0) bo.extensionElements = undefined;
}

export function decisionOf(bo: any): any | null {
  if (bo?.$type === "bpmn:BusinessRuleTask") return bo;
  return null;
}

/**
 * <ethio:calledDecision decisionId="..." decisionRef="..." resultVariable="..."/>.
 * This - not an attribute on the bpmn element - is what the engine parses, so it
 * is the only place the properties panel writes a DMN call.
 */
export function calledDecisionOf(bo: any): any | null {
  return extensionElement(bo, "CalledDecision");
}

/** The decision id a business-rule task calls, or null when none is set. */
export function decisionIdOf(bo: any): string | null {
  const called = calledDecisionOf(bo);
  const v = called?.decisionId;
  return v == null || String(v).trim() === "" ? null : String(v).trim();
}

/** The process variable a decision's output is written to, or null. */
export function resultVariableOf(bo: any): string | null {
  const called = calledDecisionOf(bo);
  const v = called?.resultVariable;
  return v == null || String(v).trim() === "" ? null : String(v).trim();
}

/**
 * The dispatch topic a node runs with. A business-rule task with no explicit
 * taskDefinition runs as `decision-eval`, which is what the engine substitutes
 * for it; surfacing that here keeps the properties panel and the validation
 * messages from claiming a topic is missing when the engine has one.
 */
export const DECISION_EVAL_TOPIC = "decision-eval";