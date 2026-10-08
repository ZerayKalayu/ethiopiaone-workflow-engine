/**
 * A single BPMN process definition being edited in the modeler. It mirrors a
 * `.bpmn` file on the user's disk (the source of truth); `deployed`/`serverId`
 * only track whether a version of it has been pushed to the engine.
 */
export interface BpmnDefinition {
  id: string;
  /** process id taken from bpmn:process/@id, used when starting instances */
  processId: string;
  name: string;
  description?: string;
  /** Raw BPMN 2.0 XML */
  xml: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** true once the diagram has been deployed at least once */
  deployed: boolean;
  /** engine version recorded at the last deployment (0 if never deployed) */
  lastDeployedVersion?: number;
  /** id of the deployed definition row in the backend (custom_wf_definition) */
  serverId?: number;
}