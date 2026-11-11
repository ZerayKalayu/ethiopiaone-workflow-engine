import { fromJsonSchema, toJsonSchema } from "./form-schema-codec";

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

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) {
  process.exit(1);
}
