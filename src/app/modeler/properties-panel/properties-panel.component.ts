import { CommonModule } from "@angular/common";
import {
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { MatButtonModule } from "@angular/material/button";
import { MatCheckboxModule } from "@angular/material/checkbox";
import { MatDividerModule } from "@angular/material/divider";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatOptionModule } from "@angular/material/core";
import { MatSelectModule } from "@angular/material/select";
import { CustomWorkflowService } from "../../core/services/custom-workflow.service";
import { WorkflowSessionService } from "../../services/workflow-session.service";
import {
  HeaderRow,
  calledDecisionOf,
  extensionElement,
  formIdOf,
  formKeyOf,
  hasLegacyFormIdAttribute,
  headersOf,
  setFormIdOf,
  setFormKeyOf,
} from "../ethio-extensions";

export const ROLE_PRESETS = [
  "RECEPTIONIST",
  "REVIEWER",
  "PAYMENT_OFFICER",
  "SUPERVISOR",
  "CITIZEN",
] as const;

export const ENGINE_TOPICS = [
  "send-email",
  "app-validator",
  "tax-checker",
  "bg-checker",
  "cert-generator",
  "registry-api",
  "doc-generator",
  "sole-prop-processor",
  "corp-processor",
  "partnership-processor",
  "decision-eval",
] as const;

interface PickerOption {
  value: string;
  label: string;
}

/**
 * Type-aware element editor for the EthiopiaOne modeler, grouped like Camunda
 * Modeler (General / element-specific / Documentation). Writes user-task
 * assignments and service-task definitions as `ethio:*` extension children
 * (<ethio:userTask candidateGroups>, <ethio:taskDefinition type> +
 * taskHeaders) — the exact shape the custom engine's parser consumes — via
 * bpmn-js's modeling service so every edit is undoable.
 *
 * Form key and decision id/reference fields are editable autocompletes, fed
 * from the open Form/DMN documents in the session and from what is actually
 * deployed (GET /api/v1/forms PUBLISHED rows and GET
 * /api/v1/custom-workflows/dmn callable decisions), so a binding picks a real
 * key instead of a typo that only fails at publish time.
 */
@Component({
  selector: "app-properties-panel",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatCheckboxModule,
    MatDividerModule,
    MatIconModule,
    MatAutocompleteModule,
    MatOptionModule,
    MatSelectModule,
  ],
  template: `
    <div class="panel">
      <h3 class="panel-title">
        <mat-icon>tune</mat-icon>
        Properties
      </h3>

      <div class="empty" *ngIf="!element">
        Select an element on the canvas to edit its properties.
      </div>

      <div class="fields" *ngIf="element">
        <div class="type-badge">{{ elementType }}</div>

        <div class="section-label">General</div>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
          <mat-label>Id</mat-label>
          <input matInput [ngModel]="element.id" (ngModelChange)="updateId($event)" />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full" *ngIf="supportsName">
          <mat-label>Name</mat-label>
          <input matInput [ngModel]="bo.name" (ngModelChange)="updateProp('name', $event)" />
        </mat-form-field>

        <ng-container *ngIf="isProcess">
          <mat-divider></mat-divider>
          <div class="section-label">Process</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Version tag</mat-label>
            <input matInput [ngModel]="bo.versionTag" (ngModelChange)="updateProp('versionTag', $event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Owner</mat-label>
            <input matInput [ngModel]="bo.owner" (ngModelChange)="updateProp('owner', $event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Form Id</mat-label>
            <input matInput [ngModel]="bo.formId" (ngModelChange)="updateProp('formId', $event)" />
          </mat-form-field>
          <p class="note">Process variables arrive with the citizen submission; gateways route on them.</p>
        </ng-container>

        <ng-container *ngIf="isUserTask">
          <mat-divider></mat-divider>
          <div class="section-label">Assignment</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Candidate groups</mat-label>
            <input
              matInput
              [ngModel]="userTask.candidateGroups"
              (ngModelChange)="setUserTaskProp('candidateGroups', $event)"
              placeholder="RECEPTIONIST, REVIEWER"
            />
          </mat-form-field>
          <div class="role-chips">
            <button
              mat-stroked-button
              type="button"
              *ngFor="let role of rolePresets"
              class="role-chip"
              [class.active]="roleActive(role)"
              (click)="toggleRole(role)"
            >
              {{ role }}
            </button>
          </div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Assignee</mat-label>
            <input matInput [ngModel]="userTask.assignee" (ngModelChange)="setUserTaskProp('assignee', $event)" />
          </mat-form-field>

          <mat-divider></mat-divider>
          <div class="section-label">Form</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Form key</mat-label>
            <input
              matInput
              [matAutocomplete]="formKeyAuto"
              [ngModel]="userTask.formKey"
              (ngModelChange)="setUserTaskProp('formKey', $event)"
              placeholder="PASSPORT_INTAKE"
            />
            <mat-autocomplete #formKeyAuto>
              <mat-option *ngFor="let opt of formKeyOptions" [value]="opt.value">
                {{ opt.label }}
              </mat-option>
            </mat-autocomplete>
            <mat-hint *ngIf="formKeyLoadState === 'failed'">
              Deployed form list unavailable; type the key directly.
            </mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Form Id</mat-label>
            <input matInput [ngModel]="userTask.formId" (ngModelChange)="setUserTaskProp('formId', $event)" />
            <mat-hint>Id of the published form the engine serves for this task (legacy; prefer Form key)</mat-hint>
          </mat-form-field>
          <div class="stale-topic" *ngIf="legacyFormAttribute()">
            <p class="note warn">
              This form id is still only a <b>formId attribute</b>. The engine reads the binding from
              <code>&lt;ethio:formDefinition&gt;</code> and ignores the attribute, so no form would be served.
            </p>
            <button type="button" mat-stroked-button class="remove-topic" (click)="migrateFormIdAttribute()">
              <mat-icon>upgrade</mat-icon>
              Move to formDefinition element
            </button>
          </div>

          <mat-divider></mat-divider>
          <div class="section-label">Details</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Due date</mat-label>
            <input matInput [ngModel]="userTask.dueDate" (ngModelChange)="setUserTaskProp('dueDate', $event)" placeholder="ISO 8601 or expression" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Priority</mat-label>
            <input matInput [ngModel]="userTask.priority" (ngModelChange)="setUserTaskProp('priority', $event)" />
          </mat-form-field>
        </ng-container>

        <ng-container *ngIf="isServiceTask">
          <mat-divider></mat-divider>
          <div class="section-label">Delegation</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Dispatch topic</mat-label>
            <input
              matInput
              list="engine-topics"
              [ngModel]="serviceTask.topic"
              (ngModelChange)="setServiceTopic($event)"
              placeholder="e.g. send-email"
            />
            <datalist id="engine-topics">
              <option *ngFor="let t of engineTopics" [value]="t"></option>
            </datalist>
          </mat-form-field>

          <div class="section-label sub">Headers (key / value)</div>
          <div class="header-rows" *ngIf="headerRows.length > 0">
            <div class="header-row" *ngFor="let row of headerRows; let i = index">
              <input class="h-key" [ngModel]="row.key" (ngModelChange)="onHeaderChange(i, 'key', $event)" placeholder="key" />
              <input class="h-val" [ngModel]="row.value" (ngModelChange)="onHeaderChange(i, 'value', $event)" placeholder="value" />
              <button type="button" mat-icon-button (click)="removeHeader(i)">
                <mat-icon>close</mat-icon>
              </button>
            </div>
          </div>
          <button type="button" mat-stroked-button class="add-header" (click)="addHeader()">
            <mat-icon>add</mat-icon>
            Add header
          </button>
          <p class="note" *ngIf="headerRows.length === 0">
            Headers pass extra data to the service (e.g. emailType on send-email tasks).
          </p>
        </ng-container>

        <ng-container *ngIf="isBusinessRuleTask">
          <mat-divider></mat-divider>
          <div class="section-label">DMN decision</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Decision id</mat-label>
            <input
              matInput
              [matAutocomplete]="decisionAuto"
              [ngModel]="calledDecision.decisionId"
              (ngModelChange)="setCalledDecisionProp('decisionId', $event)"
              placeholder="e.g. Decision_ServiceFee"
            />
            <mat-autocomplete #decisionAuto>
              <mat-option *ngFor="let opt of decisionIdOptions" [value]="opt.value">
                {{ opt.label }}
              </mat-option>
            </mat-autocomplete>
            <mat-hint *ngIf="decisionLoadState === 'failed'">
              Deployed decision list unavailable; type the id directly.
            </mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Decision ref (DMN graph key)</mat-label>
            <input
              matInput
              [matAutocomplete]="decisionRefAuto"
              [ngModel]="calledDecision.decisionRef"
              (ngModelChange)="setCalledDecisionProp('decisionRef', $event)"
              placeholder="e.g. PassportServiceFee_Definitions"
            />
            <mat-autocomplete #decisionRefAuto>
              <mat-option *ngFor="let opt of decisionRefOptions" [value]="opt.value">
                {{ opt.label }}
              </mat-option>
            </mat-autocomplete>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Result variable</mat-label>
            <input
              matInput
              [ngModel]="calledDecision.resultVariable"
              (ngModelChange)="setCalledDecisionProp('resultVariable', $event)"
              placeholder="e.g. serviceFee"
            />
          </mat-form-field>
          <p class="note">
            Written as <code>&lt;ethio:calledDecision&gt;</code> in extension elements - the shape the engine
            evaluates. The dispatch topic defaults to <code>decision-eval</code>.
          </p>
          <p class="note warn" *ngIf="!calledDecision.decisionId">
            No decision id: the engine has nothing to call and raises an incident at this element.
          </p>
          <div class="stale-topic" *ngIf="staleTopic">
            <p class="note warn">
              This element still has the dispatch topic <b>{{ staleTopic }}</b>. The engine runs the topic, not
              the decision, so the decision would never be evaluated.
            </p>
            <button type="button" mat-stroked-button class="remove-topic" (click)="removeDispatchTopic()">
              <mat-icon>delete</mat-icon>
              Remove dispatch topic
            </button>
          </div>
        </ng-container>

        <ng-container *ngIf="isExclusiveGateway">
          <mat-divider></mat-divider>
          <div class="section-label">Gateway</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Default flow</mat-label>
            <mat-select [(value)]="defaultFlowId" (selectionChange)="setDefaultFlow($event.value)">
              <mat-option [value]="">None (no fallback)</mat-option>
              <mat-option *ngFor="let opt of outgoingFlows" [value]="opt.value">
                {{ opt.label }}
              </mat-option>
            </mat-select>
            <mat-hint>The engine routes here when no condition matches.</mat-hint>
          </mat-form-field>
          <p class="note">
            <mat-icon class="note-icon">alt_route</mat-icon>
            Set FEEL conditions on the outgoing flows (click each arrow and edit its condition), then mark one
            flow as the <b>default</b> so the engine has a fallback.
          </p>
        </ng-container>

        <ng-container *ngIf="isFlow">
          <mat-divider></mat-divider>
          <div class="section-label">Sequence flow</div>
          <p class="note">
            {{ flowSourceName }} <mat-icon class="note-icon">arrow_right_alt</mat-icon> {{ flowTargetName }}
          </p>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Condition (FEEL-lite)</mat-label>
            <textarea matInput rows="3" [ngModel]="conditionText" (ngModelChange)="setCondition($event)"
              placeholder='e.g. =businessType = "corporation"'></textarea>
          </mat-form-field>
          <mat-checkbox
            *ngIf="isFlowFromExclusiveGateway"
            [checked]="isDefaultFlow"
            (change)="toggleDefaultFlow($event.checked)"
          >
            Default flow (engine fallback when no condition matches)
          </mat-checkbox>
        </ng-container>

        <mat-divider></mat-divider>
        <div class="section-label">Documentation</div>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
          <mat-label>Documentation</mat-label>
          <textarea
            matInput
            rows="3"
            [ngModel]="documentationText"
            (ngModelChange)="updateDocumentation($event)"
          ></textarea>
        </mat-form-field>
      </div>
    </div>
  `,
  styles: [
    `
      .panel {
        padding: 16px;
        height: 100%;
        overflow-y: auto;
      }
      .panel-title {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 0 0 12px;
        font-size: 15px;
        font-weight: 600;
      }
      .empty {
        color: #777;
        font-size: 13px;
        line-height: 1.5;
      }
      .fields {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .full {
        width: 100%;
      }
      .type-badge {
        align-self: flex-start;
        background: #e3e8ff;
        color: #33409a;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        padding: 3px 8px;
        border-radius: 10px;
      }
      .section-label {
        font-size: 12px;
        font-weight: 600;
        color: #555;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        margin-top: 4px;
      }
      .section-label.sub {
        margin-top: 0;
      }
      .role-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .role-chip {
        font-size: 11px;
        height: 30px;
        line-height: 28px;
        padding: 0 10px;
      }
      .role-chip.active {
        background: #33409a;
        color: #fff;
      }
      .header-rows {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .header-row {
        display: flex;
        gap: 6px;
        align-items: center;
      }
      .header-row input {
        flex: 1;
        border: 1px solid #ccc;
        border-radius: 4px;
        padding: 8px 8px;
        font-size: 13px;
        min-width: 0;
      }
      .header-row .h-key {
        flex: 0 0 40%;
      }
      .add-header {
        align-self: flex-start;
      }
      .note {
        font-size: 12px;
        color: #666;
        line-height: 1.5;
        margin: 0;
        display: flex;
        align-items: flex-start;
        gap: 4px;
      }
      .note.warn {
        color: #b26a00;
        background: #fff8e1;
        border-radius: 6px;
        padding: 8px;
      }
      .note-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
        margin-top: 2px;
      }
      .stale-topic {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .remove-topic {
        align-self: flex-start;
      }
      .remove-topic ::ng-deep .mdc-button__label {
        gap: 6px;
      }
    `,
  ],
})
export class PropertiesPanelComponent implements OnChanges {
  @Input() modeler: any;
  @Input() element: any;

  readonly rolePresets = ROLE_PRESETS;
  readonly engineTopics = ENGINE_TOPICS;

  private readonly session = inject(WorkflowSessionService);
  private readonly engine = inject(CustomWorkflowService);

  bo: any = {};
  elementType = "";
  supportsName = false;
  isProcess = false;
  isUserTask = false;
  isServiceTask = false;
  isBusinessRuleTask = false;
  isExclusiveGateway = false;
  isFlow = false;
  isFlowFromExclusiveGateway = false;
  isDefaultFlow = false;
  documentationText = "";
  conditionText = "";
  flowSourceName = "";
  flowTargetName = "";
  userTask: Record<string, string> = {};
  calledDecision: Record<string, string> = {};
  /** A topic on a business rule task, which would override decision-eval. */
  staleTopic = "";
  serviceTask = { topic: "" };
  headerRows: HeaderRow[] = [];

  formKeyOptions: PickerOption[] = [];
  decisionIdOptions: PickerOption[] = [];
  decisionRefOptions: PickerOption[] = [];
  formKeyLoadState: "idle" | "loading" | "done" | "failed" = "idle";
  decisionLoadState: "idle" | "loading" | "done" | "failed" = "idle";
  outgoingFlows: PickerOption[] = [];
  defaultFlowId = "";

  ngOnChanges(changes: SimpleChanges): void {
    if (!("element" in changes)) return;
    this.bo = this.element?.businessObject ?? {};
    const type: string = this.bo.$type ?? "";
    this.elementType = type.replace("bpmn:", "");
    this.supportsName = type !== "bpmn:SequenceFlow" && !!type;
    this.isProcess = type === "bpmn:Process";
    this.isUserTask = type === "bpmn:UserTask";
    this.isServiceTask = type === "bpmn:ServiceTask";
    this.isBusinessRuleTask = type === "bpmn:BusinessRuleTask";
    this.isExclusiveGateway = type === "bpmn:ExclusiveGateway";
    this.isFlow = type === "bpmn:SequenceFlow";
    this.documentationText = this.bo.documentation?.[0]?.text ?? "";

    this.userTask = {
      candidateGroups: this.readUserTask("candidateGroups") ?? "",
      assignee: this.readUserTask("assignee") ?? "",
      formKey: this.readUserTask("formKey") ?? "",
      formId: this.readUserTask("formId") ?? "",
      dueDate: this.readUserTask("dueDate") ?? "",
      priority: this.readUserTask("priority") ?? "",
    };
    this.serviceTask = { topic: this.readServiceTopic() };

    const called = calledDecisionOf(this.bo);
    this.calledDecision = {
      decisionId: called?.decisionId ?? "",
      decisionRef: called?.decisionRef ?? "",
      resultVariable: called?.resultVariable ?? "",
    };
    // Only a business rule task is in a position to be broken by a stray topic.
    this.staleTopic = this.isBusinessRuleTask ? (this.readServiceTopic() ?? "") : "";

    if (this.isFlow) {
      this.conditionText = this.bo.conditionExpression?.body ?? "";
      this.flowSourceName = this.bo.sourceRef?.name || this.bo.sourceRef?.id || "?";
      this.flowTargetName = this.bo.targetRef?.name || this.bo.targetRef?.id || "?";
      const sourceType: string = this.bo.sourceRef?.$type ?? "";
      this.isFlowFromExclusiveGateway = sourceType === "bpmn:ExclusiveGateway";
      this.isDefaultFlow = this.bo.sourceRef?.default?.id === this.bo.id;
    } else {
      this.conditionText = "";
      this.isFlowFromExclusiveGateway = false;
      this.isDefaultFlow = false;
    }

    if (this.isExclusiveGateway) {
      this.outgoingFlows = (this.bo.outgoing ?? []).map((f: any) => ({
        value: String(f.id ?? ""),
        label: f.name || f.id || "?",
      }));
      this.defaultFlowId = this.bo.default?.id ?? "";
    } else {
      this.outgoingFlows = [];
      this.defaultFlowId = "";
    }

    this.headerRows = headersOf(this.bo);

    if (this.isUserTask) this.ensureFormKeyOptions();
    if (this.isBusinessRuleTask) this.ensureDecisionOptions();
  }

  private get modeling(): any {
    return this.modeler?.get("modeling");
  }
  private get moddle(): any {
    return this.modeler?.get("moddle");
  }

  updateId(newId: string): void {
    if (!newId || newId === this.element.id) return;
    try {
      this.modeling.updateProperties(this.element, { id: newId });
    } catch (err) {
      console.warn("Could not rename element id", err);
    }
  }

  updateProp(key: string, value: string): void {
    if (!this.element) return;
    this.modeling.updateProperties(this.element, { [key]: value });
  }

  updateDocumentation(text: string): void {
    if (!this.element) return;
    const bpmnFactory = this.modeler.get("bpmnFactory");
    const documentation = text
      ? [bpmnFactory.create("bpmn:Documentation", { text })]
      : [];
    this.modeling.updateProperties(this.element, { documentation });
  }

  private readUserTask(prop: string): string | null {
    // formId/formKey live on <ethio:formDefinition>, not on <ethio:userTask>:
    // that is the only shape the engine's parser reads. The legacy attribute on
    // the userTask child is still shown so an older document does not silently
    // look unbound (hasLegacyFormIdAttribute()).
    if (prop === "formId") {
      const v = formIdOf(this.bo);
      return v ?? this.readUserTaskAttr(prop);
    }
    if (prop === "formKey") {
      const v = formKeyOf(this.bo);
      return v ?? this.readUserTaskAttr(prop);
    }
    return this.readUserTaskAttr(prop);
  }

  private readUserTaskAttr(prop: string): string | null {
    const ext = extensionElement(this.bo, "UserTask");
    const v = ext?.[prop] ?? this.bo[prop];
    return v == null ? null : String(v);
  }

  private readServiceTopic(): string {
    const td = extensionElement(this.bo, "TaskDefinition");
    const v = td?.type ?? this.bo?.type;
    return v == null ? "" : String(v);
  }

  /**
   * Loads the form-key autocomplete once: the open Form document's key first
   * (it may not be deployed yet, so it cannot be judged at authoring time),
   * then every PUBLISHED key the backend serves. A dead backend degrades to a
   * plain text field, never to a broken panel.
   */
  private ensureFormKeyOptions(): void {
    if (this.formKeyLoadState !== "idle") return;
    this.formKeyLoadState = "loading";
    const seen = new Map<string, string>();
    const open = this.session.formDocument();
    if (open?.formKey) {
      seen.set(open.formKey, `Open form: ${open.formKey} (${open.name || "unnamed"})`);
    }
    this.engine.listForms().subscribe({
      next: (forms) => {
        for (const f of forms) {
          const key = f.formKey;
          if (f.status !== "PUBLISHED" || !key) continue;
          if (!seen.has(key)) seen.set(key, `${key}${f.title ? " - " + f.title : ""}`);
        }
        this.formKeyOptions = [...seen.entries()].map(([value, label]) => ({ value, label }));
        this.formKeyLoadState = "done";
      },
      error: () => {
        this.formKeyLoadState = "failed";
        console.warn("Properties panel: could not load deployed forms for the form picker");
      },
    });
  }

  /**
   * Loads the DMN autocompletes once: the open DMN document's decision ids and
   * dmn key first, then what the backend serves (callable decision ids +
   * deployed graph keys). Same fail-soft contract as the form picker.
   */
  private ensureDecisionOptions(): void {
    if (this.decisionLoadState !== "idle") return;
    this.decisionLoadState = "loading";
    const ids = new Map<string, string>();
    const refs = new Map<string, string>();
    const open = this.session.dmnDocument();
    for (const id of open?.decisionIds ?? []) {
      ids.set(id, `Open DMN: ${id}`);
    }
    if (open?.dmnKey) {
      refs.set(open.dmnKey, `Open DMN: ${open.dmnKey}`);
    }
    this.engine.listCallableDecisions().subscribe({
      next: (dec) => {
        for (const id of dec.decisionIds ?? []) {
          if (!ids.has(id)) ids.set(id, id);
        }
      },
      error: () => console.warn("Properties panel: could not load callable decisions"),
    });
    this.engine.listDmns().subscribe({
      next: (dmns) => {
        for (const d of dmns) {
          if (d.dmnKey && !refs.has(d.dmnKey)) refs.set(d.dmnKey, d.dmnKey);
          for (const id of d.decisionIds ?? []) {
            if (!ids.has(id)) ids.set(id, id);
          }
        }
        this.decisionIdOptions = [...ids.entries()].map(([value, label]) => ({ value, label }));
        this.decisionRefOptions = [...refs.entries()].map(([value, label]) => ({ value, label }));
        this.decisionLoadState = "done";
      },
      error: () => {
        this.decisionIdOptions = [...ids.entries()].map(([value, label]) => ({ value, label }));
        this.decisionLoadState = "failed";
        console.warn("Properties panel: could not load deployed DMN graphs for the decision picker");
      },
    });
  }

  private ensureExtension(): any {
    let ext = this.bo.extensionElements;
    if (!ext) {
      ext = this.moddle.create("bpmn:ExtensionElements", { values: [] });
    }
    return ext;
  }

  private ensureExtChild(ext: any, localType: string, typeName: string): any {
    let child = ext.values.find(
      (v: any) => (v.$type ?? "").split(":")[1] === localType,
    );
    if (!child) {
      child = this.moddle.create(`ethio:${typeName}`, {});
      ext.values.push(child);
    }
    return child;
  }

  setUserTaskProp(prop: string, value: string): void {
    if (!this.element) return;
    // The form binding goes to <ethio:formDefinition>; everything else (roles,
    // assignee, due date, priority) stays on <ethio:userTask>.
    if (prop === "formId" || prop === "formKey") {
      if (prop === "formId") setFormIdOf(this.bo, value, this.moddle);
      else setFormKeyOf(this.bo, value, this.moddle);
      this.modeling.updateProperties(this.element, {
        extensionElements: this.bo.extensionElements,
      });
      // Read back from the element: formKey is normalised to upper case on
      // write (matching the backend's stored key), so the field must show what
      // was actually stored rather than what was typed.
      const stored =
        prop === "formKey" ? formKeyOf(this.bo) : formIdOf(this.bo);
      this.userTask = { ...this.userTask, [prop]: stored ?? "" };
      return;
    }
    const ext = this.ensureExtension();
    const u = this.ensureExtChild(ext, "UserTask", "UserTask");
    u[prop] = value || undefined;
    this.modeling.updateProperties(this.element, { extensionElements: ext });
    this.userTask = { ...this.userTask, [prop]: value ?? "" };
  }

  /** True when the form binding still only exists as the attribute the engine ignores. */
  legacyFormAttribute(): boolean {
    return hasLegacyFormIdAttribute(this.bo);
  }

  /** Moves a legacy formId attribute onto <ethio:formDefinition>, where the engine looks. */
  migrateFormIdAttribute(): void {
    if (!this.element) return;
    const current = this.readUserTaskAttr("formId") ?? "";
    setFormIdOf(this.bo, current, this.moddle);
    this.modeling.updateProperties(this.element, { extensionElements: this.bo.extensionElements });
    this.userTask = { ...this.userTask, formId: current };
  }

  roleActive(role: string): boolean {
    return (this.userTask.candidateGroups ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .includes(role);
  }

  toggleRole(role: string): void {
    const groups = (this.userTask.candidateGroups ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const idx = groups.indexOf(role);
    if (idx >= 0) groups.splice(idx, 1);
    else groups.push(role);
    this.setUserTaskProp("candidateGroups", groups.join(", "));
  }

  setServiceTopic(value: string): void {
    if (!this.element) return;
    const ext = this.ensureExtension();
    const td = this.ensureExtChild(ext, "TaskDefinition", "TaskDefinition");
    td.type = value || undefined;
    this.modeling.updateProperties(this.element, { extensionElements: ext });
    this.serviceTask = { topic: value };
  }

  /**
   * Records a DMN call as `<ethio:calledDecision>`, which is what the engine
   * reads. Clearing the last attribute removes the child outright, so a
   * half-configured decision does not linger in the XML as an empty element.
   */
  setCalledDecisionProp(prop: string, value: string): void {
    if (!this.element) return;
    const hadExtensions = !!this.bo.extensionElements;
    const ext = this.ensureExtension();
    const next = { ...this.calledDecision, [prop]: value ?? "" };
    const remaining = Object.values(next).some((v) => String(v).trim() !== "");

    if (remaining) {
      const called = this.ensureExtChild(ext, "CalledDecision", "CalledDecision");
      for (const [key, raw] of Object.entries(next)) {
        called[key] = String(raw).trim() || undefined;
      }
    } else {
      ext.values = ext.values.filter((v: any) => !this.isCalledDecision(v));
      if (ext.values.length === 0 && !hadExtensions) {
        this.modeling.updateProperties(this.element, { extensionElements: undefined });
        this.calledDecision = next;
        return;
      }
    }
    this.modeling.updateProperties(this.element, { extensionElements: ext });
    this.calledDecision = next;
  }

  private isCalledDecision(value: any): boolean {
    const type: string = value?.$type ?? "";
    return (type.includes(":") ? type.split(":")[1] : type) === "CalledDecision";
  }

  /**
   * Drops a dispatch topic left on a business rule task by replacing a service
   * task. The topic is the only thing the engine dispatches on, so a business
   * rule task that keeps one silently never evaluates its decision - and the
   * field is only editable on service tasks, so without this the mistake is
   * unreachable from the diagram.
   */
  removeDispatchTopic(): void {
    if (!this.element) return;
    const hadExtensions = !!this.bo.extensionElements;
    const ext = this.ensureExtension();
    const td = ext.values.find(
      (v: any) => (v?.$type ?? "").split(":")[1] === "TaskDefinition",
    );
    if (td) td.type = undefined;
    if (ext.values.every((v: any) => !v?.type && !(v?.values?.length ?? 0))) {
      ext.values = ext.values.filter((v: any) => v !== td);
    }
    if (ext.values.length === 0 && !hadExtensions) {
      this.modeling.updateProperties(this.element, { extensionElements: undefined });
    } else {
      this.modeling.updateProperties(this.element, { extensionElements: ext });
    }
    this.staleTopic = "";
    this.serviceTask = { topic: "" };
  }

  addHeader(): void {
    this.headerRows = [...this.headerRows, { key: "", value: "" }];
    this.persistHeaders();
  }

  removeHeader(index: number): void {
    this.headerRows = this.headerRows.filter((_, i) => i !== index);
    this.persistHeaders();
  }

  onHeaderChange(index: number, field: "key" | "value", value: string): void {
    this.headerRows = this.headerRows.map((r, i) =>
      i === index ? { ...r, [field]: value } : r,
    );
    this.persistHeaders();
  }

  private persistHeaders(): void {
    if (!this.element) return;
    const ext = this.ensureExtension();
    const td = this.ensureExtChild(ext, "TaskDefinition", "TaskDefinition");
    const rows = this.headerRows.filter((r) => r.key || r.value);
    if (rows.length === 0) {
      td.taskHeaders = undefined;
    } else {
      const th = td.taskHeaders ?? this.moddle.create("ethio:TaskHeaders", { values: [] });
      th.values = rows.map((r) =>
        this.moddle.create("ethio:Header", { key: r.key ?? "", value: r.value ?? "" }),
      );
      td.taskHeaders = th;
    }
    this.modeling.updateProperties(this.element, { extensionElements: ext });
  }

  setCondition(text: string): void {
    if (!this.element) return;
    this.conditionText = text;
    if (!text.trim()) {
      this.modeling.updateProperties(this.element, { conditionExpression: undefined });
      return;
    }
    const fe = this.modeler.get("bpmnFactory").create("bpmn:FormalExpression", { body: text });
    this.modeling.updateProperties(this.element, { conditionExpression: fe });
  }

  toggleDefaultFlow(checked: boolean): void {
    if (!this.element) return;
    const source = this.element.source;
    if (!source) return;
    this.modeling.updateProperties(source, {
      default: checked ? this.bo : undefined,
    });
    this.isDefaultFlow = checked;
  }

  setDefaultFlow(value: string): void {
    if (!this.element) return;
    const flow = (this.bo.outgoing ?? []).find(
      (f: any) => (f.id ?? "") === value,
    );
    this.modeling.updateProperties(this.element, {
      default: flow ?? undefined,
    });
    this.defaultFlowId = value;
  }
}