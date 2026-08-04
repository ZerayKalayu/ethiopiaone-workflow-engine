import { CommonModule } from "@angular/common";
import { Component, Input, OnChanges, OnDestroy, SimpleChanges, effect } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { BpmnSimulationService } from "../../services/bpmn-simulation.service";

/**
 * A Cockpit-style "run this process" panel. It drives BpmnSimulationService
 * to walk the sequence-flow graph and paints the currently active flow
 * node(s) directly on the bpmn-js canvas via marker classes.
 */
@Component({
  selector: "app-simulation-panel",
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="panel">
      <h3 class="panel-title">
        <mat-icon>play_circle</mat-icon>
        Instance Simulation
      </h3>

      <p class="hint">
        Walks the sequence-flow graph like Camunda Cockpit's token view. Gateways are not
        evaluated against real data — every outgoing flow is followed.
      </p>

      <div class="actions">
        <button
          mat-raised-button
          color="primary"
          [disabled]="isRunning"
          (click)="onStart()"
          matTooltip="Start a simulated process instance"
        >
          <mat-icon>play_arrow</mat-icon>
          Start Instance
        </button>
        <button mat-stroked-button [disabled]="!isRunning" (click)="onStep()">
          <mat-icon>skip_next</mat-icon>
          Step
        </button>
        <button mat-stroked-button [disabled]="!state" (click)="onReset()">
          <mat-icon>restart_alt</mat-icon>
          Reset
        </button>
      </div>

      <div class="status" *ngIf="state as s">
        <span class="badge" [class.running]="s.status === 'running'" [class.completed]="s.status === 'completed'">
          {{ s.status }}
        </span>
        <span class="instance-id">{{ s.instanceId }}</span>
      </div>

      <div class="log" *ngIf="state as s">
        <div class="log-entry" *ngFor="let entry of s.log.slice().reverse()">
          <span class="time">{{ entry.timestamp | date: "HH:mm:ss" }}</span>
          <span class="message">{{ entry.message }}</span>
        </div>
      </div>

      <div class="empty" *ngIf="!state">
        No instance running. Click "Start Instance" to simulate this process.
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
      }
      .panel-title {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 0 0 8px;
        font-size: 15px;
        font-weight: 600;
      }
      .hint {
        font-size: 12px;
        color: #777;
        line-height: 1.4;
        margin: 0 0 12px;
      }
      .actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .status {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 10px;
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
      .instance-id {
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

  onStart(): void {
    this.simulation.start(this.definitionId);
  }

  onStep(): void {
    this.simulation.step();
  }

  onReset(): void {
    this.simulation.reset();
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
