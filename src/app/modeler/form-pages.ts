import { FormJsSchema, FormJsonSchema } from "../models/form.model";
import {
  documentPages,
  fieldKeysOf,
  isPageComponent,
  PAGE_COMPONENT_PREFIX,
  PAGE_PROP,
  FormPage,
} from "./form-schema-codec";

/**
 * Pure wizard-page operations on a form-js editor document, plus the action
 * union the designer's page navigator emits.
 *
 * <p>All operations clone the input and return a new document, so they can be
 * unit tested without an editor and composed safely. The host applies the
 * result through {@code FormCanvasComponent.applyEditorSchema}, which re-imports
 * into the live editor exactly like an external edit would.</p>
 */

type UnknownRecord = Record<string, unknown>;

/** The fields of a page patch, as far as the runtime cares. */
export type RenamePagePatch = Partial<
  Pick<FormPage, "title" | "titleAm" | "description" | "visibleWhen" | "review">
>;

/** Everything the designer's page navigator can do to a form's pages. */
export type FormPageAction =
  | { type: "add-page"; title?: string; titleAm?: string }
  | { type: "rename-page"; key: string; patch: RenamePagePatch }
  | { type: "move-page"; key: string; direction: -1 | 1 }
  | { type: "delete-page"; key: string }
  | { type: "convert-to-pages"; pageSize?: number }
  | { type: "move-field"; fromPageKey: string; toPageKey: string; fieldKey: string };

function topLevelComponents(schema: FormJsSchema): UnknownRecord[] {
  const components = schema?.components;
  return Array.isArray(components) ? (components as UnknownRecord[]) : [];
}

function withComponents(schema: FormJsSchema, components: UnknownRecord[]): FormJsSchema {
  return { ...schema, components };
}

function cloneSchema(schema: FormJsSchema): FormJsSchema {
  return JSON.parse(JSON.stringify(schema)) as FormJsSchema;
}

function uniqueKey(base: string, taken: Set<string>): string {
  const slug =
    base
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "page";
  let key = slug;
  let n = 2;
  while (taken.has(key)) {
    key = `${slug}-${n++}`;
  }
  return key;
}

function componentByKey(components: UnknownRecord[], key: string): UnknownRecord | undefined {
  return components.find((component) => String(component["key"]) === key);
}

function groupForPage(page: FormPage, components: UnknownRecord[]): UnknownRecord {
  const fieldComponents = page.fields
    .map((field) => componentByKey(components, field))
    .filter((component): component is UnknownRecord => !!component);
  return {
    type: "group",
    id: `${PAGE_COMPONENT_PREFIX}${page.key}`,
    key: `${PAGE_COMPONENT_PREFIX}${page.key}`,
    label: page.title,
    showOutline: true,
    components: fieldComponents,
    [PAGE_PROP]: { ...page, fields: fieldComponents.map((component) => String(component["key"])) },
  };
}

function pageListOf(doc: FormJsSchema): Array<{ component: UnknownRecord; page: FormPage }> {
  const topLevel = topLevelComponents(doc).filter(isPageComponent);
  return topLevel.map((component) => ({ component, page: pageFromComponent(component) }));
}

function pageFromComponent(component: UnknownRecord): FormPage {
  const metadata = (component[PAGE_PROP] ?? {}) as Record<string, unknown>;
  const key =
    String(metadata["key"] ?? component["key"] ?? "").replace(new RegExp(`^${PAGE_COMPONENT_PREFIX}`), "") ||
    "";
  const title = String(metadata["title"] ?? component["label"] ?? key);
  const fields = Array.isArray(metadata["fields"])
    ? (metadata["fields"] as unknown[]).map((field) => String(field))
    : [];
  const page: FormPage = { key, title, fields };
  if (typeof metadata["titleAm"] === "string") page.titleAm = metadata["titleAm"];
  if (typeof metadata["description"] === "string") page.description = metadata["description"];
  if (typeof metadata["visibleWhen"] === "string") page.visibleWhen = metadata["visibleWhen"];
  if (metadata["review"] === true) page.review = true;
  return page;
}

/** A new, empty page appended after the last one. */
export function createPage(
  schema: FormJsSchema,
  title: string,
  fields: string[],
  meta: Partial<Pick<FormPage, "titleAm" | "description" | "visibleWhen" | "review">> = {},
): FormJsSchema {
  const doc = cloneSchema(schema);
  const components = topLevelComponents(doc);
  const pages = documentPages(doc);
  const key = uniqueKey(title, new Set(pages.map((page) => page.key)));
  const page: FormPage = {
    key,
    title,
    fields,
    ...(meta.titleAm !== undefined ? { titleAm: meta.titleAm } : {}),
    ...(meta.description !== undefined ? { description: meta.description } : {}),
    ...(meta.visibleWhen !== undefined ? { visibleWhen: meta.visibleWhen } : {}),
    ...(meta.review !== undefined ? { review: meta.review } : {}),
  };
  components.push(groupForPage(page, components));
  return withComponents(doc, components);
}

/** Renames a page (title/Amharic title/description/visibility/review). */
export function renamePage(
  schema: FormJsSchema,
  key: string,
  patch: RenamePagePatch,
): FormJsSchema {
  const doc = cloneSchema(schema);
  const components = topLevelComponents(doc);
  let found = false;
  for (const component of components) {
    if (!isPageComponent(component)) continue;
    const page = pageFromComponent(component);
    if (page.key !== key) continue;
    found = true;
    if (patch.title !== undefined) {
      component["label"] = patch.title;
      (component[PAGE_PROP] as Record<string, unknown>)["title"] = patch.title;
    }
    if (patch.titleAm !== undefined) (component[PAGE_PROP] as Record<string, unknown>)["titleAm"] = patch.titleAm;
    if (patch.description !== undefined) (component[PAGE_PROP] as Record<string, unknown>)["description"] = patch.description;
    if (patch.visibleWhen !== undefined) (component[PAGE_PROP] as Record<string, unknown>)["visibleWhen"] = patch.visibleWhen;
    if (patch.review !== undefined) (component[PAGE_PROP] as Record<string, unknown>)["review"] = patch.review;
  }
  if (!found) return doc;
  return doc;
}

/** Moves a page one position up (direction -1) or down (direction 1). */
export function movePage(schema: FormJsSchema, key: string, direction: -1 | 1): FormJsSchema {
  const doc = cloneSchema(schema);
  const components = topLevelComponents(doc);
  const index = components.findIndex(
    (component) => isPageComponent(component) && (pageFromComponent(component) as unknown as { key: string }).key === key,
  );
  if (index < 0) return doc;
  const target = index + direction;
  const last = components.length - 1;
  const clamped = Math.max(0, Math.min(target, last));
  if (clamped === index) return doc;
  const [item] = components.splice(index, 1);
  components.splice(clamped, 0, item);
  return withComponents(doc, components);
}

/** Deletes a page (the caller refuses to delete the review page). */
export function deletePage(schema: FormJsSchema, key: string): FormJsSchema {
  const doc = cloneSchema(schema);
  const components = topLevelComponents(doc).filter(
    (component) => !(isPageComponent(component) && (pageFromComponent(component) as unknown as { key: string }).key === key),
  );
  return withComponents(doc, components);
}

/** Moves a field from one page to the end of another page. */
export function moveFieldToPage(schema: FormJsSchema, fromPageKey: string, toPageKey: string, fieldKey: string): FormJsSchema {
  const doc = cloneSchema(schema);
  const components = topLevelComponents(doc);
  const source = components.find(
    (component) => isPageComponent(component) && (pageFromComponent(component) as unknown as { key: string }).key === fromPageKey,
  );
  if (!source) return doc;

  const sourceFields = Array.isArray(source["components"]) ? (source["components"] as UnknownRecord[]) : [];
  const withoutField = sourceFields.filter((component) => String(component["key"]) !== fieldKey);
  source["components"] = withoutField;
  (source[PAGE_PROP] as Record<string, unknown>)["fields"] = [
    ...((source[PAGE_PROP] as Record<string, unknown>)["fields"] as string[] ?? []).filter((f) => f !== fieldKey),
  ];

  const target = components.find(
    (component) => isPageComponent(component) && (pageFromComponent(component) as unknown as { key: string }).key === toPageKey,
  );
  if (!target) return doc;

  const targetFields = Array.isArray(target["components"]) ? (target["components"] as UnknownRecord[]) : [];
  const targetField = componentByKey(components, fieldKey);
  if (targetField && !targetFields.some((c) => String(c["key"]) === fieldKey)) targetFields.push(targetField);
  (target[PAGE_PROP] as Record<string, unknown>)["fields"] = [
    ...((target[PAGE_PROP] as Record<string, unknown>)["fields"] as string[] ?? []),
    fieldKey,
  ];

  return doc;
}

/**
 * One-click conversion of a flat, page-less form into pages: contiguous
 * chunks of `pageSize` fields become pages, plus a generated final Review &
 * Submit page. Returns the converted document and the pages it created.
 */
export function convertToPages(schema: FormJsSchema, pageSize = 3): { schema: FormJsSchema; pages: FormPage[] } {
  const doc = cloneSchema(schema);
  const components = topLevelComponents(doc);
  const keys = fieldKeysOf(components).map((key) => String(key));
  const byKey = new Map(components.map((component) => [String(component["key"]), component]));

  const groups: UnknownRecord[] = [];
  const pages: FormPage[] = [];
  const chunkSize = Math.max(1, pageSize);
  for (let start = 0; start < keys.length; start += chunkSize) {
    const chunk = keys.slice(start, start + chunkSize);
    const first = byKey.get(chunk[0]) as UnknownRecord;
    const key = `page-${pages.length + 1}`;
    const title = String((first as Record<string, unknown>)["label"] ?? `Page ${pages.length + 1}`);
    const page: FormPage = { key, title, fields: chunk };
    groups.push(groupForPage(page, components));
    pages.push(page);
  }

  if (keys.length > 0) {
    const review: FormPage = { key: "review", title: "Review & Submit", fields: [], review: true };
    groups.push(groupForPage(review, components));
    pages.push(review);
  }

  const converted = withComponents(doc, [...components.filter((component) => !isPageComponent(component)), ...groups]);
  return { schema: converted, pages };
}

/** Applies a designer page action to a form document. */
export function applyPageAction(schema: FormJsSchema, action: FormPageAction): FormJsSchema {
  switch (action.type) {
    case "add-page":
      return createPage(schema, action.title ?? "New page", [], {
        ...(action.titleAm !== undefined ? { titleAm: action.titleAm } : {}),
      });
    case "rename-page":
      return renamePage(schema, action.key, action.patch);
    case "move-page":
      return movePage(schema, action.key, action.direction);
    case "delete-page":
      return deletePage(schema, action.key);
    case "convert-to-pages": {
      const { schema: converted } = convertToPages(schema, action.pageSize ?? 3);
      return converted;
    }
    case "move-field":
      return moveFieldToPage(schema, action.fromPageKey, action.toPageKey, action.fieldKey);
  }
}

export type { FormJsonSchema };
