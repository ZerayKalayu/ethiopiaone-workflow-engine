import {
  buildDmnVariableCatalog,
  buildCatalogFromForms,
  flattenComponents,
  feelStringLiteralList,
  findDuplicateKeys,
} from "./dmn-variable-catalog";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, detail ?? ""); }
}

const sampleForm = {
  type: "default",
  components: [
    { id: "g1", type: "group", components: [
      { id: "fullName", key: "fullName", type: "textfield", label: "Full name", validate: { required: true } },
      { id: "age", key: "age", type: "number", label: "Age", decimalDigits: 0, validate: { required: false } },
    ] },
    { id: "applicationType", key: "applicationType", type: "select", label: "Application type", values: [
      { label: "New", value: "NEW" }, { label: "Renewal", value: "RENEWAL" }
    ], validate: { required: true } },
    { id: "gender", key: "gender", type: "radio", label: "Gender", values: [
      { label: "M", value: "M" }, { label: "F", value: "F" }
    ] },
    { id: "docValid", key: "docValid", type: "checkbox", label: "Docs valid" },
    { id: "submittedAt", key: "submittedAt", type: "datetime", label: "Submitted at" },
    { id: "birthDate", key: "birthDate", type: "date", label: "Birth date" },
    { id: "tags", key: "tags", type: "checklist", label: "Tags" },
    { id: "file", key: "file", type: "filepicker", label: "File" },
    { id: "spacer1", type: "spacer" },
    { id: "txt", type: "text", text: "hello" },
    { id: "btn", type: "button", label: "Save" },
    { id: "img", type: "image" },
  ],
};

const mapping = { fullName: "applicantFullName", age: "applicantAge" };
const entries = buildDmnVariableCatalog(sampleForm, mapping);
console.log("Entries:", JSON.stringify(entries, null, 2));

check("count excludes filepicker/group/spacer/text/button/image", entries.length === 8, "got " + entries.length);
const byName = (n: string) => entries.find((e) => e.name === n)!;
check("textfield -> string", byName("applicantFullName").dmnType === "string");
check("number integer flag", byName("applicantAge").integer === true && byName("applicantAge").dmnType === "number");
check("select allowedValues", JSON.stringify(byName("applicationType").allowedValues) === JSON.stringify(["NEW", "RENEWAL"]));
check("radio type string", byName("gender").dmnType === "string");
check("checkbox boolean", byName("docValid").dmnType === "boolean");
check("datetime date and time", byName("submittedAt").dmnType === "date and time");
check("date date", byName("birthDate").dmnType === "date");
check("checklist multiValue", byName("tags").multiValue === true);
check("mapped origin", byName("applicantFullName").origin === "mapped");
check("mapped formKey", byName("applicantFullName").formKey === "fullName");
check("form origin for unmapped", byName("applicationType").origin === "form");
check("required flag", byName("applicantFullName").required === true);
check("group flattened", byName("applicantFullName") !== undefined);

// feelNameValid / alias
const badForm = { components: [ { key: "my field", type: "textfield", label: "x" }, { key: "my-key", type: "textfield", label: "y" } ] };
const badEntries = buildDmnVariableCatalog(badForm, {});
check("space flagged invalid", badEntries[0].feelNameValid === false);
check("space alias", badEntries[0].suggestedAlias === "my_field");
check("hyphen flagged invalid", badEntries[1].feelNameValid === false);
check("hyphen alias", badEntries[1].suggestedAlias === "my_key");

// empty form
check("empty form -> []", buildDmnVariableCatalog({ components: [] }, {}).length === 0);

// missing key excluded
const missing = buildDmnVariableCatalog({ components: [ { type: "textfield", label: "nokey" } ] }, {});
check("missing key excluded", missing.length === 0);

// duplicate keys across two forms
const f1 = { components: [ { key: "x", type: "textfield", label: "X" } ], variableMapping: {} };
const f2 = { components: [ { key: "x", type: "textfield", label: "X2" } ], variableMapping: {} };
const dupEntries = buildCatalogFromForms([f1, f2]);
check("duplicate retained", dupEntries.length === 2);
check("duplicate flagged", dupEntries.every((e) => e.duplicate === true));
check("findDuplicateKeys", findDuplicateKeys([{ key: "x", type: "textfield" }, { key: "x", type: "textfield" }]).includes("x"));

// feelStringLiteralList escaping
check("feel list", feelStringLiteralList(["a\"b", "c\\d"]) === '["a\\\"b", "c\\\\d"]');

// columns flatten
const colForm = { components: [ { type: "columns", columns: [ { components: [ { key: "c1", type: "textfield", label: "C1" } ] } ] } ] };
check("columns flattened", buildDmnVariableCatalog(colForm, {}).length === 1);

// dynamiclist flatten
const dlForm = { components: [ { type: "dynamiclist", components: [ { key: "dlf", type: "textfield", label: "DLF" } ] } ] };
check("dynamiclist flattened", buildDmnVariableCatalog(dlForm, {}).length === 1);

// dmn outputs origin
const withOut = buildDmnVariableCatalog({ components: [] }, {}, { dmnOutputs: [ { name: "score", dmnType: "number" } ] });
check("dmn-output origin", withOut[0].origin === "dmn-output");

console.log("\nRESULT:", pass, "passed", fail, "failed");
process.exit(fail > 0 ? 1 : 0);
