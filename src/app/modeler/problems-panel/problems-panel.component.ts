import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { ValidationIssue } from "../../models/workflow.model";

/**
 * Camunda-Modeler-style problems panel: lists every validation issue against
 * the custom engine's contract, newest-diagnostic first, with click-to-select
 * on the canvas for each flagged element.
 */
@Component({
  selector: "app-problems-panel",
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule],
  template: `
    <div class="panel">
      <h3 class="panel-title">
        <mat-icon>rule</mat-icon>
        Problems
        <span class="count-badge" *ngIf="issues.length > 0">{{ issues.length }}</span>
      </h3>

      <div class="empty" *ngIf="issues.length === 0">
        <mat-icon>check_circle</mat-icon>
        <p>No problems — the diagram satisfies the engine contract.</p>
      </div>

      <div class="issues" *ngIf="issues.length > 0">
        <button
          class="issue"
          [class.error]="issue.severity === 'error'"
          [class.warning]="issue.severity === 'warning'"
          [class.info]="issue.severity === 'info'"
          *ngFor="let issue of issues"
          (click)="select.emit(issue.elementId)"
        >
          <mat-icon class="sev-icon">
            {{ issue.severity === "error" ? "error" : issue.severity === "warning" ? "warning" : "info" }}
          </mat-icon>
          <div class="issue-body">
            <div class="issue-msg">{{ issue.message }}</div>
            <div class="issue-el" *ngIf="issue.elementId">
              <span class="el-id">{{ issue.elementId }}</span>
              <span *ngIf="issue.elementName && issue.elementName !== issue.elementId" class="el-name">
                {{ issue.elementName }}
              </span>
            </div>
          </div>
        </button>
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
      .count-badge {
        background: #d32f2f;
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        border-radius: 10px;
        padding: 1px 7px;
      }
      .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        color: #2e7d32;
        font-size: 13px;
        text-align: center;
        margin-top: 24px;
        opacity: 0.9;
      }
      .empty mat-icon {
        font-size: 40px;
        width: 40px;
        height: 40px;
      }
      .issues {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .issue {
        display: flex;
        gap: 8px;
        width: 100%;
        text-align: left;
        background: #fff;
        border: 1px solid #e0e0e0;
        border-radius: 6px;
        padding: 8px 10px;
        cursor: pointer;
      }
      .issue:hover {
        border-color: #bbb;
      }
      .issue.error {
        border-left: 3px solid #d32f2f;
      }
      .issue.warning {
        border-left: 3px solid #f9a825;
      }
      .issue.info {
        border-left: 3px solid #1976d2;
      }
      .sev-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
        margin-top: 1px;
        flex: 0 0 auto;
      }
      .issue.error .sev-icon {
        color: #d32f2f;
      }
      .issue.warning .sev-icon {
        color: #f57f17;
      }
      .issue.info .sev-icon {
        color: #1976d2;
      }
      .issue-body {
        min-width: 0;
      }
      .issue-msg {
        font-size: 13px;
        line-height: 1.4;
        color: #333;
      }
      .issue-el {
        margin-top: 3px;
        font-size: 11px;
        color: #777;
        font-family: "Roboto Mono", monospace;
      }
      .el-name {
        margin-left: 6px;
        color: #999;
        font-family: Roboto, sans-serif;
      }
    `,
  ],
})
export class ProblemsPanelComponent {
  @Input() issues: ValidationIssue[] = [];
  @Output() select = new EventEmitter<string>();
}