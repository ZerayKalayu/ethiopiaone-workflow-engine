import { Injectable, signal } from "@angular/core";
import { ProcessInstanceState, TokenLogEntry } from "../models/workflow.model";

interface FlowNode {
  id: string;
  name?: string;
  $type: string;
  outgoing?: Array<{ id: string; targetRef?: { id: string } }>;
}

/**
 * Walks the sequence-flow graph of a BPMN diagram to visualise a "running
 * instance", the same idea as Camunda Cockpit's token/instance view. This is
 * intentionally NOT a full process engine: gateways are not evaluated
 * against real conditions/data, timers don't fire, and there is no
 * persistence beyond the current browser tab. It exists so a process author
 * can sanity-check the flow of a diagram they just modeled.
 *
 * Provided at the modeler page level so every open diagram gets a fresh,
 * isolated simulation state.
 */
@Injectable()
export class BpmnSimulationService {
  private readonly _state = signal<ProcessInstanceState | null>(null);
  readonly state = this._state.asReadonly();

  private elementRegistry: any = null;
  private definitionId = "";

  attach(elementRegistry: any): void {
    this.elementRegistry = elementRegistry;
  }

  start(definitionId: string): void {
    this.definitionId = definitionId;
    if (!this.elementRegistry) return;

    const startEvents = this.elementRegistry
      .filter((el: any) => el.businessObject?.$type === "bpmn:StartEvent")
      .map((el: any) => el.id);

    if (startEvents.length === 0) {
      this._state.set({
        instanceId: `inst_${Date.now()}`,
        definitionId,
        status: "terminated",
        activeElementIds: [],
        log: [
          {
            elementId: "",
            elementName: "",
            elementType: "",
            timestamp: new Date().toISOString(),
            message: "No start event found — cannot start a process instance.",
          },
        ],
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString(),
      });
      return;
    }

    const log: TokenLogEntry[] = startEvents.map((id: string) => this.logEntryFor(id, "Instance started at"));

    this._state.set({
      instanceId: `inst_${Date.now()}`,
      definitionId,
      status: "running",
      activeElementIds: startEvents,
      log,
      startedAt: new Date().toISOString(),
    });
  }

  /** Advances every active token one step along its outgoing sequence flow(s). */
  step(): void {
    const current = this._state();
    if (!current || current.status !== "running" || !this.elementRegistry) return;

    const nextActive = new Set<string>();
    const newLog: TokenLogEntry[] = [];
    let reachedEnd = false;

    for (const elementId of current.activeElementIds) {
      const el = this.elementRegistry.get(elementId);
      const bo: FlowNode | undefined = el?.businessObject;
      if (!bo) continue;

      if (bo.$type === "bpmn:EndEvent") {
        reachedEnd = true;
        continue;
      }

      const outgoing = bo.outgoing ?? [];
      if (outgoing.length === 0) {
        newLog.push(this.logEntryFor(elementId, "Token stalled at — no outgoing flow from"));
        continue;
      }

      for (const flow of outgoing) {
        const targetId = flow.targetRef?.id;
        if (!targetId) continue;
        nextActive.add(targetId);
        newLog.push(this.logEntryFor(targetId, "Token moved to"));
      }
    }

    const allEnded = nextActive.size === 0;

    this._state.set({
      ...current,
      status: allEnded ? "completed" : "running",
      activeElementIds: Array.from(nextActive),
      log: [...current.log, ...newLog],
      endedAt: allEnded ? new Date().toISOString() : undefined,
    });

    if (reachedEnd && nextActive.size === 0) {
      // no-op, status already set to completed above
    }
  }

  reset(): void {
    this._state.set(null);
  }

  private logEntryFor(elementId: string, verb: string): TokenLogEntry {
    const el = this.elementRegistry?.get(elementId);
    const bo = el?.businessObject;
    return {
      elementId,
      elementName: bo?.name ?? elementId,
      elementType: (bo?.$type ?? "").replace("bpmn:", ""),
      timestamp: new Date().toISOString(),
      message: `${verb} "${bo?.name ?? elementId}"`,
    };
  }
}
