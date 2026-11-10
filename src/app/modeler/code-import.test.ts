/**
 * Unit tests for the pure code-panel import/validation helpers (`code-import`).
 *
 * Compiled and run in plain Node (same shape as `npm run test:dmn` / `test:codec`),
 * so only the DOM-free helpers are exercised here. XML well-formedness/formatting
 * via `DOMParser`/`XMLSerializer` is browser-only and degrades gracefully in Node.
 */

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
} from "./code-import";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass += 1;
    console.log("PASS:", name);
  } else {
    fail += 1;
    console.log("FAIL:", name, detail ?? "");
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
}

// ------------------------------------------------------------------ DTD / external entities

{
  check("hasDtdOrExternalEntities detects DOCTYPE", hasDtdOrExternalEntities("<!DOCTYPE foo [<!ELEMENT bar ANY>]>") === true);
  check("hasDtdOrExternalEntities detects ENTITY", hasDtdOrExternalEntities("<!ENTITY x SYSTEM 'http://evil/'>") === true);
  check("hasDtdOrExternalEntities detects SYSTEM", hasDtdOrExternalEntities("<!DOCTYPE foo SYSTEM 'http://evil/'>") === true);
  check("hasDtdOrExternalEntities detects PUBLIC", hasDtdOrExternalEntities("<!DOCTYPE foo PUBLIC 'x' 'http://evil/'>") === true);
  check("hasDtdOrExternalEntities clean XML", hasDtdOrExternalEntities("<root><child/></root>") === false);
  check("hasDtdOrExternalEntities plain text", hasDtdOrExternalEntities("hello world") === false);
}

// ------------------------------------------------------------------ JSON

{
  const ok = checkJson('{"a": 1}');
  check("checkJson parses valid JSON", ok.ok === true && ok.issues.length === 0);
  const bad = checkJson('{"a": 1}');
  check("checkJson valid returns value", (ok.value as { a: number }).a === 1);

  const invalid = checkJson('{"a": }');
  check("checkJson rejects invalid JSON", invalid.ok === false && invalid.issues.length === 1);
  check("checkJson invalid has line/col", invalid.issues[0].line >= 1 && invalid.issues[0].column >= 1);
}

// ------------------------------------------------------------------ Form schema

{
  const validDoc = { components: [{ id: "f1", key: "f1", type: "textfield" }], executionPlatform: "camunda" };
  const r1 = checkFormSchema(validDoc);
  check("checkFormSchema accepts object with components", r1.ok === true && r1.issues.length === 0);
  check("checkFormSchema preserves as value", r1.value === validDoc);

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
  check("hasBpmnDi plane", hasBpmnDi("<bpmndi:BPMNPlane></bpmndi:BPMNPlane>") === true);
  check("hasBpmnDi false", hasBpmnDi("<bpmn:process id=\"P\"/>") === false);

  check("hasDmnDi true", hasDmnDi("<dmndi:DMNDI></dmndi:DMNDI>") === true);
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

  check("extractDmnDefinitionsId", extractDmnDefinitionsId('<definitions id="Def_1" name="n"/>') === "Def_1");
  check("extractDmnDefinitionsId none", extractDmnDefinitionsId("<root/>") === null);
}

// ------------------------------------------------------------------ formatting

{
  const jf = formatJson('{"b":1,"a":2}');
  check("formatJson pretty-prints", jf.ok === true && jf.value === '{\n  "b": 1,\n  "a": 2\n}\n');

  const jbad = formatJson('{not json}');
  check("formatJson reports invalid JSON", jbad.ok === false && jbad.issues.length === 1);
}

{
  const xf = formatXml("<root><child/></root>");
  // Node has no DOMParser/XMLSerializer, so formatting is unavailable here.
  check("formatXml degrades without DOMParser", xf.ok === false || xf.value === "<root><child/></root>");
}

// ------------------------------------------------------------------ XML well-formedness (guarded)

{
  const xw = checkXmlWellFormed("<root><child/></root>");
  // Node lacks DOMParser: the check degrades to "cannot validate here" (ok, no throw).
  check("checkXmlWellFormed does not throw without DOMParser", xw.ok === true && xw.issues.length === 0);
  check("checkXmlWellFormed detects DTD", checkXmlWellFormed("<!DOCTYPE x[]>").ok === false);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
