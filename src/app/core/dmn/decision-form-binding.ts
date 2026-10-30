/**
 * Pure helpers for binding a DMN decision to the form(s) that supply its input
 * variables. No Angular, no bpmn-js, no dmn-js: everything operates on small
 * plain-data shapes so it can be unit tested under Node.
 */

export interface BpmnGraphNode {
  id: string;
  name?: string;
  type: string; // e.g. "UserTask", "StartEvent", "ExclusiveGateway", "SubProcess", "BusinessRuleTask"
  formKey?: string;
  /** Child nodes when this node is a (collapsed/expanded) subprocess. */
  children?: BpmnGraphNode[];
  /** Child flows when this node is a subprocess. */
  childFlows?: BpmnGraphFlow[];
}

export interface BpmnGraphFlow {
  id: string;
  source: string;
  target: string;
}

export interface BpmnGraph {
  nodes: BpmnGraphNode[];
  flows: BpmnGraphFlow[];
}

export interface ResolvedForm {
  formKey: string;
  supplier: string; // task/event name that carries the formKey
}

const FORM_CARRIERS = new Set(["UserTask", "StartEvent"]);
const GATEWAY_TYPES = new Set([
  "ExclusiveGateway", "ParallelGateway", "InclusiveGateway", "ComplexGateway", "Gateway", "EventBasedGateway",
]);

function indexNodes(graph: BpmnGraph): Map<string, BpmnGraphNode> {
  const map = new Map<string, BpmnGraphNode>();
  const visit = (nodes: BpmnGraphNode[]) => {
    for (const n of nodes) {
      map.set(n.id, n);
      if (n.children) visit(n.children);
    }
  };
  visit(graph.nodes);
  return map;
}

function allFlows(graph: BpmnGraph): BpmnGraphFlow[] {
  const out = [...graph.flows];
  const visit = (nodes: BpmnGraphNode[]) => {
    for (const n of nodes) {
      if (n.childFlows) out.push(...n.childFlows);
      if (n.children) visit(n.children);
    }
  };
  visit(graph.nodes);
  return out;
}

/**
 * Walk the graph backwards from `startNodeId`, collecting formKeys carried by
 * user tasks / start events. Handles gateways (fan-in), multiple incoming
 * flows, loops (visited set) and subprocesses.
 */
export function resolveFormsFromGraph(
  graph: BpmnGraph,
  startNodeId: string
): ResolvedForm[] {
  const nodeMap = indexNodes(graph);
  const flows = allFlows(graph);
  const incomingByTarget = new Map<string, BpmnGraphFlow[]>();
  for (const f of flows) {
    const arr = incomingByTarget.get(f.target) ?? [];
    arr.push(f);
    incomingByTarget.set(f.target, arr);
  }

  const results: ResolvedForm[] = [];
  const seenFormKeys = new Set<string>();
  const visited = new Set<string>();

  const record = (node: BpmnGraphNode) => {
    if (!node.formKey) return;
    if (FORM_CARRIERS.has(node.type) || node.formKey) {
      if (!seenFormKeys.has(node.formKey)) {
        seenFormKeys.add(node.formKey);
        results.push({ formKey: node.formKey, supplier: node.name ?? node.id });
      }
    }
  };

  const visitNode = (nodeId: string) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = nodeMap.get(nodeId);
    if (!node) return;

    // If this node is a subprocess, collect forms from its contained graph too.
    if (node.type.toLowerCase().includes("subprocess") && node.children) {
      for (const child of node.children) {
        if (FORM_CARRIERS.has(child.type) && child.formKey) record(child);
      }
      // also traverse inside
      for (const child of node.children) {
        if (child.id !== nodeId) visitNode(child.id);
      }
    }

    if (FORM_CARRIERS.has(node.type) && node.formKey) record(node);

    const incoming = incomingByTarget.get(nodeId) ?? [];
    for (const flow of incoming) {
      const src = nodeMap.get(flow.source);
      if (!src) continue;
      if (GATEWAY_TYPES.has(src.type)) {
        // fan-in: traverse the gateway and all of its incoming flows
        visitNode(src.id);
      } else {
        visitNode(src.id);
      }
    }
  };

  visitNode(startNodeId);
  return results;
}

// ---------- decision binding read/write ----------

export interface DecisionBinding {
  formKey?: string;
  source: "graph" | "manual";
}

export function readDecisionBinding(decisionEl: unknown): string | undefined {
  const el = decisionEl as any;
  if (!el) return undefined;
  // attribute form
  if (typeof el.formKey === "string" && el.formKey.trim() !== "") return el.formKey.trim();
  // extensionElements form
  const ext = el.extensionElements ?? el.get?.("extensionElements");
  const values = ext?.values ?? ext?.get?.("values") ?? [];
  for (const v of values) {
    if (v && (v.$type === "ethio:DecisionBinding" || v.localName === "DecisionBinding" || v.name === "DecisionBinding")) {
      const fk = v.formKey ?? v.get?.("formKey");
      if (typeof fk === "string" && fk.trim() !== "") return fk.trim();
    }
  }
  return undefined;
}

export function writeDecisionBinding(decisionEl: unknown, formKey: string | undefined): void {
  const el = decisionEl as any;
  if (!el) return;
  if (formKey === undefined || formKey === null || String(formKey).trim() === "") {
    // remove
    const ext = el.extensionElements ?? el.get?.("extensionElements");
    if (ext) {
      const values = ext.values ?? ext.get?.("values");
      if (Array.isArray(values)) {
        const filtered = values.filter((v: any) => !(v && (v.$type === "ethio:DecisionBinding" || v.localName === "DecisionBinding" || v.name === "DecisionBinding")));
        if (ext.values) ext.values = filtered;
        else if (ext.set) ext.set("values", filtered);
      }
    }
    if ("formKey" in el) delete el.formKey;
    return;
  }
  const fk = String(formKey).trim();
  const ext = el.extensionElements ?? el.get?.("extensionElements");
  if (ext) {
    const values = ext.values ?? ext.get?.("values") ?? [];
    // remove existing
    const filtered = values.filter((v: any) => !(v && (v.$type === "ethio:DecisionBinding" || v.localName === "DecisionBinding" || v.name === "DecisionBinding")));
    const binding = { $type: "ethio:DecisionBinding", formKey: fk, localName: "DecisionBinding" };
    filtered.push(binding);
    if (ext.values) ext.values = filtered;
    else if (ext.set) ext.set("values", filtered);
    else ext.values = filtered;
  } else {
    // store as attribute fallback
    el.formKey = fk;
  }
}

export function decisionBindingSource(manualFormKey: string | undefined, graphFormKeys: string[]): "manual" | "graph" {
  if (manualFormKey && manualFormKey.trim() !== "") return "manual";
  return "graph";
}
