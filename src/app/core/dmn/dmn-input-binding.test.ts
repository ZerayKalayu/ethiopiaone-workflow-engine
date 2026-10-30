import { applyFieldToInputClause, isLinkedToField, inputExpressionText, syncInputValues } from "./dmn-input-binding";
import { DmnVariableCatalogEntry } from "./dmn-variable-catalog";

let pass = 0, fail = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, detail ?? ""); }
}

const entry: DmnVariableCatalogEntry = {
  name: "applicationType",
  label: "Application type",
  formKey: "applicationType",
  sourceComponentType: "select",
  dmnType: "string",
  allowedValues: ["NEW", "RENEWAL"],
  required: true,
  origin: "form",
  multiValue: false,
  integer: false,
  feelNameValid: true,
  duplicate: false,
};

const clause: any = { inputExpression: { text: "", typeRef: "string" } };
const res = applyFieldToInputClause(clause, entry);
check("expression set", res.expression === "applicationType" && inputExpressionText(clause) === "applicationType");
check("typeRef set", clause.inputExpression.typeRef === "string");
check("label default set", clause.label === "Application type");
check("inputValues set", clause.inputValues.text === '["NEW", "RENEWAL"]');
check("no typeRef on input clause", (clause as any).typeRef === undefined);
check("linked detected", isLinkedToField(clause, [entry])?.name === "applicationType");

// advanced custom expression not linked
const clause2: any = { inputExpression: { text: "foo + bar" } };
check("not linked", isLinkedToField(clause2, [entry]) === undefined);

// sync values
const clause3: any = { inputExpression: { text: "applicationType" }, inputValues: { text: "old" } };
syncInputValues(clause3, entry);
check("sync updates", clause3.inputValues.text === '["NEW", "RENEWAL"]');

// date and time typeRef
const dateEntry: any = { ...entry, name: "submittedAt", dmnType: "date and time", allowedValues: [] };
const clause4: any = {};
applyFieldToInputClause(clause4, dateEntry);
check("date and time typeRef", clause4.inputExpression.typeRef === "date and time");

console.log("\nRESULT:", pass, "passed", fail, "failed");
process.exit(fail > 0 ? 1 : 0);
