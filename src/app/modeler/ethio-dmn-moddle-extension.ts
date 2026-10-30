/**
 * dnm-moddle extension package describing the attributes and extension
 * elements the Malam Workflow Modeler understands on top of plain
 * DMN 2.0. Passing this into `new DmnModeler({ moddleExtensions: {
 * ethio: ETHIO_DMN_MODDLE_EXTENSION } })` lets dmn-js read and write `ethio:*`
 * elements without losing them on export/import round-trips.
 *
 * This extension provides custom properties for Malam-specific DMN
 * decision table configuration that integrates with the Camunda 8 workflow
 * engine's decision requirements definition (DRD) parser.
 */
export const ETHIO_DMN_MODDLE_EXTENSION = {
  name: "EthiopiaOneDMNModeler",
  uri: "https://ethiopiaone.io/schema/1.0/dmn",
  prefix: "ethio",
  xml: { tagAlias: "lowerCase" },
  types: [
    {
      name: "DecisionTableInputEntry",
      properties: [
        { name: "label", isAttr: true, type: "String" },
        { name: "variableName", isAttr: true, type: "String" },
        { name: "type", isAttr: true, type: "String" },
        { name: "defaultValue", isAttr: true, type: "String" },
      ],
    },
    {
      name: "DecisionTableOutputEntry",
      properties: [
        { name: "variableName", isAttr: true, type: "String" },
        { name: "variableType", isAttr: true, type: "String" },
      ],
    },
    {
      name: "DecisionRule",
      properties: [
        { name: "id", isAttr: true, type: "String" },
        { name: "name", isAttr: true, type: "String" },
        { name: "priority", isAttr: true, type: "String" },
        { name: "trimInputLabels", isAttr: true, type: "boolean" },
      ],
    },
    {
      name: "EthiopiaDecision",
      superClass: ["dmn:Decision"],
      properties: [
        { name: "description", isAttr: true, type: "String" },
        { name: "resultVariable", isAttr: true, type: "String" },
        { name: "evaluator", isAttr: true, type: "String" },
        { name: "timeoutSeconds", isAttr: true, type: "String" },
        { name: "decisionRef", isAttr: true, type: "String" },
      ],
    },
{
  name: "DecisionBinding",
  superClass: ["Element"],
  properties: [
    { name: "formKey", isAttr: true, type: "String" },
  ],
},

    {
      name: "EthiopiaHitPolicy",
      properties: [
        { name: "policy", isAttr: true, type: "String" },
        { name: "errorPolicy", isAttr: true, type: "String" },
      ],
    },
  ],
};

/**
 * Helper function to create the extension object for use with DmnModeler.
 * Similar to how ETHIO_MODDLE_EXTENSION is used with BpmnModeler.
 */
export function createEthioDnnModdleExtension(): any {
  return ETHIO_DMN_MODDLE_EXTENSION;
}