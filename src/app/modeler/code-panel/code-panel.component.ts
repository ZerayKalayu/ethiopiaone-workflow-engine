import {
  Component,
  Input,
  Output,
  EventEmitter,
  HostListener,
  inject,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { MatMenuModule } from "@angular/material/menu";
import { CodeEditorComponent, CodeLanguage } from "../code-editor/code-editor.component";
import type { CodeIssue } from "../code-import";

/** A file the user dropped or selected for import into a code panel. */
export interface ImportedFile {
  fileName: string;
  kind: "bpmn" | "dmn" | "form";
  text: string;
}

/**
 * Shared code panel for BPMN XML, DMN XML and Form JSON documents.
 *
 * Renders a CodeMirror 6 editor plus a toolbar (Apply / Revert / Format /
 * Copy / Download / Import from file + drag-drop), a status line and an error
 * list with line/column. It is presentational: the page owns the value,
 * baseline, issues and modified state, and handles Apply/Revert/Import by
 * calling the appropriate modeler (`modeler.importXML`,
 * `dmnModeler.importXML`, `formEditor.importSchema`).
 *
 * <p>Only one of the XML / JSON panels is visible at a time (form mode shows
 * JSON, BPMN/DMN mode shows XML), so a single panel component is reused for
 * all three document kinds.</p>
 */
@Component({
  selector: "app-code-panel",
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule, MatMenuModule, CodeEditorComponent],
  template: `
    <div class="code-panel" (drop)="onDrop($event)" (dragover)="onDragOver($event)" (dragleave)="onDragLeave()">
      <div class="code-panel__drop-zone" *ngIf="dragActive">Drop a .bpmn / .dmn / .xml / .json file here</div>

      <div class="code-panel__header">
        <mat-icon class="code-panel__icon">code</mat-icon>
        <span class="code-panel__title">{{ title }}</span>
        <span class="code-panel__spacer"></span>
        <button
          mat-icon-button
          [matMenuTriggerFor]="actionsMenu"
          matTooltip="More actions"
        >
          <mat-icon>more_vert</mat-icon>
        </button>
        <mat-menu #actionsMenu="matMenu">
          <button mat-menu-item (click)="onFormat()">
            <mat-icon>auto_fix_high</mat-icon> Format document
          </button>
          <button mat-menu-item (click)="onCopy()">
            <mat-icon>content_copy</mat-icon> Copy to clipboard
          </button>
          <button mat-menu-item (click)="onPaste()">
            <mat-icon>paste</mat-icon> Paste from clipboard
          </button>
          <button mat-menu-item (click)="onDownload()">
            <mat-icon>file_download</mat-icon> Download
          </button>
        </mat-menu>
      </div>

      <div class="code-panel__body">
        <app-code-editor
          #editor
          [language]="language"
          [value]="value"
          [readOnly]="readOnly"
          (valueChange)="onEditorValueChange($event)"
        ></app-code-editor>
      </div>

      <div class="code-panel__footer">
        <div class="code-panel__status" [class.code-panel--has-issues]="hasIssues" [class.code-panel--modified]="modified" [class.code-panel--readonly]="readOnly">
          {{ statusText }}{{ readOnly ? ' · Read-only' : '' }}
        </div>

        <div class="code-panel__actions">
          <button
            mat-stroked-button
            (click)="onRevert()"
            [disabled]="readOnly || !modified"
            matTooltip="Discard unapplied edits and reload the last applied document"
          >
            <mat-icon>undo</mat-icon> Revert
          </button>
          <button
            mat-stroked-button
            color="primary"
            (click)="onApply()"
            [disabled]="readOnly || !modified || hasIssues"
            [matTooltip]="
              readOnly
                ? 'This artifact is published and read-only; edits cannot be applied.'
                : hasIssues
                ? 'Fix the validation errors before applying'
                : !modified
                ? 'No unapplied changes'
                : 'Apply the document to the visual editor (Ctrl+Enter)'
            "
          >
            <mat-icon>check_circle</mat-icon> Apply
          </button>
          <button
            mat-icon-button
            (click)="onFormat()"
            matTooltip="Format the document"
          >
            <mat-icon>auto_fix_high</mat-icon>
          </button>
          <button
            mat-icon-button
            (click)="onCopy()"
            matTooltip="Copy to clipboard"
          >
            <mat-icon>content_copy</mat-icon>
          </button>
          <button
            mat-icon-button
            (click)="onDownload()"
            [disabled]="!value"
            matTooltip="Download the document"
          >
            <mat-icon>file_download</mat-icon>
          </button>
          <label
            class="code-panel__import"
            matTooltip="Import from file (.bpmn, .dmn, .xml, .json)"
          >
            <mat-icon>cloud_upload</mat-icon>
            <input type="file" #fileInput (change)="onFileSelected($event)" style="display: none;" />
          </label>
        </div>
      </div>

      <div class="code-panel__errors" *ngIf="issues.length">
        <div class="code-panel__error" *ngFor="let issue of issues">
          <span class="code-panel__error-loc">L{{ issue.line }}:C{{ issue.column }}</span>
          <span class="code-panel__error-msg">{{ issue.message }}</span>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        font-family: "Roboto Mono", "Consolas", monospace;
        font-size: 12px;
        overflow: hidden;
      }
      .code-panel {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
      }
      /* Drop zone overlay shown while a file is dragged over the panel. */
      .code-panel__drop-zone {
        position: absolute;
        inset: 0;
        z-index: 5;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        background: rgba(25, 118, 210, 0.12);
        border: 2px dashed #1976d2;
        color: #1976d2;
        font-weight: 600;
        pointer-events: none;
      }
      .code-panel__header {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.1);
        background: #fbfbfd;
        flex: 0 0 auto;
        min-height: 32px;
      }
      .code-panel__icon {
        color: #5f6368;
        font-size: 18px;
      }
      .code-panel__title {
        font-size: 12px;
        color: rgba(0, 0, 0, 0.87);
        flex: 1;
      }
      .code-panel__spacer {
        flex: 1;
      }
      .code-panel__body {
        flex: 1 1 auto;
        min-height: 0;
        overflow: hidden;
        background: #fff;
        position: relative;
      }
      .code-panel__body app-code-editor {
        height: 100%;
        display: block;
      }
      .code-panel__footer {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        border-top: 1px solid rgba(0, 0, 0, 0.1);
        background: #fbfbfd;
        flex: 0 0 auto;
        min-height: 32px;
      }
      .code-panel__status {
        font-size: 11px;
        white-space: nowrap;
        margin-left: 8px;
      }
      .code-panel__status.code-panel--has-issues {
        color: #d32f2f;
        font-weight: 600;
      }
      .code-panel__status.code-panel--modified {
        color: #f57c00;
        font-weight: 600;
      }
      .code-panel__status.code-panel--readonly {
        color: #616161;
        font-weight: 600;
      }
      .code-panel__actions {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-left: auto;
      }
      .code-panel__import {
        display: flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        padding: 2px 6px;
        border-radius: 4px;
        color: #1976d2;
      }
      .code-panel__import:hover {
        background: rgba(25, 118, 210, 0.1);
      }
      .code-panel__import mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }
      .code-panel__errors {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 6px 12px;
        background: #ffebee;
        border-top: 1px solid #ef9a9a;
        flex: 0 0 auto;
        max-height: 40vh;
        overflow-y: auto;
      }
      .code-panel__error {
        display: flex;
        gap: 8px;
        font-size: 11px;
        line-height: 1.4;
        color: #b71c1c;
      }
      .code-panel__error-loc {
        flex: 0 0 auto;
        font-weight: 600;
        color: #d32f2f;
        white-space: nowrap;
      }
      .code-panel__error-msg {
        flex: 1;
        word-break: break-word;
      }
    `,
  ],
})
export class CodePanelComponent {
  /** Panel title shown in the header. */
  @Input() title = "Code";
  /** Current document text. */
  @Input() value = "";
  /** Document kind: "bpmn", "dmn" or "form". */
  @Input() kind: "bpmn" | "dmn" | "form" = "bpmn";
  /** Language mode for the editor. */
  @Input() language: CodeLanguage = "xml";
  /** Validation issues to surface (line/column + message). */
  @Input() issues: CodeIssue[] = [];
  /** Whether the document has unapplied edits. */
  @Input() modified = false;
  /** Status line text, e.g. "Valid", "Errors (2)", "Modified, not applied". */
  @Input() statusText = "Valid";
  /** Whether the editor is read-only. */
  @Input() readOnly = false;
  /** Optional callback invoked when the user edits the document in the editor. */
  @Input() onUserEdit?: (value: string) => void;

  get hasIssues(): boolean {
    return this.issues.length > 0;
  }

  /** Emitted when the user edits the document. */
  readonly valueChange = new EventEmitter<string>();
  /** Emitted when the user requests Apply. */
  readonly apply = new EventEmitter<void>();
  /** Emitted when the user requests Revert. */
  readonly revert = new EventEmitter<void>();
  /** Emitted when the user requests Format. */
  readonly format = new EventEmitter<void>();
  /** Emitted when the user requests Copy. */
  readonly copy = new EventEmitter<void>();
  /** Emitted when the user requests Download. */
  readonly download = new EventEmitter<void>();
  /** Emitted when files are dropped or selected for import. */
  readonly importFiles = new EventEmitter<FileList>();
  /** Emitted when the panel should be closed. */
  readonly close = new EventEmitter<void>();

  dragActive = false;
  /** Close the panel when Escape is pressed (the page prompts if unapplied). */
  @HostListener("window:keydown.escape")
  onEscape(): void {
    this.close.emit();
  }

  /** Apply on Ctrl+Enter while the panel is focused. */
  @HostListener("window:keydown.control.enter")
  onCtrlEnter(): void {
    this.apply.emit();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragActive = true;
  }

  onDragLeave(): void {
    this.dragActive = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragActive = false;
    const files = event.dataTransfer?.files;
    if (files?.length) this.importFiles.emit(files);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    if (input?.files?.length) this.importFiles.emit(input.files);
    if (input) input.value = "";
  }

  onApply(): void {
    this.apply.emit();
  }

  /** Forward a user edit coming from the CodeMirror editor to the page. */
  onEditorValueChange(value: string): void {
    this.valueChange.emit(value);
    this.onUserEdit?.(value);
  }

  onRevert(): void {
    this.revert.emit();
  }

  onFormat(): void {
    this.format.emit();
  }

  onCopy(): void {
    this.copy.emit();
  }

  onPaste(): void {
    navigator.clipboard.readText().then((text: string) => {
      this.valueChange.emit(text);
      this.onUserEdit?.(text);
    }).catch(() => {
      // Clipboard access failed, silently ignore
    });
  }

  onDownload(): void {
    this.download.emit();
  }
}
