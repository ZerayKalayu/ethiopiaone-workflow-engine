import {
  checkFormSchema,
  checkJson,
  checkSize,
  checkXmlWellFormed,
  extractDmnDecisionId,
  extractDmnDefinitionsId,
  extractEthioCalledDecisionRefs,
  extractEthioFormKeys,
  extractProcessId,
  formatJson,
  formatXml,
  hasBpmnDi,
  hasDmnDi,
  hasDtdOrExternalEntities,
  MAX_DOCUMENT_SIZE,
  prepareFormSchema,
} from "./code-import";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log("PASS:", name);
  } else {
    fail++;
    console.log("FAIL:", name, detail === undefined ? "" : JSON.stringify(detail));
  }
}

// ------------------------------------------------------------------ size

{
  const small = "a".repeat(100);
  const big = "x".repeat(MAX_DOCUMENT_SIZE + 1);
  const r1 = checkSize(small, "small.json");
  check("checkSize accepts small document", r1.ok === true && r1.issues.length === 0);
  const r2 = checkSize(big, "big.json");
  check("checkSize rejects document over 2 MB", r2.ok === false && r2.issues.length > 0);
  check("checkSize reports MB in message", /2 MB/.test(r2.issues[0]?.message ?? ""));
}

// ------------------------------------------------------------------ DTD / external entities

{
  check("hasDtdOrExternalEntities detects DOCTYPE", hasDtdOrExternalEntities("<!DOCTYPE foo[]>") === true);
  check("hasDtdOrExternalEntities detects ENTITY", hasDtdOrExternalEntities("<!ENTITY x SYSTEM 'http://evil/'>") === true);
  check("hasDtdOrExternalEntities detects SYSTEM", hasDtdOrExternalEntities("<!DOCTYPE foo SYSTEM 'http://evil/'>") === true);
  check("hasDtdOrExternalEntities detects PUBLIC", hasDtdOrExternalEntities("<!DOCTYPE foo PUBLIC 'x' 'http://evil/'>") === true);
  check("hasDtdOrExternalEntities clean XML", hasDtdOrExternalEntities("<root><child/></root>") === false);
}

// ------------------------------------------------------------------ XML well-formedness

{
  // Note: Node has no DOMParser, so checkXmlWellFormed degrades gracefully.
  const ok = checkXmlWellFormed("<root><child/></root>");
  check("checkXmlWellFormed does not throw on clean XML (no DOMParser)", ok.ok === true);
  const dtd = checkXmlWellFormed("<!DOCTYPE foo[]>");
  check("checkXmlWellFormed rejects DOCTYPE", dtd.ok === false);
  const entity = checkXmlWellFormed("<!ENTITY x SYSTEM 'http://evil/'>");
  check("checkXmlWellFormed rejects ENTITY", entity.ok === false);
}

// ------------------------------------------------------------------ JSON

{
  const ok = checkJson('{"a": 1}');
  check("checkJson parses valid JSON", ok.ok === true && ok.value !== undefined);
  const bad = checkJson('{"a": }');
  check("checkJson rejects invalid JSON", bad.ok === false && bad.issues.length === 1);
  check("checkJson invalid has line/col", bad.issues[0]?.line >= 1 && bad.issues[0]?.column >= 1);
}

// ------------------------------------------------------------------ Form schema

{
  const validDoc = { components: [{ id: "f1", key: "f1", type: "textfield" }], executionPlatform: "camunda" };
  const r1 = checkFormSchema(validDoc);
  check("checkFormSchema accepts object with components", r1.ok === true && r1.issues.length === 0);
  const r2 = checkFormSchema(null);
  check("checkFormSchema rejects null", r2.ok === false);
  const r3 = checkFormSchema({});
  check("checkFormSchema rejects missing components", r3.ok === false);
  const r4 = checkFormSchema([1, 2, 3]);
  check("checkFormSchema rejects array", r4.ok === false);
}

// ------------------------------------------------------------------ DI detection

{
  check("hasBpmnDi true", hasBpmnDi("<bpmndi:BPMNDiagram></bpmndi:BPMNDiagram>") === true);
  check("hasBpmnDi false", hasBpmnDi("<bpmn:process id=\"P\"/>") === false);
  check("hasBpmnDi true with alternative prefix", hasBpmnDi('<diag:BPMNDiagram xmlns:diag="http://www.omg.org/spec/BPMN/20100524/DI"/>') === true);
  check("hasBpmnDi true with unprefixed DI element", hasBpmnDi('<BPMNDiagram xmlns="http://www.omg.org/spec/BPMN/20100524/DI"></BPMNDiagram>') === true);
  check("hasBpmnDi true with self-closing BPMNShape", hasBpmnDi('<bpmndi:BPMNShape id="Shape_1"/>') === true);
  check("hasBpmnDi false for process-only document", hasBpmnDi("<bpmn:process id=\"P\"></bpmn:process>") === false);
  check("hasDmnDi true", hasDmnDi("<dmndi:DMNDI></dmndi:DMNDI>") === true);
  check("hasDmnDi true with alternative prefix", hasDmnDi('<diag:DMNDI xmlns:diag="http://www.omg.org/spec/DMN/20151101/dmnDI"/>') === true);
  check("hasDmnDi false", hasDmnDi("<definitions id=\"D\"/>") === false);
}

// ------------------------------------------------------------------ ethio reference extraction

{
  const bpmn = `
    <ethio:formDefinition formKey="FORM_1"/>
    <ethio:formDefinition formKey="FORM_2"/>
    <ethio:calledDecision decisionRef="DEC_A"/>
    <ethio:calledDecision decisionRef="DEC_B"/>
    <ethio:calledDecision decisionRef="DEC_A"/>
  `;
  const keys = extractEthioFormKeys(bpmn);
  check("extractEthioFormKeys dedupes", keys.length === 2 && keys.includes("FORM_1") && keys.includes("FORM_2"));
  const refs = extractEthioCalledDecisionRefs(bpmn);
  check("extractEthioCalledDecisionRefs dedupes", refs.length === 2 && refs.includes("DEC_A") && refs.includes("DEC_B"));
  check("extractEthioFormKeys empty", extractEthioFormKeys("<root/>").length === 0);
}

// ------------------------------------------------------------------ id extraction

{
  check("extractProcessId prefixed", extractProcessId("<bpmn:process id=\"Proc_1\"/>") === "Proc_1");
  check("extractProcessId unprefixed", extractProcessId("<process id=\"Proc_2\"/>") === "Proc_2");
  check("extractProcessId none", extractProcessId("<root/>") === null);
  check("extractDmnDecisionId prefixed", extractDmnDecisionId("<dmn:decision id=\"Dec_1\"/>") === "Dec_1");
  check("extractDmnDecisionId unprefixed", extractDmnDecisionId("<decision id=\"Dec_2\"/>") === "Dec_2");
  check("extractDmnDecisionId none", extractDmnDecisionId("<root/>") === null);
  check("extractDmnDefinitionsId", extractDmnDefinitionsId('<definitions id="Def_1"/>') === "Def_1");
  check("extractDmnDefinitionsId none", extractDmnDefinitionsId("<root/>") === null);
}

// ------------------------------------------------------------------ formatting

{
  const jf = formatJson('{"b":1,"a":2}');
  check("formatJson pretty-prints", jf.ok === true && jf.value === '{\n  "b": 1,\n  "a": 2\n}\n');
  const jbad = formatJson('{not json}');
  check("formatJson reports invalid JSON", jbad.ok === false && jbad.issues.length === 1);

  const xf = formatXml("<root><child/></root>");
  check("formatXml degrades without DOMParser", xf.ok === false || xf.value === "<root><child/></root>");
}

// ------------------------------------------------------------------ prepareFormSchema

{
  // Native form-js schema (has "components") — imported directly.
  const formJsDoc = { type: "default", keyed: true, components: [{ id: "f1", key: "f1", type: "textfield" }] };
  const r1 = prepareFormSchema(formJsDoc);
  check("prepareFormSchema accepts native form-js schema", r1 !== null && Array.isArray(r1?.components) && r1?.components.length === 1);

  // Malam JSON Schema (has "properties") — converted via codec.
  const malamSchema = {
    type: "object",
    properties: {
      fullName: { type: "string", title: "Full Name", "x-form-js-type": "textfield" },
    },
    required: ["fullName"],
  };
  const r2 = prepareFormSchema(malamSchema);
  check("prepareFormSchema converts Malam JSON Schema", r2 !== null && Array.isArray(r2?.components) && r2?.components.length === 1);
  const comp0 = (r2?.components as unknown[])![0] as { type?: string };
  check("prepareFormSchema sets component type from x-form-js-type", comp0?.type === "textfield");

  // Not a form document at all.
  const r3 = prepareFormSchema({ not: "a form" });
  check("prepareFormSchema rejects non-form document", r3 === null);

  const r4 = prepareFormSchema(null);
  check("prepareFormSchema rejects null", r4 === null);

  const r5 = prepareFormSchema([1, 2, 3]);
  check("prepareFormSchema rejects array", r5 === null);
}

// ------------------------------------------------------------------ BPMN XML -> Diagram import path

{
  const withDi = `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"><bpmn:process id="P"><bpmn:startEvent id="S"/></bpmn:process><bpmndi:BPMNDiagram id="D"><bpmndi:BPMNPlane id="Pl" bpmnElement="P"><bpmndi:BPMNShape id="Sh" bpmnElement="S"><dc:Bounds xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" x="0" y="0" width="36" height="36"/></bpmndi:BPMNShape></bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>`;
  check("BPMN import path: valid XML with DI detected", hasBpmnDi(withDi) === true);
  check("BPMN import path: valid XML with DI well-formed", checkXmlWellFormed(withDi).ok === true);

  const withoutDi = `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:ethio="https://ethiopiaone.io/schema/1.0/bpmn"><bpmn:process id="P"><bpmn:startEvent id="S"/><bpmn:userTask id="T"><bpmn:extensionElements><ethio:userTask candidateGroups="REVIEWER"/></bpmn:extensionElements></bpmn:userTask></bpmn:process></bpmn:definitions>`;
  check("BPMN import path: valid XML without DI detected", hasBpmnDi(withoutDi) === false);
  check("BPMN import path: valid XML without DI well-formed", checkXmlWellFormed(withoutDi).ok === true);

  const invalidXml = `<!DOCTYPE foo[]><bpmn:definitions><bpmn:process id="P"/></bpmn:definitions>`;
  const invalidResult = checkXmlWellFormed(invalidXml);
  check("BPMN import path: invalid XML rejected", invalidResult.ok === false && invalidResult.issues.length > 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
