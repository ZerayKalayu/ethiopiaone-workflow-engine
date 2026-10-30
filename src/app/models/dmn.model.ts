/**
 * A single DMN decision table definition being edited in the modeler. It mirrors
 * a `.dmn` file on the user's disk (the source of truth); `deployed`/`serverId`
 * only track whether a version of it has been deployed to the engine.
 */
export interface DmnDefinition {
  id: string;
  /** decision table id taken from decisionTable/@id, used when evaluating */
  decisionTableId: string;
  name: string;
  description?: string;
  /** Raw DMN 2.0 XML */
  xml: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** true once the diagram has been deployed at least once */
  deployed: boolean;
  /** Whether the engine will resolve decisions against this graph right now. */
  active?: boolean;
  status?: string;
  /**
   * The `custom_wf_dmn.dmn_key` this graph deployed under, taken from the
   * document's `<definitions id>`. A decision reference resolves by the
   * decision's own id, but this is the graph a `<ethio:calledDecision
   * decisionRef="...">` names.
   */
  dmnKey?: string;
  /** Decision ids this graph declares, as parsed by the server at deploy time. */
  decisionIds?: string[];
  /** engine version recorded at the last deployment (0 if never deployed) */
  lastDeployedVersion?: number;
  /** id of the deployed definition row in the backend (custom_wf_dmn) */
  serverId?: number;
}