import { Injectable, computed, signal } from "@angular/core";
import {
  ValidationIssue,
  ValidationSeverity,
} from "../../models/workflow.model";
import {
  candidateGroupsOf,
  decisionIdOf,
  hasLegacyFormIdAttribute,
  resultVariableOf,
  taskTopicOf,
  headersOf,
} from "../ethio-extensions";

/**
 * Live diagram validation against the custom engine's v1 contract. Recomputes
 * on every diagram change and gates the Deploy action on task errors.
 * Mirrors the element set the engine's BpmnXmlParser understands: start/end
 * events, user tasks (candidateGroups), service tasks (topic), exclusive and
 * parallel gateways.
 */
@Injectable()
export class BpmnValidationService {
  private readonly _issues = signal<ValidationIssue[]>([]);
  readonly issues = this._issues.asReadonly();

  readonly errorCount = computed(
    () => this._issues().filter((i) => i.severity === "error").length,
  );
  readonly warningCount = computed(
    () => this._issues().filter((i) => i.severity === "warning").length,
  );
  readonly totalCount = computed(() => this._issues().length);

  /** Deployment must be blocked while any error-level issue exists. */
  readonly deployBlocked = computed(() =>
    this._issues().some((i) => i.severity === "error"),
  );

  private registry: any = null;

  attach(registry: any): void {
    this.registry = registry;
    this.revalidate();
  }

  revalidate(): void {
    const issues: ValidationIssue[] = [];
    if (!this.registry) {
      this._issues.set([]);
      return;
    }

    // bpmn-js registers a synthetic `<id>_label` element for every labeled node,
    // and that element carries the SAME businessObject as the shape it labels.
    // Counting them would double every issue and make a single start event read
    // as "multiple start events", so label elements are excluded here.
    const elements = this.registry.getAll().filter((el: any) => !el.labelTarget);

    const starts = elements.filter(
      (el: any) => el.businessObject?.$type === "bpmn:StartEvent",
    );
    const ends = elements.filter(
      (el: any) => el.businessObject?.$type === "bpmn:EndEvent",
    );

    if (starts.length === 0) {
      issues.push({
        severity: "error",
        message: "The process has no start event — the engine cannot start an instance.",
      });
    } else if (starts.length > 1) {
      issues.push({
        severity: "warning",
        message: "Multiple start events — the engine only uses the first one.",
      });
    }
    if (ends.length === 0) {
      issues.push({
        severity: "warning",
        message: "The process has no end event — instances can never complete.",
      });
    }

    for (const el of elements) {
      const bo: any = el.businessObject;
      if (!bo || !bo.$type) continue;
      this.checkNode(el, bo, issues);
    }

    this._issues.set(issues);
  }

  private checkNode(el: any, bo: any, issues: ValidationIssue[]): void {
    const type: string = bo.$type;
    const id = el.id;
    const label = bo.name || id;
    const push = (severity: ValidationSeverity, message: string) =>
      issues.push({ severity, elementId: id, elementName: label, message });

    if (type === "bpmn:SequenceFlow") {
      return;
    }

    if (!this.SUPPORTED.has(type)) {
      push("error", `"${this.humanType(type)}" is not executable by the engine v1 — deploy is blocked.`);
      return;
    }

    const eventDefinitions: any[] = bo.eventDefinitions ?? [];
    if (eventDefinitions.length > 0) {
      const names = eventDefinitions.map((d) => this.humanType(d.$type)).join(", ");
      push("error", `Event definition not supported by the engine v1 (${names}).`);
    }

    switch (type) {
      case "bpmn:UserTask": {
        const groups = candidateGroupsOf(bo);
        if (!groups) {
          push("error", "User task needs at least one candidate group (e.g. RECEPTIONIST, REVIEWER).");
        }
        // A formId left on the ethio:userTask element is invisible to the engine
        // (it parses <ethio:formDefinition formId> only), so the task would be
        // served a JSON variable box instead of the form. Same failure mode as
        // the stale dispatch topic on a business rule task: the diagram looks
        // configured and the runtime quietly ignores it.
        if (hasLegacyFormIdAttribute(bo)) {
          push(
            "error",
            "Form id is set as an attribute; the engine reads ethio:formDefinition/@formId. Use the properties panel to move it.",
          );
        }
        break;
      }
      case "bpmn:ServiceTask": {
        const topic = taskTopicOf(bo);
        if (!topic) {
          push("error", "Service task has no dispatch topic (ethio:taskDefinition/@type).");
        }
        for (const h of headersOf(bo)) {
          if (!h.key || h.key.trim() === "") {
            push("warning", "Service task header has an empty key.");
          }
        }
        break;
      }
      case "bpmn:BusinessRuleTask": {
        /*
         * The engine evaluates DMN: BpmnXmlParser maps a businessRuleTask to the
         * decision-eval topic and lifts <ethio:calledDecision decisionId=...>
         * into the node's headers. Without a decision id there is nothing to
         * evaluate, and the engine raises an incident on the live token - so it
         * is an error here rather than something to discover in production.
         */
        const decisionId = decisionIdOf(bo);
        if (!decisionId) {
          push(
            "error",
            "Business rule task has no decision id (ethio:calledDecision/@decisionId) — nothing to evaluate.",
          );
        }
        if (!resultVariableOf(bo)) {
          push(
            "warning",
            "Decision output has no result variable — the engine stores the output under the decision's own output name.",
          );
        }
        // A taskDefinition/@type left over from replacing a service task wins
        // over decision-eval at run time: the engine dispatches that topic and
        // the decision is never evaluated. Nothing in the diagram shows this,
        // because both children sit side by side in extensionElements.
        const topic = taskTopicOf(bo);
        if (topic) {
          push(
            "error",
            `Business rule task also has the dispatch topic "${topic}" — the engine would run that instead of the decision. Remove the topic from the element.`,
          );
        }
        break;
      }
      case "bpmn:Task": {
        push("error", "Generic task is not executable — use a user task or a service task.");
        break;
      }
      case "bpmn:ExclusiveGateway":
        this.checkExclusiveGateway(el, bo, issues);
        break;
      case "bpmn:ParallelGateway":
        this.checkParallelGateway(el, bo, issues);
        break;
    }
  }

  private checkExclusiveGateway(el: any, bo: any, issues: ValidationIssue[]): void {
    const id = el.id;
    const name = bo.name || id;
    const push = (severity: ValidationSeverity, message: string) =>
      issues.push({ severity, elementId: id, elementName: name, message });

    const outgoing: any[] = bo.outgoing ?? [];
    if (outgoing.length === 0) {
      push("error", "Exclusive gateway has no outgoing flow — the token will be stuck.");
      return;
    }
    if (outgoing.length === 1) {
      return;
    }

    const hasCondition = (flow: any) =>
      !!flow?.conditionExpression?.body &&
      String(flow.conditionExpression.body).trim() !== "";
    const hasDefault = !!bo.default;
    const conditionCount = outgoing.filter(hasCondition).length;
    const hasCatchAll = hasDefault || outgoing.some((f) => !hasCondition(f));

    if (conditionCount === 0 && !hasDefault) {
      push("error", "Exclusive gateway branches have no conditions and no default flow — the engine cannot route.");
    } else if (!hasCatchAll) {
      push(
        "warning",
        "No default (or condition-less) flow — if no condition matches, the engine raises an incident.",
      );
    }
  }

  private checkParallelGateway(el: any, bo: any, issues: ValidationIssue[]): void {
    const id = el.id;
    const name = bo.name || id;
    const push = (severity: ValidationSeverity, message: string) =>
      issues.push({ severity, elementId: id, elementName: name, message });

    const incoming: any[] = bo.incoming ?? [];
    const outgoing: any[] = bo.outgoing ?? [];

    if (incoming.length === 0) {
      push("error", "Parallel gateway has no incoming flow.");
    }
    if (outgoing.length === 0) {
      push("error", "Parallel gateway has no outgoing flow.");
    }
    if (incoming.length > 1 && outgoing.length !== 1) {
      push("warning", "Parallel join must have exactly one outgoing flow — the engine raises an exception otherwise.");
    }
  }

  private humanType(type: string): string {
    return type
      .replace("bpmn:", "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase();
  }

  private readonly SUPPORTED = new Set([
    "bpmn:Process",
    "bpmn:StartEvent",
    "bpmn:EndEvent",
    "bpmn:UserTask",
    "bpmn:ServiceTask",
    "bpmn:BusinessRuleTask",
    "bpmn:ExclusiveGateway",
    "bpmn:ParallelGateway",
    "bpmn:SequenceFlow",
    "bpmn:Task",
  ]);
}