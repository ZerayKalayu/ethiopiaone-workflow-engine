/**
 * A single deployed (or in-progress) BPMN process definition, the equivalent
 * of a "process definition" in a Camunda-style repository.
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
  /** true once the user has clicked "Deploy" at least once */
  deployed: boolean;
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

/**
 * A lightweight, in-browser simulation of a running process instance.
 * This does not implement full BPMN execution semantics (no real gateway
 * evaluation engine, no timers) — it walks the sequence-flow graph so users
 * can visually validate a process the same way Camunda's Cockpit token
 * simulation does.
 */
export interface ProcessInstanceState {
  instanceId: string;
  definitionId: string;
  status: InstanceStatus;
  /** ids of flow nodes the token(s) currently occupy */
  activeElementIds: string[];
  log: TokenLogEntry[];
  startedAt: string;
  endedAt?: string;
}

export const ETHIO_NAMESPACE_URI = "https://ethiopiaone.io/schema/1.0/bpmn";
export const ETHIO_NAMESPACE_PREFIX = "ethio";
