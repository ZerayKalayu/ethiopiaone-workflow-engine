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
    if (
      Array.isArray(children) &&
      (CONTAINER_TYPES.has(String(component["type"])) || isPageComponent(component) || !component["key"])
    ) {
      // A container, a wizard page, or a row/panel: recurse, and do not treat
      // it as a field. A page carries a `key` of its own (to be addressable by
      // the designer), so it must be named explicitly here - otherwise the page
      // itself would be published as a field named `page-applicant`.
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

/* ------------------------------------------------------------------------- *
 * Multi-page (wizard) forms
 * ------------------------------------------------------------------------- */

/**
 * Multi-page (wizard) forms: a page is an ordinary form-js `group` container
 * that carries a page definition under {@link PAGE_PROP}.
 *
 * <p>Groups are used rather than a new component type because every renderer
 * already knows them (a custom `step` type would throw
 * "form field of type step not supported" in any viewer that had not
 * registered it), and because a group is `pathed` without a `path`, so its
 * children keep their field keys at the root of the submitted data. The payload
 * of a five-page wizard is byte-identical to the payload of the same fields in
 * a one-page form - which is what keeps the submission contract and the
 * backend validator unchanged.</p>
 *
 * <p>The pages are stored next to `properties` under {@link PAGES_KEY};
 * `properties` itself stays flat. A document with no page containers at all
 * therefore round-trips exactly as before and renders as one page.</p>
 */
export const PAGES_KEY = "x-form-js-pages";
export const PAGE_PROP = "x-page";
/** Prefix of a page container's `id`/`key`, so it cannot collide with a field. */
export const PAGE_COMPONENT_PREFIX = "page-";

/** One wizard page, as authored in the designer and stored in the schema. */
export interface FormPage {
  /** Stable slug the runtime and drafts address the page by. */
  key: string;
  /** English title shown in the stepper and as the page heading. */
  title: string;
  /** Amharic title, when authored. Falls back to {@link title}. */
  titleAm?: string;
  description?: string;
  /**
   * FEEL unary test (the same dialect form-js `conditional.hide` uses). The
   * page is skipped when it evaluates to true, e.g. `docValid = false`.
   */
  visibleWhen?: string | null;
  /** Marks the auto-generated "Review & Submit" page. */
  review?: boolean;
  /** Ordered field keys of the page, derived from the container's children. */
  fields: string[];
}

export type PageIssueCode =
  | "missing-page-key"
  | "duplicate-page-key"
  | "missing-page-title"
  | "empty-page"
  | "page-has-path"
  | "nested-page"
  | "duplicate-field"
  | "field-outside-pages"
  | "multiple-review-pages"
  | "review-not-last"
  | "review-has-fields"
  | "invalid-visibility";

/** One problem found in a wizard form. `error` blocks publishing. */
export interface PageIssue {
  code: PageIssueCode;
  severity: "error" | "warning";
  message: string;
  pageKey?: string;
  fieldKey?: string;
}

/** Hooks the designer supplies; the codec itself stays dependency-free. */
export interface PageValidationOptions {
  /**
   * Parses a FEEL unary test, returning an error message or null. The designer
   * passes form-js' own `ConditionChecker` so the runtime and the validator
   * cannot disagree about what is a valid expression.
   */
  checkVisibility?: (expression: string) => string | null;
}

/** Whether a component is a wizard page rather than a plain container/field. */
export function isPageComponent(component: unknown): boolean {
  return asRecord(component)[PAGE_PROP] !== undefined;
}

/** The trimmed string, or undefined when it is missing or blank. */
function trimmed(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/** A component subtree's field keys, in document order. */
export function fieldKeysOf(components: unknown): string[] {
  if (!Array.isArray(components)) {
    return [];
  }
  return Array.from(dataComponents(components), (component) => String(component["key"]));
}

/** The page a container declares, with its fields derived from its children. */
function pageOfComponent(component: UnknownRecord): FormPage {
  const metadata = asRecord(component[PAGE_PROP]);
  const rawKey =
    trimmed(metadata["key"]) ??
    trimmed(component["key"])?.replace(new RegExp(`^${PAGE_COMPONENT_PREFIX}`), "");
  const key = rawKey ?? "";
  const page: FormPage = {
    key,
    title: trimmed(metadata["title"]) ?? trimmed(component["label"]) ?? key,
    fields: fieldKeysOf(component["components"]),
  };
  const titleAm = trimmed(metadata["titleAm"]);
  if (titleAm) {
    page.titleAm = titleAm;
  }
  const description = trimmed(metadata["description"]);
  if (description) {
    page.description = description;
  }
  const visibleWhen = trimmed(metadata["visibleWhen"]);
  if (visibleWhen) {
    page.visibleWhen = visibleWhen;
  }
  if (metadata["review"] === true) {
    page.review = true;
  }
  return page;
}

/**
 * The pages of an editor document, in order.
 *
 * <p>Only top-level containers count as pages; a page nested inside another
 * container is reported by {@link validatePages} instead of being silently
 * recognised.</p>
 */
export function documentPages(schema: FormJsSchema | null | undefined): FormPage[] {
  const components = schema?.components;
  if (!Array.isArray(components)) {
    return [];
  }
  return components
    .map(asRecord)
    .filter(isPageComponent)
    .map(pageOfComponent);
}

/** The pages stored in a JSON Schema, ignoring malformed entries. */
function storedPages(jsonSchema: FormJsonSchema): FormPage[] {
  const raw = jsonSchema[PAGES_KEY];
  if (!Array.isArray(raw)) {
    return [];
  }
  const pages: FormPage[] = [];
  for (const entry of raw) {
    const page = asRecord(entry);
    const key = trimmed(page["key"]);
    if (!key) {
      continue;
    }
    const fields = Array.isArray(page["fields"])
      ? (page["fields"] as unknown[]).map((field) => String(field))
      : [];
    const normalised: FormPage = {
      key,
      title: trimmed(page["title"]) ?? key,
      fields,
    };
    const titleAm = trimmed(page["titleAm"]);
    if (titleAm) {
      normalised.titleAm = titleAm;
    }
    const description = trimmed(page["description"]);
    if (description) {
      normalised.description = description;
    }
    const visibleWhen = trimmed(page["visibleWhen"]);
    if (visibleWhen) {
      normalised.visibleWhen = visibleWhen;
    }
    if (page["review"] === true) {
      normalised.review = true;
    }
    pages.push(normalised);
  }
  return pages;
}

/** Wraps stored page definitions back into form-js group containers. */
function pageComponentsOf(pages: FormPage[], components: UnknownRecord[]): FormJsSchema {
  const byKey = new Map(components.map((component) => [String(component["key"]), component]));
  const claimed = new Set<string>();

  const pageComponents = pages.map((page) => {
    const fields = page.fields.filter((field) => byKey.has(field));
    fields.forEach((field) => claimed.add(field));
    return {
      type: "group",
      id: `${PAGE_COMPONENT_PREFIX}${page.key}`,
      key: `${PAGE_COMPONENT_PREFIX}${page.key}`,
      label: page.title,
      showOutline: true,
      components: fields.map((field) => byKey.get(field)),
      [PAGE_PROP]: { ...page, fields },
    };
  });

  // A property the pages do not claim is kept as a loose top-level component
  // rather than dropped: the data must not disappear, and validatePages then
  // reports it as a field outside any page.
  const loose = components.filter((component) => !claimed.has(String(component["key"])));
  return { type: "default", keyed: true, components: [...pageComponents, ...loose] };
}

/** Every page-typed container in the document, at any depth. */
function nestedPageContainers(components: unknown[], depth = 0): Array<{ component: UnknownRecord; depth: number }> {
  const found: Array<{ component: UnknownRecord; depth: number }> = [];
  for (const raw of components) {
    const component = asRecord(raw);
    if (isPageComponent(component)) {
      found.push({ component, depth });
    }
    const children = component["components"];
    if (Array.isArray(children)) {
      found.push(...nestedPageContainers(children, depth + 1));
    }
  }
  return found;
}

/**
 * Everything the designer must fix before a wizard form can be published.
 *
 * <p>Returns an empty list for a classic (page-less) form: the rules only apply
 * once the author has started splitting the form into pages. `error` issues
 * block publishing; `warning` issues are surfaced but do not.</p>
 */
export function validatePages(
  schema: FormJsSchema | null | undefined,
  options: PageValidationOptions = {},
): PageIssue[] {
  const components = Array.isArray(schema?.components) ? ((schema?.components ?? []) as unknown[]) : [];
  if (components.length === 0) {
    return [];
  }

  const topLevel = components.map(asRecord).filter(isPageComponent);
  if (topLevel.length === 0) {
    return [];
  }

  const issues: PageIssue[] = [];
  const error = (code: PageIssueCode, message: string, extra: Partial<PageIssue> = {}) =>
    issues.push({ code, severity: "error", message, ...extra });
  const warning = (code: PageIssueCode, message: string, extra: Partial<PageIssue> = {}) =>
    issues.push({ code, severity: "warning", message, ...extra });

  const pages = topLevel.map((component) => ({ component, page: pageOfComponent(component) }));
  const seenKeys = new Set<string>();
  const fieldOwner = new Map<string, string>();
  let reviewCount = 0;

  for (const { component, page } of pages) {
    if (!page.key) {
      error("missing-page-key", "A page has no key. Every page needs a stable key.");
    } else if (seenKeys.has(page.key)) {
      error("duplicate-page-key", `More than one page uses the key "${page.key}".`, { pageKey: page.key });
    } else {
      seenKeys.add(page.key);
    }

    const label = trimmed(asRecord(component[PAGE_PROP])["title"]) ?? trimmed(component["label"]);
    if (!label) {
      warning("missing-page-title", `Page "${page.key || "?"}" has no title; its key will be shown instead.`, {
        pageKey: page.key,
      });
    }

    if (trimmed(component["path"])) {
      error(
        "page-has-path",
        `Page "${page.key}" sets a data path, which would nest its fields under ${String(component["path"])} and change the submitted payload. Remove the path.`,
        { pageKey: page.key },
      );
    }

    if (page.fields.length === 0 && page.review !== true) {
      error("empty-page", `Page "${page.key}" has no fields. Add a field or delete the page.`, { pageKey: page.key });
    }

    if (page.review === true) {
      reviewCount++;
      if (page.fields.length > 0) {
        warning(
          "review-has-fields",
          `Review page "${page.key}" contains fields; the review page is generated from the data, not authored.`,
          { pageKey: page.key },
        );
      }
    }

    for (const fieldKey of page.fields) {
      const owner = fieldOwner.get(fieldKey);
      if (owner !== undefined && owner !== page.key) {
        error(
          "duplicate-field",
          `Field "${fieldKey}" appears on both "${owner}" and "${page.key}". Each field belongs to exactly one page.`,
          { pageKey: page.key, fieldKey },
        );
      } else {
        fieldOwner.set(fieldKey, page.key);
      }
    }

    const visibleWhen = trimmed(page.visibleWhen);
    if (visibleWhen && options.checkVisibility) {
      const problem = options.checkVisibility(visibleWhen);
      if (problem) {
        error("invalid-visibility", `Page "${page.key}" has an invalid visibility expression: ${problem}`, {
          pageKey: page.key,
        });
      }
    }

  }  if (reviewCount > 1) {
    error("multiple-review-pages", "A form can have only one Review & Submit page.");
  }
  const lastPage = pages[pages.length - 1].page;
  if (reviewCount === 1 && lastPage.review !== true) {
    error(
      "review-not-last",
      `The Review & Submit page must be the last page; "${lastPage.key}" is after it.`,
      { pageKey: lastPage.key },
    );
  }

  for (const fieldKey of fieldKeysOf(components)) {
    if (!fieldOwner.has(fieldKey)) {
      error("field-outside-pages", `Field "${fieldKey}" is not on any page. Move it into a page.`, { fieldKey });
    }
  }

  for (const { component, depth } of nestedPageContainers(components)) {
    if (depth > 0) {
      error(
        "nested-page",
        `Page "${trimmed(asRecord(component[PAGE_PROP])["key"]) ?? "?"}" is nested inside another container; pages must be top-level.`,
        { pageKey: trimmed(asRecord(component[PAGE_PROP])["key"]) },
      );
    }
  }

  return issues;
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
  const pages = documentPages(formJsSchema);
  if (pages.length > 0) {
    // Wizard forms persist their pages next to the flat `properties` they are
    // derived from; the properties themselves stay untouched, so the submitted
    // payload and the backend validator keep working exactly as before.
    const storedPages = pages.map((page) => ({
      key: page.key,
      title: page.title,
      ...(page.titleAm !== undefined ? { titleAm: page.titleAm } : {}),
      ...(page.description !== undefined ? { description: page.description } : {}),
      ...(page.visibleWhen !== undefined ? { visibleWhen: page.visibleWhen } : {}),
      ...(page.review !== undefined ? { review: page.review } : {}),
      fields: page.fields,
    }));
    schema[PAGES_KEY] = storedPages;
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

  const pages = storedPages(jsonSchema);
  if (pages.length === 0) {
    // No wizard pages: the flat single stack, as before.
    return { type: "default", keyed: true, components };
  }
  // Wizard pages were stored; rebuild the group containers the editor shows.
  return pageComponentsOf(pages, components);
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