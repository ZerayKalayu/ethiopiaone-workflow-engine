import { fromJsonSchema, toJsonSchema, validatePages } from "./form-schema-codec";

/**
 * The codec round trip, as a plain node script (same shape as the DMN tests:
 * no Karma/Jest on this project, `npm run test:codec` compiles then runs it).
 *
 * The passport regression is the case that matters: form-js 2.x writes a static
 * select as `{ values: [...] }` with no `valuesSource` flag, and the old codec
 * refused to persist `values` unless that flag said `static`. Every published
 * dropdown therefore carried no options and the citizen page fell back to
 * form-js's own placeholder, the literal "Value".
 */

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    pass++;
    console.log("PASS:", name);
  } else {
    fail++;
    console.log("FAIL:", name, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const select = (key: string, values: unknown[], extra: Record<string, unknown> = {}) => ({
  id: key,
  key,
  type: "select",
  label: key,
  values,
  ...extra,
});

const doc = (...components: unknown[]) => ({ type: "default", keyed: true, components });

const propOf = (schema: Record<string, unknown>, key: string) =>
  ((schema["properties"] as Record<string, unknown>)[key]) as Record<string, unknown>;

const componentsOf = (schema: unknown) =>
  (schema as { components: Record<string, unknown>[] }).components;

// --- toJsonSchema ---------------------------------------------------------

{
  // form-js 2.x selects carry `values` and no `valuesSource` flag.
  const schema = toJsonSchema(doc(select("applicationType", ["NEW", "RENEWAL"])));
  const prop = propOf(schema, "applicationType");
  check("writes enum without a valuesSource flag", JSON.stringify(prop["enum"]) === JSON.stringify(["NEW", "RENEWAL"]), prop);
  check("writes x-form-js-values", JSON.stringify(prop["x-form-js-values"]) === JSON.stringify([
    { value: "NEW", label: "NEW" },
    { value: "RENEWAL", label: "RENEWAL" },
  ]), prop["x-form-js-values"]);
  check("keeps the select component type", prop["x-form-js-type"] === "select", prop);
}

{
  const schema = toJsonSchema(doc(select("reason", [
    { value: "EXPIRED", label: "Expired" },
    { value: "PAGE_RUNOUT", label: "Page runout" },
    { value: "LOST", label: "Lost" },
  ])));
  const prop = propOf(schema, "reason");
  check("lossless labels in x-form-js-values", JSON.stringify(prop["x-form-js-values"]) === JSON.stringify([
    { value: "EXPIRED", label: "Expired" },
    { value: "PAGE_RUNOUT", label: "Page runout" },
    { value: "LOST", label: "Lost" },
  ]), prop["x-form-js-values"]);
  check("enum carries only the values", JSON.stringify(prop["enum"]) === JSON.stringify(["EXPIRED", "PAGE_RUNOUT", "LOST"]), prop["enum"]);
  check("x-form-js-enum-labels kept for older readers", JSON.stringify(prop["x-form-js-enum-labels"]) === JSON.stringify(["Expired", "Page runout", "Lost"]), prop["x-form-js-enum-labels"]);
}

{
  // form-js seeds a new select with exactly this option; it is not authored.
  const schema = toJsonSchema(doc(select("empty", [{ label: "Value", value: "value" }])));
  const prop = propOf(schema, "empty");
  check("drops the form-js default placeholder", prop["enum"] === undefined && prop["x-form-js-values"] === undefined, prop);
}

{
  const schema = toJsonSchema(doc(select("empty", [])));
  const prop = propOf(schema, "empty");
  check("omits options for an empty select", prop["enum"] === undefined && prop["x-form-js-values"] === undefined, prop);
}

{
  const schema = toJsonSchema(doc(select("reason", [
    { value: "EXPIRED", label: "Expired" },
    { value: "LOST", label: "Lost" },
  ])));
  const json = JSON.stringify(schema);
  check("never emits the default Value placeholder", !json.includes('"Value"'), json);
}

// --- fromJsonSchema -------------------------------------------------------

{
  const back = fromJsonSchema({
    type: "object",
    properties: {
      reason: {
        type: "string",
        "x-form-js-type": "select",
        "x-form-js-values": [
          { value: "EXPIRED", label: "Expired" },
          { value: "LOST", label: "Lost" },
        ],
      },
    },
  });
  check("reads x-form-js-values with labels", JSON.stringify(componentsOf(back)[0]["values"]) === JSON.stringify([
    { value: "EXPIRED", label: "Expired" },
    { value: "LOST", label: "Lost" },
  ]), componentsOf(back)[0]["values"]);
}

{
  const back = fromJsonSchema({
    type: "object",
    properties: { reason: { type: "string", "x-form-js-type": "select", oneOf: [{ const: "EXPIRED" }, { const: "LOST" }] } },
  });
  check("falls back to oneOf", JSON.stringify(componentsOf(back)[0]["values"]) === JSON.stringify([
    { value: "EXPIRED", label: "EXPIRED" },
    { value: "LOST", label: "LOST" },
  ]), componentsOf(back)[0]["values"]);
}

{
  const back = fromJsonSchema({
    type: "object",
    properties: { reason: { type: "string", "x-form-js-type": "select", enum: ["NEW", "RENEW"], "x-form-js-enum-labels": ["New", "Renewal"] } },
  });
  check("falls back to enum + labels", JSON.stringify(componentsOf(back)[0]["values"]) === JSON.stringify([
    { value: "NEW", label: "New" },
    { value: "RENEW", label: "Renewal" },
  ]), componentsOf(back)[0]["values"]);
}

{
  const back = fromJsonSchema({
    type: "object",
    properties: { tier: { type: "string", enum: ["a", "b"] } },
  });
  const component = componentsOf(back)[0];
  check("an enum with no type becomes a select", component["type"] === "select", component);
  check("label defaults to the value", JSON.stringify(component["values"]) === JSON.stringify([
    { value: "a", label: "a" },
    { value: "b", label: "b" },
  ]), component["values"]);
}

// --- round trip -----------------------------------------------------------

{
  const original = doc(select("applicationType", [
    { value: "NEW", label: "New passport" },
    { value: "RENEWAL", label: "Renewal" },
    { value: "LOST", label: "Lost" },
  ]));
  const back = fromJsonSchema(toJsonSchema(original));
  const component = componentsOf(back)[0];
  check("round trip keeps the select type", component["type"] === "select", component);
  check(
    "round trip keeps every value and label",
    JSON.stringify(component["values"]) === JSON.stringify([
      { value: "NEW", label: "New passport" },
      { value: "RENEWAL", label: "Renewal" },
      { value: "LOST", label: "Lost" },
    ]),
    component["values"],
  );
  check("round trip adds no valuesSource flag", component["valuesSource"] === undefined, component);
}

{
  // A second trip must be byte-identical: save/publish/save is not allowed to
  // drift.
  const once = toJsonSchema(doc(select("reason", [
    { value: "EXPIRED", label: "Expired" },
    { value: "LOST", label: "Lost" },
  ])));
  const twice = toJsonSchema(fromJsonSchema(once));
  check("second round trip is identical", JSON.stringify(once) === JSON.stringify(twice), { once, twice });
}

// --- multi-page (wizard) -------------------------------------------------------

/**
 * A page container as the designer writes it: a `group` carrying `x-page`.
 * Mirrors what the designer will build, including the flat (un-nested) payload
 * the group keeps via its pathed-without-path semantics.
 */
const pageGroup = (key: string, label: string, fields: string[], extra: Record<string, unknown> = {}) => ({
  type: "group",
  id: `page-${key}`,
  key: `page-${key}`,
  label,
  showOutline: true,
  components: fields.map((field) => ({ id: field, key: field, type: "textfield", label: field })),
  "x-page": { key, title: label, fields },
  ...extra,
});

{
  // A wizard document publishes pages next to the flat properties.
  const schema = toJsonSchema(
    doc(
      pageGroup("applicant", "Applicant information", ["firstName"]),
      pageGroup("passport", "Passport details", ["passportNumber"]),
    ),
  );
  const pages = schema["x-form-js-pages"] as Array<Record<string, unknown>> | undefined;
  check("emits x-form-js-pages for a wizard form", Array.isArray(pages) && (pages?.length ?? 0) === 2, schema);
  check(
    "keeps the stored properties flat (no page-nested objects)",
    !JSON.stringify(schema).includes("page-applicant"),
    schema,
  );
  check(
    "derives the page field lists",
    JSON.stringify(pages?.[0]?.["fields"]) === JSON.stringify(["firstName"]),
    pages?.[0]?.["fields"],
  );
  check(
    "stores the page titles",
    pages?.[1]?.["title"] === "Passport details",
    pages?.[1]?.["title"],
  );
}

{
  // A classic document keeps no pages at all.
  const schema = toJsonSchema(doc(select("reason", [{ value: "EXPIRED", label: "Expired" }])));
  check("a classic document stores no pages", (schema as Record<string, unknown>)["x-form-js-pages"] === undefined, schema);
}

{
  // Wizard round trip: stored pages rebuild the group containers, and the
  // second pass is byte-identical (save/publish/save may not drift).
  const wizard = doc(
    pageGroup("applicant", "Applicant information", ["firstName"]),
    pageGroup("passport", "Passport details", ["passportNumber"]),
    {
      type: "group",
      id: "page-review",
      key: "page-review",
      label: "Review & Submit",
      showOutline: true,
      components: [],
      "x-page": { key: "review", title: "Review & Submit", review: true, fields: [] },
    },
  );
  const once = toJsonSchema(wizard);
  const back = fromJsonSchema(once);
  const groups = (back as unknown as { components: Array<Record<string, unknown>> }).components.filter(
    (component) => component["type"] === "group",
  );
  check("a stored wizard rebuilds group containers", groups.length === 3, groups);
  const reviewGroup = groups[2] ?? {};
  check("the review page is marked for review", (reviewGroup["x-page"] as Record<string, unknown>)["review"] === true, reviewGroup);
  const twice = toJsonSchema(back);
  check("wizard round trip is identical on the second pass", JSON.stringify(once) === JSON.stringify(twice), { once, twice });
}

{
  // The pages own the field lists, but the flat properties still carry every
  // field the backend validator and the submission contract need.
  const schema = toJsonSchema(
    doc(
      pageGroup("applicant", "Applicant information", ["firstName"]),
      pageGroup("passport", "Passport details", ["passportNumber"]),
    ),
  );
  check(
    "flat properties still carry the page fields",
    Object.keys((schema["properties"] as Record<string, unknown>) as object).length === 2,
    schema,
  );
}

// --- multi-page validation ----------------------------------------------------

{
  const ok = doc(pageGroup("applicant", "Applicant information", ["firstName"]));
  const issues = validatePages(ok, { checkVisibility: () => null });
  check("a well-formed single-page wizard has no issues", issues.length === 0, issues);

  const duplicate = doc(
    pageGroup("applicant", "Applicant information", ["firstName"]),
    pageGroup("applicant", "Applicant details", ["lastName"]),
  );
  const duplicateIssues = validatePages(duplicate);
  check(
    "duplicate page keys are errors",
    duplicateIssues.some((issue) => issue.code === "duplicate-page-key" && issue.severity === "error"),
    duplicateIssues,
  );

  const empty = doc(pageGroup("applicant", "Applicant information", []));
  const emptyIssues = validatePages(empty);
  check(
    "an empty page is an error",
    emptyIssues.some((issue) => issue.code === "empty-page"),
    emptyIssues,
  );

  const outside = doc(
    pageGroup("applicant", "Applicant information", ["firstName"]),
    { id: "loose", key: "loose", type: "textfield", label: "Loose" },
  );
  const outsideIssues = validatePages(outside);
  check(
    "a field outside any page is an error",
    outsideIssues.some((issue) => issue.code === "field-outside-pages"),
    outsideIssues,
  );

  const duplicateField = doc(
    pageGroup("applicant", "Applicant information", ["firstName"]),
    pageGroup("passport", "Passport details", ["firstName"]),
  );
  const duplicateFieldIssues = validatePages(duplicateField);
  check(
    "a field on two pages is an error",
    duplicateFieldIssues.some((issue) => issue.code === "duplicate-field"),
    duplicateFieldIssues,
  );

  const reviewFirst = doc(
    pageGroup("review", "Review & Submit", [], { "x-page": { key: "review", title: "Review & Submit", review: true, fields: [] } }),
    pageGroup("applicant", "Applicant information", ["firstName"]),
  );
  const reviewIssues = validatePages(reviewFirst);
  check(
    "the review page must be last",
    reviewIssues.some((issue) => issue.code === "review-not-last"),
    reviewIssues,
  );

  const missingKey = doc({
    type: "group",
    label: "Applicant information",
    components: [{ id: "firstName", key: "firstName", type: "textfield" }],
    "x-page": { title: "Applicant information", fields: ["firstName"] },
  });
  const missingKeyIssues = validatePages(missingKey);
  check(
    "a page without a key is an error",
    missingKeyIssues.some((issue) => issue.code === "missing-page-key"),
    missingKeyIssues,
  );

  const badVisibility = doc(pageGroup("applicant", "Applicant information", ["firstName"], { "x-page": { key: "applicant", title: "Applicant information", visibleWhen: "this is not a unary test", fields: ["firstName"] } }));
  const visibilityIssues = validatePages(badVisibility, { checkVisibility: () => "not a unary test" });
  check(
    "an invalid visibility expression is an error",
    visibilityIssues.some((issue) => issue.code === "invalid-visibility"),
    visibilityIssues,
  );

  const classic = doc(select("reason", [{ value: "EXPIRED", label: "Expired" }]));
  check("a classic form has no page issues", validatePages(classic).length === 0);

  const nested = doc(
    pageGroup("applicant", "Applicant information", ["firstName"]),
    { type: "group", label: "Outer", components: [pageGroup("nested-page", "Nested", ["other"])] },
  );
  const nestedIssues = validatePages(nested);
  check(
    "a nested page is an error",
    nestedIssues.some((issue) => issue.code === "nested-page"),
    nestedIssues,
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) {
  process.exit(1);
}
