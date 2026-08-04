import { CommonModule } from "@angular/common";
import { Component, ElementRef, ViewChild } from "@angular/core";
import { Router } from "@angular/router";
import { MatButtonModule } from "@angular/material/button";
import { MatCardModule } from "@angular/material/card";
import { MatChipsModule } from "@angular/material/chips";
import { MatIconModule } from "@angular/material/icon";
import { MatSnackBar, MatSnackBarModule } from "@angular/material/snack-bar";
import { MatToolbarModule } from "@angular/material/toolbar";
import { MatTooltipModule } from "@angular/material/tooltip";
import { WorkflowEngineService } from "../services/workflow-engine.service";
import { WorkflowDefinition } from "../models/workflow.model";

@Component({
  selector: "app-workflow-dashboard",
  standalone: true,
  imports: [
    CommonModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatChipsModule,
    MatTooltipModule,
    MatSnackBarModule,
  ],
  template: `
    <mat-toolbar color="primary" class="toolbar">
      <mat-icon class="brand-icon">account_tree</mat-icon>
      <span class="brand">EthiopiaOne Workflow Engine</span>
      <span class="spacer"></span>
      <span class="deployed-count" matTooltip="Deployed process definitions">
        {{ engine.deployedCount() }} deployed
      </span>
      <button mat-stroked-button color="accent" (click)="fileInput.click()">
        <mat-icon>upload_file</mat-icon>
        Import BPMN
      </button>
      <input
        #fileInput
        type="file"
        accept=".bpmn,.xml"
        hidden
        (change)="onImport($event)"
      />
      <button mat-raised-button color="accent" (click)="createNew()">
        <mat-icon>add</mat-icon>
        New Process
      </button>
    </mat-toolbar>

    <div class="content">
      <div class="empty" *ngIf="definitions().length === 0">
        <mat-icon class="empty-icon">schema</mat-icon>
        <h2>No process definitions yet</h2>
        <p>Create your first BPMN workflow, just like opening a new diagram in Camunda Modeler.</p>
        <button mat-raised-button color="primary" (click)="createNew()">
          <mat-icon>add</mat-icon>
          New Process
        </button>
      </div>

      <div class="grid" *ngIf="definitions().length > 0">
        <mat-card *ngFor="let def of definitions()" class="def-card">
          <mat-card-header>
            <mat-card-title>{{ def.name }}</mat-card-title>
            <mat-card-subtitle>{{ def.processId }}</mat-card-subtitle>
          </mat-card-header>
          <mat-card-content>
            <div class="meta-row">
              <mat-chip-set>
                <mat-chip [color]="def.deployed ? 'primary' : undefined" [highlighted]="def.deployed">
                  {{ def.deployed ? "Deployed" : "Draft" }}
                </mat-chip>
                <mat-chip>v{{ def.version }}</mat-chip>
              </mat-chip-set>
            </div>
            <p class="updated">Updated {{ def.updatedAt | date: "medium" }}</p>
          </mat-card-content>
          <mat-card-actions align="end">
            <button mat-icon-button matTooltip="Duplicate" (click)="duplicate(def)">
              <mat-icon>content_copy</mat-icon>
            </button>
            <button mat-icon-button matTooltip="Delete" color="warn" (click)="remove(def)">
              <mat-icon>delete</mat-icon>
            </button>
            <button mat-raised-button color="primary" (click)="open(def)">
              <mat-icon>edit</mat-icon>
              Open Modeler
            </button>
          </mat-card-actions>
        </mat-card>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        height: 100vh;
        background: #f0f1f5;
      }
      .toolbar {
        display: flex;
        gap: 12px;
        flex: 0 0 auto;
      }
      .brand-icon {
        margin-right: 8px;
      }
      .brand {
        font-weight: 600;
        letter-spacing: 0.02em;
        white-space: nowrap;
      }
      .spacer {
        flex: 1;
      }
      .deployed-count {
        margin-right: 12px;
        opacity: 0.85;
        font-size: 13px;
      }
      .content {
        flex: 1 1 auto;
        overflow-y: auto;
        padding: 24px;
      }
      .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100%;
        text-align: center;
        color: #555;
      }
      .empty-icon {
        font-size: 64px;
        width: 64px;
        height: 64px;
        margin-bottom: 12px;
        opacity: 0.5;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 16px;
      }
      .def-card {
        display: flex;
        flex-direction: column;
      }
      .meta-row {
        margin: 8px 0;
      }
      .updated {
        font-size: 12px;
        color: #777;
        margin: 4px 0 0;
      }
    `,
  ],
})
export class WorkflowDashboardComponent {
  @ViewChild("fileInput") fileInputRef?: ElementRef<HTMLInputElement>;

  constructor(
    readonly engine: WorkflowEngineService,
    private readonly router: Router,
    private readonly snackBar: MatSnackBar,
  ) {}

  get definitions() {
    return this.engine.definitions;
  }

  createNew(): void {
    const def = this.engine.createNew(`Untitled Process ${this.definitions().length + 1}`);
    this.router.navigate(["/modeler", def.id]);
  }

  open(def: WorkflowDefinition): void {
    this.router.navigate(["/modeler", def.id]);
  }

  duplicate(def: WorkflowDefinition): void {
    this.engine.duplicate(def.id);
    this.snackBar.open(`Duplicated "${def.name}"`, "Dismiss", { duration: 2500 });
  }

  remove(def: WorkflowDefinition): void {
    this.engine.remove(def.id);
    this.snackBar.open(`Deleted "${def.name}"`, "Dismiss", { duration: 2500 });
  }

  onImport(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const xml = reader.result as string;
      const processId = extractProcessId(xml) ?? `Process_${Date.now()}`;
      const name = file.name.replace(/\.(bpmn|xml)$/i, "");
      const def = this.engine.importXml(name, xml, processId);
      this.router.navigate(["/modeler", def.id]);
    };
    reader.onerror = () => {
      this.snackBar.open("Could not read the selected file", "Dismiss", { duration: 3000 });
    };
    reader.readAsText(file);
    input.value = "";
  }
}

function extractProcessId(xml: string): string | null {
  const match = xml.match(/<bpmn:process[^>]*\sid="([^"]+)"/) ?? xml.match(/<process[^>]*\sid="([^"]+)"/);
  return match?.[1] ?? null;
}
