/**
 * bpmn-moddle extension package describing the custom attributes the
 * EthiopiaOne Workflow Engine understands on top of plain BPMN 2.0 — the
 * same mechanism Camunda uses for its `camunda:` namespace (assignee,
 * candidateGroups, formKey, ...). Passing this into `new BpmnModeler({
 * moddleExtensions: { ethio: ETHIO_MODDLE_EXTENSION } })` lets bpmn-js read
 * and write `ethio:*` attributes on the underlying XML without losing them
 * on export/import round-trips.
 */
export const ETHIO_MODDLE_EXTENSION = {
  name: "EthiopiaOneWorkflowEngine",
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
      ],
    },
  ],
};
