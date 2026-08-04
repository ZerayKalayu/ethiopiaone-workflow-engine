import { CommonModule } from "@angular/common";
import { Component, Input, OnChanges, SimpleChanges } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatCheckboxModule } from "@angular/material/checkbox";
import { MatDividerModule } from "@angular/material/divider";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";

const ETHIO_TASK_TYPES = new Set([
  "bpmn:Task",
  "bpmn:UserTask",
  "bpmn:ServiceTask",
  "bpmn:CallActivity",
]);

/**
 * A hand-rolled equivalent of the Camunda Modeler properties panel. It edits
 * plain BPMN attributes (id, name, documentation) as well as the custom
 * `ethio:*` attributes contributed by the EthiopiaOne moddle extension
 * (assignee, candidate groups, form key, due date, priority) directly on
 * the selected element's business object, through bpmn-js's `modeling`
 * service so every edit goes through the diagram's command stack (and is
 * therefore undoable).
 */
@Component({
  selector: "app-properties-panel",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatCheckboxModule,
    MatDividerModule,
    MatIconModule,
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

        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
          <mat-label>Id</mat-label>
          <input matInput [ngModel]="element.id" (ngModelChange)="updateId($event)" />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full" *ngIf="supportsName">
          <mat-label>Name</mat-label>
          <input matInput [ngModel]="bo.name" (ngModelChange)="updateProp('name', $event)" />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full" *ngIf="isProcess">
          <mat-label>Executable</mat-label>
          <input matInput disabled [ngModel]="bo.isExecutable ? 'Yes' : 'No'" />
        </mat-form-field>

        <ng-container *ngIf="isProcess">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Version tag (ethio:versionTag)</mat-label>
            <input matInput [ngModel]="bo.versionTag" (ngModelChange)="updateProp('versionTag', $event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Owner (ethio:owner)</mat-label>
            <input matInput [ngModel]="bo.owner" (ngModelChange)="updateProp('owner', $event)" />
          </mat-form-field>
        </ng-container>

        <ng-container *ngIf="isTask">
          <mat-divider></mat-divider>
          <div class="section-label">EthiopiaOne engine attributes</div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Assignee (ethio:assignee)</mat-label>
            <input matInput [ngModel]="bo.assignee" (ngModelChange)="updateProp('assignee', $event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Candidate groups (ethio:candidateGroups)</mat-label>
            <input
              matInput
              [ngModel]="bo.candidateGroups"
              (ngModelChange)="updateProp('candidateGroups', $event)"
              placeholder="e.g. finance, managers"
            />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Form key (ethio:formKey)</mat-label>
            <input matInput [ngModel]="bo.formKey" (ngModelChange)="updateProp('formKey', $event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Due date (ethio:dueDate)</mat-label>
            <input
              matInput
              [ngModel]="bo.dueDate"
              (ngModelChange)="updateProp('dueDate', $event)"
              placeholder="ISO 8601 or expression"
            />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
            <mat-label>Priority (ethio:priority)</mat-label>
            <input matInput [ngModel]="bo.priority" (ngModelChange)="updateProp('priority', $event)" />
          </mat-form-field>
        </ng-container>

        <mat-divider></mat-divider>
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
    `,
  ],
})
export class PropertiesPanelComponent implements OnChanges {
  @Input() modeler: any;
  @Input() element: any;

  bo: any = {};
  elementType = "";
  supportsName = false;
  isProcess = false;
  isTask = false;
  documentationText = "";

  ngOnChanges(changes: SimpleChanges): void {
    if ("element" in changes) {
      this.bo = this.element?.businessObject ?? {};
      this.elementType = (this.bo.$type ?? "").replace("bpmn:", "");
      this.supportsName = this.bo.$type !== "bpmn:SequenceFlow" && !!this.bo.$type;
      this.isProcess = this.bo.$type === "bpmn:Process";
      this.isTask = ETHIO_TASK_TYPES.has(this.bo.$type);
      this.documentationText = this.bo.documentation?.[0]?.text ?? "";
    }
  }

  private get modeling(): any {
    return this.modeler?.get("modeling");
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
}
