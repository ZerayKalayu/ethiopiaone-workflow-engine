import { CommonModule } from "@angular/common";
import { Component, OnInit, inject, signal } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { AppShellService, EMPTY_COMMANDS } from "../core/services/app-shell.service";
import { RecentFile, WorkflowFileService } from "../services/workflow-file.service";
import { WorkflowFileKind } from "../services/workflow-file-types";

/**
 * The start screen shown while no diagram is open: no hero, no buttons — only
 * recent files. Every action lives in the menu bar (File · Edit · View ·
 * Window · Help) like a desktop modeler.
 */
@Component({
  selector: "app-start-screen",
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
  ],
  template: `
    <div class="content">
      <!--
        With no recents the list collapses to nothing, which reads as a failed
        boot. Say what to do instead - every action lives in the menu bar, so
        point at it.
      -->
      <section class="panel" *ngIf="recents().length === 0">
        <h2>No recent files</h2>
        <p class="empty-hint">
          Use the <strong>File</strong> menu to get started:
        </p>
        <ul class="empty-actions">
          <li>
            <mat-icon>add</mat-icon>
            <span>
              <strong>New File</strong> — a BPMN diagram, a DMN decision table or a
              citizen form
            </span>
          </li>
          <li>
            <mat-icon>folder_open</mat-icon>
            <span>
              <strong>Open File…</strong> — a .bpmn, .dmn or .form file; the editor is
              chosen from the extension
            </span>
          </li>
          <li>
            <mat-icon>science</mat-icon>
            <span><strong>Open BPMN Example</strong> / <strong>Open DMN Example</strong> / <strong>Open Form Example</strong> — a worked sample</span>
          </li>
        </ul>
      </section>

      <section class="panel" *ngIf="recents().length > 0">
        <h2>Recent files</h2>
        <div class="recent-grid">
          <div class="recent-card" *ngFor="let recent of recents()">
            <mat-icon class="recent-icon">{{ kindIcon(recent.kind) }}</mat-icon>
            <div class="recent-body" (click)="openRecent(recent)">
              <span class="recent-name">{{ recent.fileName }}</span>
              <span class="recent-time">Opened {{ recent.openedAt | date: "medium" }}</span>
            </div>
            <button
              mat-icon-button
              matTooltip="Remove from recents"
              (click)="forgetRecent(recent, $event)"
            >
              <mat-icon>close</mat-icon>
            </button>
          </div>
        </div>
      </section>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        flex: 1 1 auto;
        overflow-y: auto;
        background: #e9ebf1;
      }
      .content {
        padding: 40px 24px;
        max-width: 980px;
        width: 100%;
        margin: 0 auto;
        box-sizing: border-box;
      }
      .panel {
        margin-top: 24px;
      }
      .panel h2 {
        font-size: 16px;
        font-weight: 600;
        color: #1f2937;
        margin: 0 0 12px;
      }
      .empty-hint {
        margin: 0 0 10px;
        color: #4b5563;
        font-size: 13px;
      }
      .empty-actions {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 8px;
      }
      .empty-actions li {
        display: flex;
        align-items: center;
        gap: 10px;
        background: #fff;
        border: 1px solid #e3e8ef;
        border-radius: 8px;
        padding: 10px 12px;
        font-size: 13px;
        color: #374151;
      }
      .empty-actions mat-icon {
        color: #0f47af;
      }
      .recent-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: 10px;
      }
      .recent-card {
        display: flex;
        align-items: center;
        gap: 10px;
        background: #fff;
        border: 1px solid #e3e8ef;
        border-radius: 8px;
        padding: 10px 12px;
      }
      .recent-icon {
        color: #0f47af;
      }
      .recent-body {
        display: flex;
        flex-direction: column;
        flex: 1;
        cursor: pointer;
        min-width: 0;
      }
      .recent-name {
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .recent-time {
        font-size: 11px;
        color: #8a93a0;
      }
    `,
  ],
})
export class StartScreenComponent implements OnInit {
  private readonly shell = inject(AppShellService);
  private readonly files = inject(WorkflowFileService);

  readonly recents = signal<RecentFile[]>([]);

  ngOnInit(): void {
    void this.loadRecents();
  }

  cmd() {
    return this.shell.commands() ?? EMPTY_COMMANDS;
  }

  kindIcon(kind: WorkflowFileKind): string {
    switch (kind) {
      case "dmn":
        return "table_chart";
      case "form":
        return "dynamic_form";
      default:
        return "account_tree";
    }
  }

  openRecent(recent: RecentFile): void {
    void this.cmd().openRecent(recent);
  }

  async forgetRecent(recent: RecentFile, event: Event): Promise<void> {
    event.stopPropagation();
    await this.files.removeRecent(recent.id);
    await this.loadRecents();
  }

  private async loadRecents(): Promise<void> {
    this.recents.set(await this.files.listRecents());
    await this.shell.refreshRecents();
  }
}