import type { FormJsonSchema, FormJsSchema } from "../models/form.model";

/**
 * Translation between the form-js editor document and the JSON Schema the
 * backend persists.
 *
 * <p>Both directions are exported and pure so they can be unit tested without
 * a DOM or the real editor, which is the only practical way to test a round
 * trip: the editor's schema is a layout tree, and "did we lose a field?" is the
 * question that matters.</p>
 *
 * <p>The conversion is deliberately lossy in one direction only. Going to JSON
 * Schema, layout (rows, ordering, grouping) is dropped because `properties` has
 * nowhere to put it; coming back, the fields are laid out in a single vertical
 * stack in the order the keys appear. Field meaning is preserved in both
 * directions.</p>
 */

/** An empty form-js document, so a new form opens on a blank canvas. */
export function buildEmptyFormSchema(): FormJsSchema {
  return { type: "default", keyed: true, components: [] };
}

type UnknownRecord = Record<string, unknown>;

/** form-js component types that carry no data of their own. */
const CONTAINER_TYPES = new Set(["default", "text", "html"]);

/** form-js file components (2.x name first, 1.x names kept for old documents). */
const FILE_COMPONENT_TYPES = new Set(["filepicker", "file", "fileupload"]);

/**
 * File-picker options JSON Schema has no keyword for, mapped to the
 * `x-form-js-*` extras this codec stores them under. Without these the
 * designer's "allow multiple files / accept only PDFs / at most 5 files"
 * choices would be dropped on publish, and the citizen page would render a
 * single-file picker for a multi-file field.
 */
const FILE_EXTRAS: Record<string, string> = {
  multiple: "x-form-js-multiple",
  accept: "x-form-js-accept",
  maxFiles: "x-form-js-max-files",
  maxFileSizeMb: "x-form-js-max-file-size-mb",
  maxTotalSizeMb: "x-form-js-max-total-size-mb",
};

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === "object" ? (value as UnknownRecord) : {};
}

/**
 * Walks the editor's component tree depth-first, yielding every data-bearing
 * component in document order. Containers (`default`, layout `text`, raw `html`)
 * are descended into rather than emitted, which is what makes a form nested in
 * rows or panels come out as a flat list of fields.
 */
function* dataComponents(components: unknown[]): Generator<UnknownRecord> {
  for (const raw of components) {
    const component = asRecord(raw);
    const children = component["components"];
    if (Array.isArray(children) && (CONTAINER_TYPES.has(String(component["type"])) || !component["key"])) {
      // A container, or a row/panel: recurse, and do not treat it as a field.
      yield* dataComponents(children);
      continue;
    }
    if (!component["key"]) {
      continue;
    }
    yield component;
  }
}

/** Whether form-js marks this component as required. */
function isRequired(component: UnknownRecord): boolean {
  const validate = asRecord(component["validate"]);
  if (validate["required"] === true) {
    return true;
  }
  return component["required"] === true;
}

/** The option value form-js seeds a brand-new select with. */
const FORM_JS_DEFAULT_VALUE = "value";

/** One `{label, value}` choice of a select-like component. */
interface FormJsOption {
  label: string;
  value: unknown;
}

/**
 * The `{label, value}` choices a select-like component offers, in document
 * order, or `undefined` when it has no authored choices.
 *
 * <p>form-js 2.x dropped the `valuesSource` flag: a static list is recognised
 * by the presence of `values` alone (its own `getOptionsSource` checks exactly
 * that). The old `valuesSource !== 'static'` gate therefore rejected every
 * component the 2.x editor produces and silently published an empty dropdown -
 * the bug this codec exists to prevent.</p>
 *
 * <p>A brand-new select is seeded with a single placeholder
 * `{label: 'Value', value: 'value'}`. That is form-js's default, not an
 * authored option: persisting it is what made every published dropdown show the
 * literal "Value", so a list that is exactly that placeholder counts as
 * empty.</p>
 */
function optionEntries(component: UnknownRecord): FormJsOption[] | undefined {
  const values = component["values"];
  if (!Array.isArray(values) || values.length === 0) {
    return undefined;
  }
  const entries: FormJsOption[] = values.map((entry) => {
    const option = asRecord(entry);
    const value = option["value"] !== undefined ? option["value"] : entry;
    const label = option["label"] !== undefined ? String(option["label"]) : undefined;
    return { value, label: label ?? String(value) };
  });
  if (
    entries.length === 1 &&
    String(entries[0].value) === FORM_JS_DEFAULT_VALUE &&
    entries[0].label === "Value"
  ) {
    return undefined;
  }
  return entries;
}

/** The raw option values of a component, or undefined when it has none. */
function staticValues(component: UnknownRecord): unknown[] | undefined {
  return optionEntries(component)?.map((option) => option.value);
}

/** The human-readable labels for a static `values` list, parallel to `staticValues`.
 * Returns undefined when entries carry no explicit `label` (plain strings or
 * bare `{value}` objects) -- then `x-form-js-enum-labels` is not written and
 * the reader falls back to `label: value`. */
function enumLabels(component: UnknownRecord): string[] | undefined {
  const values = component["values"];
  if (!Array.isArray(values) || values.length === 0) {
    return undefined;
  }
  const labels: string[] = [];
  for (const entry of values) {
    const option = asRecord(entry);
    const label = option["label"];
    if (label === undefined) {
      return undefined;
    }
    labels.push(String(label));
  }
  return labels;
}

/**
 * The options a stored JSON Schema property carries, in the same precedence the
 * citizen renderer uses: `x-form-js-values` (lossless label+value pairs), then
 * JSON Schema `oneOf`, then `enum` paired with `x-form-js-enum-labels`.
 *
 * <p>`enum` alone is the oldest shape and cannot distinguish a label from its
 * value, so it is the last resort. Any list that is just form-js's default
 * placeholder is treated as empty.</p>
 */
function storedOptions(property: UnknownRecord): FormJsOption[] {
  const fromPairs = property["x-form-js-values"];
  if (Array.isArray(fromPairs) && fromPairs.length > 0) {
    const pairs = fromPairs.map((entry) => {
      const option = asRecord(entry);
      const value = option["value"] !== undefined ? option["value"] : entry;
      return { value, label: String(option["label"] ?? value) };
    });
    return withoutDefaultPlaceholder(pairs);
  }

  const oneOf = property["oneOf"];
  if (Array.isArray(oneOf) && oneOf.length > 0) {
    const pairs = oneOf.map((entry) => {
      const option = asRecord(entry);
      const value = option["const"] ?? option["enum"] ?? entry;
      return { value, label: String(option["title"] ?? option["label"] ?? value) };
    });
    return withoutDefaultPlaceholder(pairs);
  }

  const allowed = Array.isArray(property["enum"]) ? (property["enum"] as unknown[]) : [];
  if (allowed.length === 0) {
    return [];
  }
  const labels = property["x-form-js-enum-labels"];
  const labelList = Array.isArray(labels) ? (labels as unknown[]) : [];
  return withoutDefaultPlaceholder(
    allowed.map((value, i) => ({
      value,
      label: i < labelList.length && labelList[i] != null ? String(labelList[i]) : String(value),
    })),
  );
}

/** Drops a lone form-js default placeholder, which is not an authored option. */
function withoutDefaultPlaceholder(options: FormJsOption[]): FormJsOption[] {
  if (
    options.length === 1 &&
    String(options[0].value) === FORM_JS_DEFAULT_VALUE &&
    options[0].label === "Value"
  ) {
    return [];
  }
  return options;
}

/**
 * form-js editor document to the JSON Schema stored in `form_definition.fields`.
 *
 * <p>Field metadata that JSON Schema has no home for (`label`, `min`, `max`,
 * `maxLength`, `description`) is written into the property as a sibling of the
 * JSON-Schema keywords, under an `x-form-js` bag, so a round trip through the
 * backend does not lose the editor's presentation choices.</p>
 */
export function toJsonSchema(formJsSchema: FormJsSchema): FormJsonSchema {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const component of dataComponents(formJsSchema.components ?? [])) {
    const key = String(component["key"]);
    const extras: UnknownRecord = {};
    // `title` is JSON Schema's own annotation for a human-readable name, so it
    // is what the schema carries - not a private `label` sibling only this
    // codec understands. Anything rendering the schema without knowing about
    // form-js (the citizen apply page, a hand-written fixture) then shows the
    // same name the designer typed.
    //
    // form-js stores a datetime field's visible label under `dateLabel` (not
    // `label`), so read that first for datetime fields - otherwise the label
    // the designer typed is dropped on publish and the citizen sees "mm/dd/yyyy"
    // with no label.
    const componentType = String(component["type"] ?? "");
    const isDateTime = componentType === "datetime";
    const labelSource = isDateTime
      ? firstDefined(component["dateLabel"], component["label"], component["description"])
      : firstDefined(component["label"], component["description"]);
    if (labelSource !== undefined && labelSource !== null && String(labelSource).trim() !== "") {
      extras["title"] = labelSource;
    }
    if (isDateTime) {
      const dateLabel = firstDefined(component["dateLabel"], component["label"], component["description"]);
      if (dateLabel !== undefined && dateLabel !== null && String(dateLabel).trim() !== "") {
        extras["x-form-js-date-label"] = dateLabel;
      }
      const timeLabel = component["timeLabel"];
      if (timeLabel !== undefined && timeLabel !== null && String(timeLabel).trim() !== "") {
        extras["x-form-js-time-label"] = timeLabel;
      }
    }
    if (component["description"] !== undefined) {
      extras["description"] = component["description"];
    }
    for (const attribute of ["min", "max", "maxLength"]) {
      if (component[attribute] !== undefined) {
        extras[attribute] = component[attribute];
      }
    }
    const values = staticValues(component);
    if (values) {
      extras["enum"] = values;
      // The lossless form: JSON Schema `enum` keeps only the value, so a select
      // whose labels differ from its values ("Expired" -> "EXPIRED") comes back
      // from the server with the wrong text. `x-form-js-values` carries both and
      // is what the citizen renderer, the modeler and the backend validator read
      // first.
      extras["x-form-js-values"] = optionEntries(component);
    }
    const labels = enumLabels(component);
    if (labels) {
      extras["x-form-js-enum-labels"] = labels;
    }
    if (component["type"] !== undefined) {
      // The form-js component type is what the renderer needs to pick a
      // control; JSON Schema only knows about string/number/boolean.
      extras["x-form-js-type"] = component["type"];
    }
    if (FILE_COMPONENT_TYPES.has(String(component["type"] ?? ""))) {
      for (const [attribute, extra] of Object.entries(FILE_EXTRAS)) {
        if (component[attribute] !== undefined) {
          extras[extra] = component[attribute];
        }
      }
    }

    const property: UnknownRecord = { ...extras };
    const propertyType = jsonSchemaType(String(component["type"] ?? ""));
    if (propertyType) {
      property["type"] = propertyType;
    }
    properties[key] = property;

    if (isRequired(component)) {
      required.push(key);
    }
  }

  const schema: FormJsonSchema = { type: "object", properties };
  if (required.length > 0) {
    schema["required"] = required;
  }
  return schema;
}

/**
 * JSON Schema primitive for a form-js component type, or undefined when the
 * component carries no data of its own.
 *
 * The names are form-js 2.x's (`select`, not the 1.x `dropdown`; `datetime`,
 * `checklist`, `taglist`, `filepicker`). A wrong name here is not a cosmetic
 * slip: it is written into the schema as `x-form-js-type` and read back to build
 * the component, and an unknown type is rejected by the renderer at import time
 * ("form field of type &lt;x&gt; not supported") - so the form would come back
 * from the server as a document nothing can display.
 */
function jsonSchemaType(formJsType: string): string | undefined {
  switch (formJsType) {
    case "number":
      return "number";
    case "checkbox":
      return "boolean";
    case "textfield":
    case "textarea":
    case "select":
    case "datetime":
    case "filepicker":
    case "radio":
    case "checklist":
    case "taglist":
      return "string";
    default:
      // Layout and container components (default, text, html, group, table,
      // dynamiclist, button, image, spacer, documentPreview, iframe). `dropdown`,
      // `numberfield`, `emailfield`, `tel` and `url` are form-js 1.x names kept
      // here so a document authored before the upgrade still round-trips.
      return formJsType === "dropdown" ||
        formJsType === "numberfield" ||
        formJsType === "emailfield" ||
        formJsType === "tel" ||
        formJsType === "url"
        ? "string"
        : undefined;
  }
}

/** The field keys of a stored JSON Schema, in the order JSON preserves them. */
export function fieldKeys(jsonSchema: FormJsonSchema): string[] {
  const properties = jsonSchema["properties"];
  if (!properties || typeof properties !== "object") {
    return [];
  }
  return Object.keys(properties as UnknownRecord);
}

/**
 * JSON Schema back to a form-js editor document.
 *
 * <p>Each property becomes one field in a single stack. `x-form-js-type` is
 * preferred over the JSON Schema primitive so a dropdown authored in the editor
 * comes back as a dropdown and not as a textfield, and the editor's extra
 * attributes are reapplied from the property they were read from.</p>
 */
export function fromJsonSchema(jsonSchema: FormJsonSchema): FormJsSchema {
  const properties = asRecord(jsonSchema["properties"]);
  const required = new Set(
    Array.isArray(jsonSchema["required"]) ? (jsonSchema["required"] as string[]) : []
  );

  const components = Object.entries(properties).map(([key, raw]) => {
    const property = asRecord(raw);
    const options = storedOptions(property);
    // An option list with no recorded form-js type is a select, not a text
    // field: the choices are in the schema, and reloading them as a text field
    // would drop them from the very next save. The type name has to be form-js
    // 2.x's ("select") - anything else is refused at import with "form field of
    // type <x> not supported", which leaves a stored form that cannot be
    // reopened.
    const formJsType = String(
      property["x-form-js-type"] ??
        (options.length > 0 ? "select" : formJsTypeFor(String(property["type"] ?? ""))),
    );

    const component: UnknownRecord = {
      id: key,
      key,
      type: formJsType,
      // `title` is what this codec writes; `label` is accepted because schemas
      // authored before that switch - or by hand - use it. When neither is a
      // real label (e.g. the designer typed the human name into `description`),
      // fall back to `description` so the editor does not show the bare key.
      label: firstDefined(
        nonBlank(property["title"]) !== undefined && property["title"] !== key
          ? property["title"]
          : undefined,
        nonBlank(property["label"]) !== undefined && property["label"] !== key ? property["label"] : undefined,
        nonBlank(property["description"]),
        property["title"],
        property["label"],
      ) ?? key,
    };
    // form-js datetime fields key their visible label off `dateLabel`, not
    // `label` - carry it across (and seed it from title/description for rows
    // authored before this field existed) so the editor does not show an empty
    // label.
    if (formJsType === "datetime") {
      const dateLabel = firstDefined(
        nonBlank(property["x-form-js-date-label"]),
        nonBlank(property["dateLabel"]),
        nonBlank(property["title"]) !== undefined && property["title"] !== key ? property["title"] : undefined,
        nonBlank(property["description"]),
        nonBlank(property["title"]),
      );
      if (dateLabel !== undefined) {
        component["dateLabel"] = dateLabel;
      }
      const timeLabel = firstDefined(nonBlank(property["x-form-js-time-label"]), nonBlank(property["timeLabel"]));
      if (timeLabel !== undefined) {
        component["timeLabel"] = timeLabel;
      }
    }

    if (property["description"] !== undefined) {
      component["description"] = property["description"];
    }
    for (const attribute of ["min", "max", "maxLength"]) {
      if (property[attribute] !== undefined) {
        component[attribute] = property[attribute];
      }
    }
    if (required.has(key)) {
      component["validate"] = { required: true };
    }
    if (options.length > 0) {
      component["values"] = options.map((option) => ({
        value: option.value,
        label: option.label,
      }));
    }
    if (FILE_COMPONENT_TYPES.has(formJsType)) {
      for (const [attribute, extra] of Object.entries(FILE_EXTRAS)) {
        if (property[extra] !== undefined) {
          component[attribute] = property[extra];
        }
      }
    }
    return component;
  });

  return { type: "default", keyed: true, components };
}

/** The form-js component type for a JSON Schema primitive. */
function formJsTypeFor(jsonSchemaType: string): string {
  switch (jsonSchemaType) {
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "checkbox";
    default:
      return "textfield";
  }
}

/** Returns the value if it is a non-blank string, otherwise undefined. */
function nonBlank(value: unknown): unknown {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** The first argument that is neither undefined nor null. */
function firstDefined(...values: unknown[]): unknown {
  for (const value of values) {
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}