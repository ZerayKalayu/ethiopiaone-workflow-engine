import { Injectable, signal } from "@angular/core";
import {
  ProcessInstanceState,
  SimToken,
  SimVariableValue,
  TokenLogEntry,
} from "../models/workflow.model";
import { candidateGroupsOf, headersOf, taskTopicOf } from "../modeler/ethio-extensions";
import { evaluateCondition } from "../modeler/feel-lite";

interface FlowBo {
  id: string;
  targetRef?: { id: string } | null;
}

interface NodeBo {
  id: string;
  name?: string;
  $type: string;
  outgoing?: FlowBo[];
  incoming?: FlowBo[];
  default?: FlowBo | null;
}

interface NodeLookup {
  id: string;
  bo: NodeBo;
}

/**
 * Engine-faithful in-browser simulation. Mirrors the custom engine's v1
 * semantics so a process author can preview exactly how the real engine will
 * walk the diagram:
 *
 * - user tasks suspend; Step() completes every waiting user task
 * - service tasks log their dispatch topic + headers and auto-advance
 * - exclusive gateways evaluate FEEL-lite conditions, then default flow,
 *   otherwise the token stalls (the engine would raise an incident)
 * - parallel gateways fork on <=1 incoming and join on ALL incoming branches
 *   (correlated by the branch's sequence-flow id)
 * - an end event consumes its token; when no active tokens remain, the
 *   instance is completed
 */
@Injectable()
export class BpmnSimulationService {
  private readonly _state = signal<ProcessInstanceState | null>(null);
  readonly state = this._state.asReadonly();

  private registry: any = null;
  private definitionId = "";

  attach(registry: any): void {
    this.registry = registry;
  }

  start(definitionId: string, variables: Record<string, SimVariableValue> = {}): void {
    this.definitionId = definitionId;
    if (!this.registry) return;

    const starts = this.registry
      .getAll()
      .filter((el: any) => el.businessObject?.$type === "bpmn:StartEvent")
      .map((el: any) => el.businessObject as NodeBo);

    if (starts.length === 0) {
      this._state.set({
        instanceId: `inst_${Date.now()}`,
        definitionId,
        status: "terminated",
        activeTokens: [],
        activeElementIds: [],
        variables,
        log: [
          {
            elementId: "",
            elementName: "",
            elementType: "Process",
            timestamp: this.now(),
            message: "No start event found - the engine cannot start an instance.",
          },
        ],
        startedAt: this.now(),
        endedAt: this.now(),
      });
      return;
    }

    const tokens: SimToken[] = [{ elementId: starts[0].id }];
    this._state.set({
      instanceId: `inst_${Date.now()}`,
      definitionId,
      status: "running",
      activeTokens: tokens,
      activeElementIds: this.ids(tokens),
      variables,
      log: [],
      startedAt: this.now(),
    });
    this.drive();
  }

  /** Completes every waiting user task, then auto-advances the flow. */
  step(): void {
    const s = this._state();
    if (!s || s.status !== "running") return;

    const tokens = [...s.activeTokens];
    const next: SimToken[] = [];
    let completed = 0;

    for (const token of tokens) {
      const node = this.node(token.elementId);
      if (node?.bo.$type === "bpmn:UserTask") {
        const groups = candidateGroupsOf(node.bo) ?? "";
        this.pushLog({
          elementId: node.id,
          elementName: node.bo.name || node.id,
          elementType: "User task",
          message: `Completed${groups ? ` (candidate groups: ${groups})` : ""}`,
        });
        completed++;
        for (const flow of node.bo.outgoing ?? []) {
          if (flow.targetRef?.id) {
            next.push({ branchId: flow.id, elementId: flow.targetRef.id });
          }
        }
      } else {
        next.push(token);
      }
    }

    if (completed === 0) {
      this.pushLog({
        elementId: "",
        elementName: "",
        elementType: "Process",
        message: "No waiting user tasks - nothing to step.",
      });
      return;
    }

    this._state.set({
      ...s,
      activeTokens: next,
      activeElementIds: this.ids(next),
    });
    this.drive();
  }

  reset(): void {
    this._state.set(null);
  }

  // ------------------------------------------------------------ internals

  private drive(): void {
    let guard = 200;
    while (guard-- > 0) {
      const s = this._state();
      if (!s || s.status !== "running") return;

      // Group tokens by element so a parallel join resolves exactly once.
      const groups = new Map<string, SimToken[]>();
      for (const t of s.activeTokens) {
        const arr = groups.get(t.elementId) ?? [];
        arr.push(t);
        groups.set(t.elementId, arr);
      }

      const next: SimToken[] = [];
      let progressed = false;

      for (const [elementId, tokens] of groups) {
        const node = this.node(elementId);
        if (!node) {
          this.pushLog({
            elementId,
            elementName: "",
            elementType: "Unknown",
            message: "Token on unknown element - skipped.",
          });
          continue;
        }
        const bo = node.bo;
        const type = bo.$type;

        if (type === "bpmn:ParallelGateway" && (bo.incoming ?? []).length > 1) {
          // JOIN: wait until every incoming branch has a token here.
          const incoming = bo.incoming ?? [];
          const branches = new Set(tokens.map((t) => String(t.branchId)));
          const allIn = incoming.every((f) => branches.has(f.id));
          if (!allIn) {
            next.push(...tokens);
            continue;
          }
          this.pushLog({
            elementId,
            elementName: bo.name || elementId,
            elementType: "Parallel gateway",
            message: `Join: all ${incoming.length} branches arrived - continuing.`,
          });
          this.fire({ elementId, branchId: tokens[0].branchId }, bo, next);
          progressed = true;
          continue;
        }

        for (const token of tokens) {
          switch (type) {
            case "bpmn:StartEvent": {
              this.pushLog({
                elementId,
                elementName: bo.name || elementId,
                elementType: "Start",
                message: "Instance started.",
              });
              this.fire(token, bo, next);
              progressed = true;
              break;
            }
            case "bpmn:ServiceTask": {
              const topic = taskTopicOf(bo) ?? "";
              const headers = headersOf(bo)
                .map((h) => `${h.key ?? "?"}=${h.value ?? ""}`)
                .join(", ");
              this.pushLog({
                elementId,
                elementName: bo.name || elementId,
                elementType: "Service task",
                message: `Dispatch topic: ${topic || "none"}${headers ? ` - headers: ${headers}` : ""}`,
              });
              this.fire(token, bo, next);
              progressed = true;
              break;
            }
            case "bpmn:ExclusiveGateway": {
              progressed = this.handleExclusive(token, bo, next) || progressed;
              break;
            }
            case "bpmn:ParallelGateway": {
              // FORK (joins were resolved at the group level above).
              this.fire(token, bo, next);
              progressed = true;
              break;
            }
            case "bpmn:UserTask": {
              // SUSPEND: waits for Step().
              next.push(token);
              break;
            }
            case "bpmn:EndEvent": {
              this.pushLog({
                elementId,
                elementName: bo.name || elementId,
                elementType: "End",
                message: "Token completed.",
              });
              progressed = true;
              break;
            }
            default: {
              // Not executable by the engine - keep the token parked.
              next.push(token);
              break;
            }
          }
        }
      }

      if (next.length === 0) {
        const st = this._state();
        if (st) {
          this._state.set({
            ...st,
            status: "completed",
            activeTokens: [],
            activeElementIds: [],
            endedAt: this.now(),
          });
          this.pushLog({
            elementId: "",
            elementName: "",
            elementType: "Process",
            message: "Instance completed.",
          });
        }
        return;
      }

      const st = this._state();
      if (!st) return;
      this._state.set({
        ...st,
        activeTokens: next,
        activeElementIds: this.ids(next),
      });

      if (!progressed) {
        // Remaining tokens are suspended (user tasks or join stalls).
        return;
      }
    }
  }

  private handleExclusive(
    token: SimToken,
    bo: NodeBo,
    next: SimToken[],
  ): boolean {
    const s = this._state();
    if (!s) return false;

    const outgoing = bo.outgoing ?? [];
    const defaultFlow = bo.default;
    const eligible = outgoing.filter((f) => f !== defaultFlow);

    for (const flow of eligible) {
      const body = (flow as any)?.conditionExpression?.body;
      if (body == null || String(body).trim() === "") {
        // Condition-less branch is a candidate catch-all.
        this.takeFlow(flow, next);
        return true;
      }
      if (
        evaluateCondition(
          String(body),
          s.variables as Record<string, SimVariableValue>,
        )
      ) {
        this.takeFlow(flow, next);
        return true;
      }
    }

    if (defaultFlow) {
      this.takeFlow(defaultFlow, next);
      return true;
    }

    this.pushLog({
      elementId: bo.id,
      elementName: bo.name || bo.id,
      elementType: "Exclusive gateway",
      message: "No matching branch and no default flow - the engine raises an incident; token stalled.",
    });
    next.push(token);
    return false;
  }

  private fire(token: SimToken, bo: NodeBo, next: SimToken[]): void {
    for (const flow of bo.outgoing ?? []) {
      if (flow.targetRef?.id) {
        next.push({ branchId: flow.id, elementId: flow.targetRef.id });
      }
    }
  }

  private takeFlow(flow: FlowBo, next: SimToken[]): void {
    if (flow.targetRef?.id) {
      next.push({ branchId: flow.id, elementId: flow.targetRef.id });
    }
  }

  private node(id: string): NodeLookup | null {
    const el = this.registry?.get(id);
    const bo = el?.businessObject;
    if (!bo?.$type) return null;
    return { id, bo: bo as NodeBo };
  }

  private ids(tokens: SimToken[]): string[] {
    return [...new Set(tokens.map((t) => t.elementId))];
  }

  private pushLog(entry: Omit<TokenLogEntry, "timestamp">): void {
    const s = this._state();
    if (!s) return;
    this._state.set({
      ...s,
      log: [...s.log, { ...entry, timestamp: this.now() }],
    });
  }

  private now(): string {
    return new Date().toISOString();
  }
}