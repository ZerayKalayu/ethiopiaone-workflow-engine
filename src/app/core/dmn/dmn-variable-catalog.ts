export type DmnVariableOrigin = "form" | "dmn-output" | "mapped";

export interface DmnVariableCatalogEntry {
  name: string;
  label: string;
  formKey: string;
  sourceComponentType: string;
  dmnType: string;
  allowedValues: unknown[];
  required: boolean;
  origin: DmnVariableOrigin;
  multiValue: boolean;
  integer: boolean;
  feelNameValid: boolean;
  suggestedAlias?: string;
  duplicate: boolean;
}

export interface FormCatalogInput {
  components?: unknown[];
  variableMapping?: Record<string, string>;
  formKey?: string;
}

export interface DmnCatalogBuildOptions {
  dmnOutputs?: Array<{
    name: string;
    label?: string;
    formKey?: string;
    sourceComponentType?: string;
    dmnType?: string;
    allowedValues?: unknown[];
    required?: boolean;
  }>;
}

const EXCLUDED_TYPES = new Set([
  "filepicker", "group", "spacer", "text", "button", "image", "columns", "dynamiclist",
]);

const STRING_TYPES = new Set(["textfield", "textarea", "email", "password"]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function isRequired(component: Record<string, unknown>): boolean {
  const validate = asRecord(component["validate"]);
  if (validate["required"] === true) return true;
  return component["required"] === true;
}

function staticValues(component: Record<string, unknown>): unknown[] {
  const values = component["values"];
  if (!Array.isArray(values) || values.length === 0) return [];
  return values.map((entry) => {
    const option = asRecord(entry);
    return option["value"] !== undefined ? option["value"] : entry;
  });
}

export function flattenComponents(components: unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (nodes: unknown[]) => {
    for (const raw of nodes) {
      const component = asRecord(raw);
      const type = String(component["type"] ?? "");
      if (type === "group" || type === "dynamiclist") {
        const children = component["components"];
        if (Array.isArray(children)) visit(children);
        continue;
      }
      if (type === "columns") {
        const cols = component["columns"];
        if (Array.isArray(cols)) {
          for (const col of cols) {
            const colRec = asRecord(col);
            const children = colRec["components"];
            if (Array.isArray(children)) visit(children);
          }
        }
        const direct = component["components"];
        if (Array.isArray(direct)) visit(direct);
        continue;
      }
      if ((type === "default" || type === "text" || type === "html" || !component["key"]) && Array.isArray(component["components"])) {
        visit(component["components"] as unknown[]);
        continue;
      }
      if (EXCLUDED_TYPES.has(type)) {
        if (Array.isArray(component["components"])) visit(component["components"] as unknown[]);
        continue;
      }
      if (!component["key"]) continue;
      out.push(component);
      if (Array.isArray(component["components"])) visit(component["components"] as unknown[]);
    }
  };
  if (Array.isArray(components)) visit(components);
  return out;
}

function isValidFeelName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

function suggestAlias(name: string): string {
  let alias = String(name).replace(/[^A-Za-z0-9_]+/g, "_");
  alias = alias.replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  if (alias === "" || /^[0-9]/.test(alias)) alias = "_" + alias;
  if (alias === "_" || alias === "") alias = "_field";
  if (!isValidFeelName(alias)) alias = "_field";
  return alias;
}

interface TypeResult {
  dmnType: string;
  multiValue: boolean;
  integer: boolean;
  excluded: boolean;
}

function typeFor(component: Record<string, unknown>): TypeResult {
  const type = String(component["type"] ?? "");
  if (STRING_TYPES.has(type)) return { dmnType: "string", multiValue: false, integer: false, excluded: false };
  if (type === "number") {
    const decimals = component["decimalDigits"];
    return { dmnType: "number", multiValue: false, integer: decimals === 0, excluded: false };
  }
  if (type === "checkbox") return { dmnType: "boolean", multiValue: false, integer: false, excluded: false };
  if (type === "datetime") return { dmnType: "date and time", multiValue: false, integer: false, excluded: false };
  if (type === "date") return { dmnType: "date", multiValue: false, integer: false, excluded: false };
  if (type === "select" || type === "radio") return { dmnType: "string", multiValue: false, integer: false, excluded: false };
  if (type === "checklist" || type === "taglist") return { dmnType: "string", multiValue: true, integer: false, excluded: false };
  if (EXCLUDED_TYPES.has(type)) return { dmnType: "", multiValue: false, integer: false, excluded: true };
  return { dmnType: "", multiValue: false, integer: false, excluded: true };
}

function componentToEntry(
  component: Record<string, unknown>,
  variableMapping: Record<string, string>
): DmnVariableCatalogEntry | null {
  const tr = typeFor(component);
  if (tr.excluded) return null;
  const key = String(component["key"]);
  if (key.trim() === "") return null;

  const mapped = variableMapping && Object.prototype.hasOwnProperty.call(variableMapping, key)
    ? variableMapping[key]
    : undefined;
  const name = mapped !== undefined && mapped !== null && String(mapped).trim() !== ""
    ? String(mapped)
    : key;
  const origin: DmnVariableOrigin = mapped !== undefined ? "mapped" : "form";

  const compType = String(component["type"]);
  const allowedValues =
    (compType === "select" || compType === "radio")
      ? staticValues(component)
      : [];

  const entry: DmnVariableCatalogEntry = {
    name,
    label: String(component["label"] ?? key),
    formKey: key,
    sourceComponentType: compType,
    dmnType: tr.dmnType,
    allowedValues,
    required: isRequired(component),
    origin,
    multiValue: tr.multiValue,
    integer: tr.integer,
    feelNameValid: isValidFeelName(name),
    duplicate: false,
  };
  if (!entry.feelNameValid) entry.suggestedAlias = suggestAlias(name);
  return entry;
}

export function buildDmnVariableCatalog(
  form: { components?: unknown[] } | unknown[],
  variableMapping: Record<string, string> = {},
  options: DmnCatalogBuildOptions & { formKey?: string } = {}
): DmnVariableCatalogEntry[] {
  const components = Array.isArray(form)
    ? form
    : Array.isArray((form as { components?: unknown[] }).components)
      ? (form as { components?: unknown[] }).components!
      : [];
  const mapping = variableMapping || {};
  const flat = flattenComponents(components);
  const entries: DmnVariableCatalogEntry[] = [];
  for (const component of flat) {
    const entry = componentToEntry(component, mapping);
    if (entry) entries.push(entry);
  }
  if (options.dmnOutputs) {
    for (const out of options.dmnOutputs) {
      entries.push({
        name: out.name,
        label: out.label ?? out.name,
        formKey: out.formKey ?? out.name,
        sourceComponentType: out.sourceComponentType ?? "dmn-output",
        dmnType: out.dmnType ?? "string",
        allowedValues: out.allowedValues ?? [],
        required: out.required ?? false,
        origin: "dmn-output",
        multiValue: false,
        integer: false,
        feelNameValid: isValidFeelName(out.name),
        duplicate: false,
      });
    }
  }
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
  for (const e of entries) if ((counts.get(e.name) ?? 0) > 1) e.duplicate = true;
  return entries;
}

export function buildCatalogFromForms(
  forms: Array<FormCatalogInput>,
  options: DmnCatalogBuildOptions = {}
): DmnVariableCatalogEntry[] {
  const entries: DmnVariableCatalogEntry[] = [];
  for (const form of forms) {
    const mapping = form.variableMapping || {};
    const components = Array.isArray(form.components) ? form.components : [];
    const flat = flattenComponents(components);
    for (const component of flat) {
      const entry = componentToEntry(component, mapping);
      if (entry) entries.push(entry);
    }
  }
  if (options.dmnOutputs) {
    for (const out of options.dmnOutputs) {
      entries.push({
        name: out.name,
        label: out.label ?? out.name,
        formKey: out.formKey ?? out.name,
        sourceComponentType: out.sourceComponentType ?? "dmn-output",
        dmnType: out.dmnType ?? "string",
        allowedValues: out.allowedValues ?? [],
        required: out.required ?? false,
        origin: "dmn-output",
        multiValue: false,
        integer: false,
        feelNameValid: isValidFeelName(out.name),
        duplicate: false,
      });
    }
  }
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
  for (const e of entries) if ((counts.get(e.name) ?? 0) > 1) e.duplicate = true;
  return entries;
}

export function feelStringLiteralList(values: unknown[]): string {
  const items = (values ?? []).map((v) => {
    const s = String(v);
    const escaped = s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `"${escaped}"`;
  });
  return `[${items.join(", ")}]`;
}

export function findDuplicateKeys(components: unknown[]): string[] {
  const flat = flattenComponents(components);
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const c of flat) {
    const key = String(c["key"]);
    if (seen.has(key)) dup.add(key);
    seen.add(key);
  }
  return Array.from(dup);
}
export interface TypeCollision {
  name: string;
  types: string[];
}

export function detectTypeCollisions(entries: DmnVariableCatalogEntry[]): TypeCollision[] {
  const byName = new Map<string, Set<string>>();
  for (const e of entries) {
    const s = byName.get(e.name) ?? new Set<string>();
    s.add(e.dmnType);
    byName.set(e.name, s);
  }
  const out: TypeCollision[] = [];
  for (const [name, types] of byName) {
    if (types.size > 1) out.push({ name, types: Array.from(types) });
  }
  return out;
}

