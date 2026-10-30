import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { CommonModule } from "@angular/common";

/**
 * The Form Definition header bar: the row Camunda Modeler puts above its form
 * editor, carrying the form's own title plus the preview toggle that frames the
 * editor.
 *
 * <p>The title is a plain input bound one-way, matching the toolbar's name
 * field: the session owns the name, this bar edits it. It lives here rather
 * than in the toolbar because form-js occupies the full canvas width with no
 * room for chrome of its own.</p>
 *
 * <p>This bar deliberately does *not* carry a "Form Definition" caption. That
 * caption used to sit here at the far top-left, which put the editor's name
 * nowhere near the thing it names; the parent template now renders it as a
 * section header directly above the form-js drop area instead (see
 * `.form-canvas-header` in `bpmn-modeler-page.component.ts`).</p>
 */
@Component({
  selector: "app-form-header",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <div class="form-header">
      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="form-header__title"
      >
        <mat-label>Form title</mat-label>
        <input
          matInput
          [ngModel]="name"
          (ngModelChange)="nameChange.emit($event)"
          placeholder="Untitled Form"
        />
      </mat-form-field>

      <div class="form-header__meta" *ngIf="formKey || version">
        <span class="form-header__chip" *ngIf="formKey">Form key: <strong>{{ formKey }}</strong></span>
        <span class="form-header__chip" *ngIf="version">Version: <strong>v{{ version }}</strong></span>
        <a *ngIf="formKey" class="form-header__link" [href]="'/apply?formKey=' + formKey" target="_blank" rel="noopener">Preview on /apply</a>
      </div>

      <span class="form-header__spacer"></span>

      <button
        mat-button
        color="primary"
        class="form-header__toggle"
        [class.active]="previewVisible"
        [matTooltip]="
          previewVisible
            ? 'Hide the form preview'
            : 'Show the form preview beside the editor'
        "
        (click)="togglePreview.emit()"
      >
        <mat-icon>{{ previewVisible ? "visibility" : "visibility_off" }}</mat-icon>
        Preview
      </button>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        flex: 0 0 auto;
      }
      .form-header {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 48px;
        padding: 0 8px 0 12px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.12);
        background: #fafafa;
      }
      .form-header__icon {
        font-size: 19px;
        width: 19px;
        height: 19px;
        color: rgba(0, 0, 0, 0.45);
      }
      .form-header__title {
        width: 260px;
        margin-top: 14px;
        margin-left: 0;
      }
      .form-header__meta {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-left: 12px;
      }
      .form-header__chip {
        font-size: 12px;
        color: rgba(0, 0, 0, 0.7);
      }
      .form-header__link {
        font-size: 12px;
        color: #3f51b5;
        text-decoration: none;
      }
      .form-header__link:hover {
        text-decoration: underline;
      }
      .form-header__spacer {
        flex: 1;
      }
      .form-header__toggle {
        font-size: 12px;
      }
      .form-header__toggle ::ng-deep .mat-mdc-button-touch-target {
        height: 40px;
      }
      .form-header__toggle ::ng-deep .mdc-button__label {
        gap: 6px;
      }
      .form-header__toggle.active {
        background: rgba(63, 81, 181, 0.12);
      }
    `,
  ],
})
export class FormHeaderComponent {
  /** The form document's title; edits flow straight back to the session. */
  @Input() name = "";

  /** Whether the preview pane is docked beside the editor's canvas. */
  @Input() previewVisible = true;

  @Input() formKey: string | null | undefined;
  @Input() version: number | null | undefined;

  @Output() nameChange = new EventEmitter<string>();
  @Output() togglePreview = new EventEmitter<void>();
}