import { CommonModule } from "@angular/common";
import {
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  effect,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatSelectModule } from "@angular/material/select";
import { MatTooltipModule } from "@angular/material/tooltip";
import { SimVariableDef, SimVariableValue } from "../../models/workflow.model";
import { BpmnSimulationService } from "../../services/bpmn-simulation.service";

/**
 * Engine-faithful "Run" tab. Lets the author provide a variable context,
 * starts a simulated instance with those variables and walks the flow token by
 * token - evaluating FEEL-lite gateway conditions, default flows, parallel
 * fork/join and service-task topics/headers exactly as the custom engine will.
 */
@Component({
  selector: "app-simulation-panel",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <div class="panel">
      <h3 class="panel-title">
        <mat-icon>play_circle</mat-icon>
        Run
      </h3>

      <p class="hint">
        Engine-faithful preview: FEEL-lite gateway conditions, default-flow
        fallback, parallel fork/join and service topics/headers are evaluated
        with the custom engine's semantics. User tasks wait until you press
        <b>Step</b>.
      </p>

      <ng-container *ngIf="!state">
        <div class="section-label">Variables</div>
        <div class="vars" *ngIf="!state">
          <div class="var-row" *ngFor="let v of variableRows; let i = index">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="var-name">
              <mat-label>Name</mat-label>
              <input matInput [(ngModel)]="v.name" placeholder="docValid" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="var-type">
              <mat-label>Type</mat-label>
              <mat-select [(ngModel)]="v.type">
                <mat-option value="string">string</mat-option>
                <mat-option value="boolean">boolean</mat-option>
                <mat-option value="number">number</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="var-value">
              <mat-label>Value</mat-label>
              <input matInput [(ngModel)]="v.value" placeholder="true" />
            </mat-form-field>
            <button mat-icon-button (click)="removeVar(i)" matTooltip="Remove variable">
              <mat-icon>close</mat-icon>
            </button>
          </div>
          <button mat-stroked-button (click)="addVar()">
            <mat-icon>add</mat-icon>
            Variable
          </button>
        </div>
      </ng-container>

      <div class="actions">
        <button
          mat-raised-button
          color="primary"
          [disabled]="!!state"
          (click)="onStart()"
          matTooltip="Start a simulated instance with these variables"
        >
          <mat-icon>play_arrow</mat-icon>
          Start
        </button>
        <button
          mat-stroked-button
          [disabled]="!isRunning"
          (click)="onStep()"
          matTooltip="Complete waiting user tasks and drive the flow"
        >
          <mat-icon>skip_next</mat-icon>
          Step
        </button>
        <button mat-stroked-button [disabled]="!state" (click)="onReset()">
          <mat-icon>restart_alt</mat-icon>
          Reset
        </button>
      </div>

      <div class="status" *ngIf="state as s">
        <span
          class="badge"
          [class.running]="s.status === 'running'"
          [class.completed]="s.status === 'completed'"
          [class.stalled]="s.status === 'terminated'"
        >
          {{ s.status }}
        </span>
        <span class="active-nodes" *ngIf="s.activeElementIds.length > 0">
          {{ s.activeElementIds.length }} active node(s)
        </span>
      </div>

      <div class="log" *ngIf="state as s">
        <div class="log-entry" *ngFor="let entry of s.log.slice().reverse()">
          <span class="time">{{ entry.timestamp | date: "HH:mm:ss" }}</span>
          <span class="entry-message">{{ entry.message }}</span>
        </div>
      </div>

      <div class="empty" *ngIf="!state">
        No instance running. Set variables and press "Start".
      </div>
    </div>
  `,
  styles: [
    `
      .panel {
        padding: 16px;
        height: 100%;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .panel-title {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 0;
        font-size: 15px;
        font-weight: 600;
      }
      .hint {
        font-size: 12px;
        color: #777;
        line-height: 1.5;
        margin: 0;
      }
      .section-label {
        font-size: 12px;
        font-weight: 600;
        color: #555;
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }
      .vars {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .var-row {
        display: flex;
        align-items: flex-start;
        gap: 6px;
        width: 100%;
      }
      .var-name,
      .var-value {
        width: 100%;
      }
      .var-type {
        width: 110px;
        flex: 0 0 auto;
      }
      .actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .status {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .badge {
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        padding: 3px 8px;
        border-radius: 10px;
        background: #eee;
        color: #555;
      }
      .badge.running {
        background: #fff3e0;
        color: #e65100;
      }
      .badge.completed {
        background: #e8f5e9;
        color: #2e7d32;
      }
      .badge.stalled {
        background: #ffebee;
        color: #b71c1c;
      }
      .active-nodes {
        font-size: 11px;
        color: #999;
      }
      .log {
        flex: 1;
        overflow-y: auto;
        font-family: "Roboto Mono", monospace;
        font-size: 12px;
        background: #fafafa;
        border-radius: 6px;
        padding: 8px;
        min-height: 60px;
      }
      .log-entry {
        display: flex;
        gap: 8px;
        padding: 3px 0;
        border-bottom: 1px dashed #e0e0e0;
      }
      .log-entry .time {
        color: #999;
        flex: 0 0 auto;
      }
      .entry-message {
        color: #333;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .empty {
        color: #777;
        font-size: 13px;
      }
    `,
  ],
})
export class SimulationPanelComponent implements OnChanges, OnDestroy {
  @Input() modeler: any;
  @Input() definitionId = "";

  variableRows: SimVariableDef[] = [];

  private previousActive: string[] = [];

  constructor(private readonly simulation: BpmnSimulationService) {
    effect(() => {
      const s = this.simulation.state();
      this.paintActiveElements(s?.activeElementIds ?? []);
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ("modeler" in changes && this.modeler) {
      this.simulation.attach(this.modeler.get("elementRegistry"));
    }
  }

  ngOnDestroy(): void {
    this.paintActiveElements([]);
  }

  get state() {
    return this.simulation.state();
  }

  get isRunning(): boolean {
    return this.state?.status === "running";
  }

  addVar(): void {
    this.variableRows = [
      ...this.variableRows,
      { name: "", type: "boolean", value: "true" },
    ];
  }

  removeVar(index: number): void {
    this.variableRows = this.variableRows.filter((_, i) => i !== index);
  }

  onStart(): void {
    this.simulation.start(this.definitionId, this.parseVariables());
  }

  onStep(): void {
    this.simulation.step();
  }

  onReset(): void {
    this.simulation.reset();
  }

  private parseVariables(): Record<string, SimVariableValue> {
    const vars: Record<string, SimVariableValue> = {};
    for (const row of this.variableRows) {
      const name = row.name.trim();
      if (!name) continue;
      if (row.type === "boolean") {
        vars[name] = row.value.trim().toLowerCase() === "true";
      } else if (row.type === "number") {
        const n = Number(row.value);
        vars[name] = Number.isNaN(n) ? 0 : n;
      } else {
        vars[name] = row.value;
      }
    }
    return vars;
  }

  private paintActiveElements(ids: string[]): void {
    if (!this.modeler) return;
    const canvas = this.modeler.get("canvas");

    for (const id of this.previousActive) {
      canvas.removeMarker(id, "token-active");
    }
    for (const id of ids) {
      canvas.addMarker(id, "token-active");
    }
    this.previousActive = ids;
  }
}