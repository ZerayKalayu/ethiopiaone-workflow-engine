/**
 * A single BPMN process definition being edited in the modeler. It mirrors a
 * `.bpmn` file on the user's disk (the source of truth); `deployed`/`serverId`
 * only track whether a version of it has been pushed to the engine.
 */
export interface WorkflowDefinition {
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
  /** engine version recorded at the last deployment (0 if never deployed) */
  lastDeployedVersion?: number;
  /** id of the deployed definition row in the backend (decision_requirements_definition) */
  serverId?: number;
}

export type InstanceStatus = "running" | "completed" | "terminated";

/** A single node the simulated token has visited or is currently sitting on */
export interface TokenLogEntry {
  elementId: string;
  elementName: string;
  elementType: string;
  timestamp: string;
  message: string;
}

/** Editor variable context used by the in-browser evaluator. */
export type SimVariableValue = boolean | number | string;

export interface SimVariableDef {
  name: string;
  type: "boolean" | "number" | "string";
  value: string;
}

export interface SimToken {
  /** flow id that delivered this token (isolates parallel branches) */
  branchId?: string;
  elementId: string;
}

/**
 * An in-browser, engine-faithful simulation of a running process instance.
 * Mirrors the custom engine's semantics: exclusive gateways evaluate FEEL-lite
 * conditions with a default-flow fallback, parallel gateways fork/join via
 * branch correlation, user tasks suspend, service tasks log their topic.
 */
export interface ProcessInstanceState {
  instanceId: string;
  definitionId: string;
  status: InstanceStatus;
  activeTokens: SimToken[];
  /** ids of flow nodes the token(s) currently occupy (derived) */
  activeElementIds: string[];
  variables: Record<string, SimVariableValue>;
  log: TokenLogEntry[];
  startedAt: string;
  endedAt?: string;
}

export type ValidationSeverity = "error" | "warning" | "info";

export interface ValidationIssue {
  severity: ValidationSeverity;
  elementId?: string;
  elementName?: string;
  message: string;
}

export const ETHIO_NAMESPACE_URI = "https://ethiopiaone.io/schema/1.0/bpmn";
export const ETHIO_NAMESPACE_PREFIX = "ethio";
