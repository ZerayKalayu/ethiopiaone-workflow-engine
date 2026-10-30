import {
  resolveFormsFromGraph,
  readDecisionBinding,
  writeDecisionBinding,
  decisionBindingSource,
} from "./decision-form-binding";

let pass = 0, fail = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, detail ?? ""); }
}

// linear: StartEvent(form A) -> UserTask? Actually business rule task preceded by user task
const graphLinear = {
  nodes: [
    { id: "start", type: "StartEvent", name: "Start", formKey: "INTAKE" },
    { id: "task1", type: "UserTask", name: "Review", formKey: "REVIEW_FORM" },
    { id: "brt", type: "BusinessRuleTask", name: "Fee" },
  ],
  flows: [
    { id: "f1", source: "start", target: "task1" },
    { id: "f2", source: "task1", target: "brt" },
  ],
};
const r1 = resolveFormsFromGraph(graphLinear, "brt");
check("linear collects forms", JSON.stringify(r1.map(x=>x.formKey)) === JSON.stringify(["REVIEW_FORM", "INTAKE"]));

// gateway fan-in
const graphGw = {
  nodes: [
    { id: "tA", type: "UserTask", name: "A", formKey: "FORM_A" },
    { id: "tB", type: "UserTask", name: "B", formKey: "FORM_B" },
    { id: "gw", type: "ExclusiveGateway", name: "gw" },
    { id: "brt", type: "BusinessRuleTask", name: "Fee" },
  ],
  flows: [
    { id: "f1", source: "tA", target: "gw" },
    { id: "f2", source: "tB", target: "gw" },
    { id: "f3", source: "gw", target: "brt" },
  ],
};
const r2 = resolveFormsFromGraph(graphGw, "brt");
check("gateway fan-in collects both", r2.length === 2);

// loop guard
const graphLoop = {
  nodes: [
    { id: "t1", type: "UserTask", name: "T1", formKey: "F1" },
    { id: "gw", type: "ExclusiveGateway", name: "gw" },
  ],
  flows: [
    { id: "f1", source: "t1", target: "gw" },
    { id: "f2", source: "gw", target: "t1" },
  ],
};
const r3 = resolveFormsFromGraph(graphLoop, "t1");
check("loop terminates", r3.length === 1);

// no forms
const graphNone = { nodes: [ { id: "brt", type: "BusinessRuleTask", name: "Fee" } ], flows: [] };
check("no forms -> []", resolveFormsFromGraph(graphNone, "brt").length === 0);

// subprocess
const graphSub = {
  nodes: [
    { id: "sub", type: "SubProcess", name: "Sub", children: [
      { id: "inner", type: "UserTask", name: "Inner", formKey: "INNER_FORM" }
    ] },
    { id: "brt", type: "BusinessRuleTask", name: "Fee" },
  ],
  flows: [ { id: "f", source: "sub", target: "brt" } ],
};
const r4 = resolveFormsFromGraph(graphSub, "brt");
check("subprocess collects inner form", r4.some(x => x.formKey === "INNER_FORM"));

// de-dup
const graphDup = {
  nodes: [
    { id: "t1", type: "UserTask", name: "T1", formKey: "SAME" },
    { id: "t2", type: "UserTask", name: "T2", formKey: "SAME" },
    { id: "brt", type: "BusinessRuleTask", name: "Fee" },
  ],
  flows: [
    { id: "f1", source: "t1", target: "brt" },
    { id: "f2", source: "t2", target: "brt" },
  ],
};
check("duplicate formKey de-duped", resolveFormsFromGraph(graphDup, "brt").length === 1);

// binding read/write (extensionElements)
const decisionEl: any = { extensionElements: { values: [] } };
writeDecisionBinding(decisionEl, "MY_FORM");
check("write stores binding", readDecisionBinding(decisionEl) === "MY_FORM");
check("source manual when manual present", decisionBindingSource("MY_FORM", []) === "manual");
check("source graph when no manual", decisionBindingSource(undefined, ["X"]) === "graph");
writeDecisionBinding(decisionEl, undefined);
check("remove clears binding", readDecisionBinding(decisionEl) === undefined);

console.log("\nRESULT:", pass, "passed", fail, "failed");
process.exit(fail > 0 ? 1 : 0);
