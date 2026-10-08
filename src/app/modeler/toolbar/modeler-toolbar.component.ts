import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatMenuModule } from "@angular/material/menu";
import { MatToolbarModule } from "@angular/material/toolbar";
import { MatTooltipModule } from "@angular/material/tooltip";
import { MatDividerModule } from "@angular/material/divider";

@Component({
  selector: "app-modeler-toolbar",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatTooltipModule,
  ],
  template: `
    <mat-toolbar color="primary" class="toolbar">
      <button mat-icon-button matTooltip="Close diagram (back to start screen)" (click)="back.emit()">
        <mat-icon>arrow_back</mat-icon>
      </button>

      <mat-form-field appearance="outline" class="title-field" subscriptSizing="dynamic">
        <input
          matInput
          [ngModel]="name"
          (ngModelChange)="nameChange.emit($event)"
          placeholder="Process name"
        />
      </mat-form-field>

      <span class="file-name" [matTooltip]="fileName" *ngIf="fileName">
        {{ fileName }}<span class="dirty-dot" *ngIf="dirty" matTooltip="Unsaved changes">•</span>
      </span>

      <span class="version" *ngIf="version">v{{ version }}</span>
      <span class="status" [class.deployed]="deployed">
        {{ deployed ? "Deployed" : "Not deployed" }}
      </span>

      <span class="spacer"></span>

      <button mat-icon-button matTooltip="Undo" (click)="undo.emit()">
        <mat-icon>undo</mat-icon>
      </button>
      <button mat-icon-button matTooltip="Redo" (click)="redo.emit()">
        <mat-icon>redo</mat-icon>
      </button>

      <span class="divider"></span>

      <button mat-icon-button matTooltip="Zoom out" (click)="zoomOut.emit()">
        <mat-icon>zoom_out</mat-icon>
      </button>
      <button mat-icon-button matTooltip="Reset zoom" (click)="zoomReset.emit()">
        <mat-icon>fit_screen</mat-icon>
      </button>
      <button mat-icon-button matTooltip="Zoom in" (click)="zoomIn.emit()">
        <mat-icon>zoom_in</mat-icon>
      </button>

      <span class="divider"></span>

      <!--
        One Open button for all three kinds. There used to be one here per
        format (BPMN, DMN), which is the same split the File menu just lost:
        picking a file is a single decision, and the extension decides the
        editor.
      -->
      <button mat-icon-button matTooltip="Open file (BPMN, DMN or Form)" (click)="openFile.emit()">
        <mat-icon>folder_open</mat-icon>
      </button>

      <button mat-icon-button [matMenuTriggerFor]="exportMenu" matTooltip="Export">
        <mat-icon>download</mat-icon>
      </button>
      <mat-menu #exportMenu="matMenu">
        <button mat-menu-item (click)="exportXml.emit()">
          <mat-icon>code</mat-icon>
          Export .bpmn (XML)
        </button>
        <button mat-menu-item (click)="exportSvg.emit()">
          <mat-icon>image</mat-icon>
          Export .svg
        </button>
        <button mat-menu-item (click)="exportDmnXml.emit()">
          <mat-icon>code</mat-icon>
          Export .dmn (XML)
        </button>
        <button mat-menu-item (click)="exportDmnSvg.emit()">
          <mat-icon>image</mat-icon>
          Export .dmn.svg
        </button>
      </mat-menu>

      <button mat-icon-button matTooltip="Save As…" (click)="saveAs.emit()">
        <mat-icon>save_as</mat-icon>
      </button>
      <button
        mat-stroked-button
        color="accent"
        matTooltip="Save (Ctrl+S)"
        (click)="save.emit()"
      >
        <mat-icon>save</mat-icon>
        Save
      </button>

      <button
        mat-raised-button
        color="accent"
        [disabled]="processModelDisabled || deploying"
        [matTooltip]="
          processModelDisabled
            ? 'Open the BPMN diagram to deploy the process model'
            : 'Create, validate and publish BPMN + DMN + Form as one package'
        "
        (click)="deployProcessModel.emit()"
      >
        <mat-icon>inventory_2</mat-icon>
        Deploy Process Model
      </button>

      <button
        mat-raised-button
        [disabled]="deployDisabled || deploying"
        [matTooltip]="
          deployDisabled ? 'Deploy blocked - fix the problems first' : 'Deploy to the engine'
        "
        (click)="deploy.emit()"
      >
        <mat-icon>rocket_launch</mat-icon>
        {{ deploying ? "Deploying…" : "Deploy" }}
      </button>

      <span class="divider"></span>

      <button
        mat-icon-button
        [class.active]="panelVisible"
        [matTooltip]="panelVisible ? 'Hide properties panel' : 'Show properties panel'"
        (click)="togglePanel.emit()"
      >
        <mat-icon>settings</mat-icon>
      </button>
    </mat-toolbar>
  `,
  styles: [
    `
      .toolbar {
        display: flex;
        gap: 4px;
        flex: 0 0 auto;
      }
      .title-field {
        width: 220px;
        margin-top: 14px;
        margin-left: 4px;
      }
      .title-field input {
        color: #fff;
      }
      ::ng-deep .title-field .mat-mdc-text-field-wrapper {
        background: rgba(255, 255, 255, 0.12);
      }
      .file-name {
        font-size: 12px;
        opacity: 0.75;
        margin-left: 12px;
        max-width: 220px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dirty-dot {
        color: #ffd54f;
        font-weight: 700;
        margin-left: 2px;
      }
      .version {
        font-size: 12px;
        opacity: 0.8;
        margin-left: 8px;
        white-space: nowrap;
      }
      .status {
        margin-left: 10px;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        padding: 2px 8px;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.18);
        white-space: nowrap;
      }
      .status.deployed {
        background: #2e7d32;
      }
      .spacer {
        flex: 1;
      }
      .divider {
        width: 1px;
        height: 24px;
        background: rgba(255, 255, 255, 0.25);
        margin: 0 6px;
      }
      .active {
        background: rgba(255, 255, 255, 0.18);
      }
    `,
  ],
})
export class ModelerToolbarComponent {
  @Input() name = "";
  @Input() fileName = "";
  @Input() dirty = false;
  @Input() version = 1;
  @Input() deployed = false;
  @Input() deployDisabled = false;
  @Input() deploying = false;
  /** True unless a BPMN diagram is open and no deployment is already running. */
  @Input() processModelDisabled = false;
  @Input() panelVisible = true;

  @Output() nameChange = new EventEmitter<string>();
  @Output() back = new EventEmitter<void>();
  @Output() undo = new EventEmitter<void>();
  @Output() redo = new EventEmitter<void>();
  @Output() zoomIn = new EventEmitter<void>();
  @Output() zoomOut = new EventEmitter<void>();
  @Output() zoomReset = new EventEmitter<void>();
  @Output() openFile = new EventEmitter<void>();
  @Output() exportXml = new EventEmitter<void>();
  @Output() exportSvg = new EventEmitter<void>();
  @Output() exportDmnXml = new EventEmitter<void>();
  @Output() exportDmnSvg = new EventEmitter<void>();
  @Output() save = new EventEmitter<void>();
  @Output() saveAs = new EventEmitter<void>();
  @Output() deploy = new EventEmitter<void>();
  /** One-click create → validate → publish of the whole Process Model. */
  @Output() deployProcessModel = new EventEmitter<void>();
  @Output() togglePanel = new EventEmitter<void>();
}