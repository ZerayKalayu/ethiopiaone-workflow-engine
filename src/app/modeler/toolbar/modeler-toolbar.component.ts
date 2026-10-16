import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatMenuModule } from "@angular/material/menu";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { MatToolbarModule } from "@angular/material/toolbar";
import { MatTooltipModule } from "@angular/material/tooltip";

/**
 * The modeler's document-lifecycle toolbar.
 *
 * <p>Two lifecycle verbs, one status chip, and the utilities - deliberately no
 * more. The five labels that used to overlap ("Save", "Save Draft", "Publish",
 * "Deploy Process Model", "Deploy to the Engine") collapse onto:</p>
 *
 * <ul>
 *   <li><b>Save</b> - the bound session's server draft, or the local file for an
 *       unbound document. Secondary, with the secondary file actions in the
 *       overflow menu.</li>
 *   <li><b>Publish</b> - validate and make the process model live. The only
 *       primary/accent action.</li>
 *   <li><b>Status chip</b> - which service the workflow belongs to and where it
 *       stands (UNSAVED / DRAFT / PUBLISHED), with a dirty marker that is visible
 *       without hovering.</li>
 * </ul>
 *
 * <p>The raw engine deploy survives only as the unbound "Deploy (test)" inside
 * the overflow menu; it is hidden once a session is bound, where Publish is the
 * sanctioned release.</p>
 */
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
    MatProgressSpinnerModule,
    MatTooltipModule,
  ],
  template: `
    <mat-toolbar color="primary" class="toolbar">
      <button
        mat-icon-button
        matTooltip="Close diagram (back to start screen)"
        aria-label="Close diagram"
        (click)="back.emit()"
      >
        <mat-icon>arrow_back</mat-icon>
      </button>

      <mat-form-field appearance="outline" class="title-field" subscriptSizing="dynamic">
        <input
          matInput
          aria-label="Process name"
          [ngModel]="name"
          (ngModelChange)="nameChange.emit($event)"
          placeholder="Process name"
        />
      </mat-form-field>

      <span class="spacer"></span>

      <!--
        Lifecycle actions, in the one canonical order: [Save] [Publish] [chip].
        Only Publish is primary; Save is secondary so the eye lands on Publish,
        and the chip carries the state so nothing has to be hovered to be read.
      -->
      <button
        mat-stroked-button
        class="lifecycle-btn"
        [disabled]="workflowBusy"
        [matTooltip]="saveTooltip"
        (click)="save.emit()"
      >
        <mat-spinner
          class="lifecycle-spinner"
          *ngIf="workflowBusy && busyAction === 'save'"
          diameter="16"
        ></mat-spinner>
        <mat-icon *ngIf="!(workflowBusy && busyAction === 'save')">save</mat-icon>
        {{ workflowBusy && busyAction === "save" ? "Saving…" : "Save" }}
      </button>

      <button
        mat-raised-button
        color="accent"
        class="lifecycle-btn"
        [disabled]="publishDisabled"
        [matTooltip]="publishDisabled ? publishDisabledReason : 'Validate and make this process model live'"
        (click)="publishWorkflow.emit()"
      >
        <mat-spinner
          class="lifecycle-spinner"
          *ngIf="workflowBusy && busyAction === 'publish'"
          diameter="16"
        ></mat-spinner>
        <mat-icon *ngIf="!(workflowBusy && busyAction === 'publish')">publish</mat-icon>
        {{ workflowBusy && busyAction === "publish" ? "Publishing…" : "Publish" }}
      </button>

      <!--
        The status chip replaces the old "Not saved to the server yet" tooltip:
        the service (or file), where the package stands, and whether there are
        unsaved edits are all visible at a glance, no hover required.
      -->
      <span
        class="workflow-chip"
        [class.published]="workflowStatus === 'PUBLISHED'"
        [class.dirty]="workflowDirty"
        [attr.aria-label]="chipAria"
      >
        <mat-icon class="workflow-chip__icon">{{ bound ? "account_tree" : "description" }}</mat-icon>
        <span class="workflow-chip__name">{{ bound ? workflowServiceName : (fileName || name || "Untitled") }}</span>
        <span class="workflow-chip__version" *ngIf="version">{{ "v" + version }}</span>
        <span class="workflow-chip__status" *ngIf="bound">{{ workflowStatus }}</span>
        <span class="workflow-chip__dirty" *ngIf="workflowDirty">●</span>
      </span>

      <span class="divider"></span>

      <button mat-icon-button matTooltip="Undo" aria-label="Undo" (click)="undo.emit()">
        <mat-icon>undo</mat-icon>
      </button>
      <button mat-icon-button matTooltip="Redo" aria-label="Redo" (click)="redo.emit()">
        <mat-icon>redo</mat-icon>
      </button>

      <span class="divider"></span>

      <button
        mat-icon-button
        matTooltip="Zoom out"
        aria-label="Zoom out"
        (click)="zoomOut.emit()"
      >
        <mat-icon>zoom_out</mat-icon>
      </button>
      <button
        mat-icon-button
        matTooltip="Reset zoom"
        aria-label="Reset zoom"
        (click)="zoomReset.emit()"
      >
        <mat-icon>fit_screen</mat-icon>
      </button>
      <button mat-icon-button matTooltip="Zoom in" aria-label="Zoom in" (click)="zoomIn.emit()">
        <mat-icon>zoom_in</mat-icon>
      </button>

      <span class="divider"></span>

      <!--
        One Open button for all three kinds. Picking a file is a single decision,
        and the extension decides the editor.
      -->
      <button
        mat-icon-button
        matTooltip="Open file (BPMN, DMN or Form)"
        aria-label="Open file"
        (click)="openFile.emit()"
      >
        <mat-icon>folder_open</mat-icon>
      </button>

      <button
        mat-icon-button
        [matMenuTriggerFor]="exportMenu"
        matTooltip="Export"
        aria-label="Export"
      >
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

      <!--
        Overflow: the secondary file action, plus the raw engine deploy that is
        only offered for an unbound document - for a bound session, Publish is
        the sanctioned release and the raw deploy would bypass the package.
      -->
      <button
        mat-icon-button
        [matMenuTriggerFor]="overflowMenu"
        matTooltip="More actions"
        aria-label="More actions"
      >
        <mat-icon>more_vert</mat-icon>
      </button>
      <mat-menu #overflowMenu="matMenu">
        <button mat-menu-item (click)="saveAs.emit()">
          <mat-icon>save_as</mat-icon>
          Save as file…
        </button>
        <button
          mat-menu-item
          *ngIf="!bound"
          [disabled]="deployDisabled || workflowBusy"
          (click)="deployTest.emit()"
        >
          <mat-icon>rocket_launch</mat-icon>
          Deploy (test)
        </button>
      </mat-menu>

      <span class="divider"></span>

      <button
        mat-icon-button
        [class.active]="panelVisible"
        [matTooltip]="panelVisible ? 'Hide properties panel' : 'Show properties panel'"
        aria-label="Toggle properties panel"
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
      .spacer {
        flex: 1;
      }
      /*
        A spinner next to a label has to sit on the text baseline, so the icon
        slot is fixed and the spinner is nudged into it.
      */
      .lifecycle-btn ::ng-deep .mdc-button__label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .lifecycle-spinner {
        --mdc-circular-progress-active-indicator-color: currentColor;
      }
      .workflow-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.02em;
        padding: 3px 8px;
        margin: 0 4px;
        border-radius: 4px;
        white-space: nowrap;
        max-width: 320px;
        overflow: hidden;
        text-overflow: ellipsis;
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.28);
      }
      .workflow-chip__icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }
      .workflow-chip__name {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .workflow-chip__version {
        font-size: 10px;
        opacity: 0.7;
      }
      .workflow-chip__status {
        font-size: 10px;
        opacity: 0.85;
        border-left: 1px solid rgba(255, 255, 255, 0.35);
        padding-left: 6px;
      }
      .workflow-chip.published .workflow-chip__status {
        color: #a5d6a7;
        opacity: 1;
      }
      .workflow-chip__dirty {
        color: #ffd54f;
        font-size: 12px;
        line-height: 1;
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
  @Input() version = 1;

  /** True when the session is bound to a catalog service (File > New File > Package). */
  @Input() bound = false;
  /** The bound catalog service's name, shown in the status chip. */
  @Input() workflowServiceName = "";
  /** Effective state: UNSAVED / DRAFT / PUBLISHED (PUBLISHED reverts to DRAFT once edited). */
  @Input() workflowStatus = "";
  /** True while any open document has unsaved edits; drives the chip's dirty marker. */
  @Input() workflowDirty = false;
  /** True while a lifecycle action (save / publish / test deploy) is in flight. */
  @Input() workflowBusy = false;
  /** Which lifecycle action is in flight, so the spinner lands on the right button. */
  @Input() busyAction: "" | "save" | "publish" | "test-deploy" = "";
  /** True when Publish may not run (not a BPMN, busy, or blocking validation errors). */
  @Input() publishDisabled = false;
  /** Why Publish is disabled, shown in its accessible tooltip. */
  @Input() publishDisabledReason = "";
  /** True when the unbound raw deploy is blocked by validation errors. */
  @Input() deployDisabled = false;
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
  /** Save: the bound workflow's server draft, or the unbound document's file. */
  @Output() save = new EventEmitter<void>();
  /** Save as file… (the secondary file action, in the overflow menu). */
  @Output() saveAs = new EventEmitter<void>();
  /** Validate and make the process model live. */
  @Output() publishWorkflow = new EventEmitter<void>();
  /** Raw engine deploy for an unbound document, in the overflow menu. */
  @Output() deployTest = new EventEmitter<void>();
  @Output() togglePanel = new EventEmitter<void>();

  /** Save's tooltip, spelling out which of the two behaviors this session gets. */
  get saveTooltip(): string {
    return this.bound
      ? "Save this package's BPMN + DMN + Form as a server draft (Ctrl+S)"
      : "Save this document to its file (Ctrl+S)";
  }

  /** What a screen reader announces for the chip, since its state is visual. */
  get chipAria(): string {
    const subject = this.bound ? this.workflowServiceName : this.fileName || this.name;
    const state = this.bound ? `, status ${this.workflowStatus}` : "";
    const dirty = this.workflowDirty ? ", with unsaved changes" : "";
    return `${subject}${state}${dirty}`;
  }
}
