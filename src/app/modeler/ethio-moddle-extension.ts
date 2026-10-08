/**
 * bpmn-moddle extension package describing the attributes and extension
 * elements the EthiopiaOne Workflow Modeler understands on top of plain
 * BPMN 2.0. Passing this into `new BpmnModeler({ moddleExtensions: {
 * ethio: ETHIO_MODDLE_EXTENSION } })` lets bpmn-js read and write `ethio:*`
 * elements without losing them on export/import round-trips.
 *
 * The custom engine is namespace-agnostic (it matches elements by local
 * name), so the `<ethio:userTask candidateGroups="..."/>` and
 * `<ethio:taskDefinition type="...">` extension children produced here are
 * exactly the shape the engine's parser consumes.
 */
export const ETHIO_MODDLE_EXTENSION = {
  name: "EthiopiaOneWorkflowModeler",
  uri: "https://ethiopiaone.io/schema/1.0/bpmn",
  prefix: "ethio",
  xml: { tagAlias: "lowerCase" },
  types: [
    {
      name: "Assignable",
      isAbstract: true,
      extends: ["bpmn:Task", "bpmn:UserTask", "bpmn:ServiceTask", "bpmn:CallActivity"],
      properties: [
        { name: "assignee", isAttr: true, type: "String" },
        { name: "candidateGroups", isAttr: true, type: "String" },
        { name: "formKey", isAttr: true, type: "String" },
        { name: "formId", isAttr: true, type: "String" },
        { name: "dueDate", isAttr: true, type: "String" },
        { name: "priority", isAttr: true, type: "String" },
      ],
    },
    {
      name: "Runnable",
      isAbstract: true,
      extends: ["bpmn:Process"],
      properties: [
        { name: "versionTag", isAttr: true, type: "String" },
        { name: "owner", isAttr: true, type: "String" },
        { name: "formId", isAttr: true, type: "String" },
      ],
    },
    {
      name: "UserTask",
      superClass: ["Element"],
      properties: [
        { name: "candidateGroups", isAttr: true, type: "String" },
        { name: "assignee", isAttr: true, type: "String" },
        { name: "formKey", isAttr: true, type: "String" },
        { name: "formId", isAttr: true, type: "String" },
        { name: "dueDate", isAttr: true, type: "String" },
        { name: "priority", isAttr: true, type: "String" },
      ],
    },
    {
      /*
       * <ethio:formDefinition formId="..." formKey="..."/> inside
       * <bpmn:extensionElements> - the shape the engine's BpmnModelParser reads
       * a user task's form binding from (it matches the element by local name
       * "formDefinition" and takes its @formId, then persists it to
       * process_definition_metadata.form_id).
       *
       * The `formId`/`formKey` attributes on UserTask/Assignable/Runnable below
       * are NOT read by the engine: it only ever looks for the child element,
       * never for an attribute on the bpmn element. Same trap as the DMN call -
       * the attribute serialises as ethio:formId="..." on <bpmn:userTask>,
       * round-trips through the modeler perfectly, and is invisible at runtime.
       * Kept declared so an existing document still loads (an undeclared
       * attribute would be dropped on save); formIdOf() migrates it.
       */
      name: "FormDefinition",
      superClass: ["Element"],
      properties: [
        { name: "formId", isAttr: true, type: "String" },
        { name: "formKey", isAttr: true, type: "String" },
      ],
    },
    {
      name: "TaskDefinition",
      superClass: ["Element"],
      properties: [
        { name: "type", isAttr: true, type: "String" },
        { name: "taskHeaders", type: "TaskHeaders" },
      ],
    },
    {
      name: "TaskHeaders",
      superClass: ["Element"],
      properties: [{ name: "values", type: "Header", isMany: true }],
    },
    {
      name: "Header",
      superClass: ["Element"],
      properties: [
        { name: "key", isAttr: true, type: "String" },
        { name: "value", isAttr: true, type: "String" },
      ],
    },
    {
      /*
       * <ethio:calledDecision decisionId="..." resultVariable="..."/> inside
       * <bpmn:extensionElements> - the element the custom engine's BpmnXmlParser
       * actually reads a DMN call from (it lifts decisionId/resultVariable into
       * the node's custom headers and defaults the dispatch topic to
       * "decision-eval"). It has to be a declared type: an undeclared
       * ethio-element loads as an unknown-namespace node whose *attributes* are
       * not mapped onto properties, so the properties panel could never read
       * them back and the values would be lost on the next round trip.
       *
       * Deliberately the ONLY place a DMN call is recorded. Declaring these as
       * attributes on bpmn:BusinessRuleTask instead (a `Decision` mixin
       * extending bpmn:BusinessRuleTask) *appears* to work - the panel reads and
       * writes them - but they are serialised namespaced as
       * `ethio:decisionId="..."`, which no engine code path reads. Two
       * writable sources of truth, one of them ignored at runtime, is how a
       * decision ends up "configured" in the diagram and absent at execution.
       *
       * `decisionRef` names the deployed graph (custom_wf_dmn.dmn_key) rather
       * than the decision inside it; the engine resolves by decisionId, so
       * decisionRef is authoring metadata today and is what a future
       * package-scoped resolve would key on.
       */
      name: "CalledDecision",
      superClass: ["Element"],
      properties: [
        { name: "decisionId", isAttr: true, type: "String" },
        { name: "decisionRef", isAttr: true, type: "String" },
        { name: "resultVariable", isAttr: true, type: "String" },
      ],
    },
  ],
};