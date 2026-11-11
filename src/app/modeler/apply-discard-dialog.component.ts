import { Component, Inject } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatDialogModule, MAT_DIALOG_DATA } from "@angular/material/dialog";
import { MatIconModule } from "@angular/material/icon";

/** What the user chose when leaving the source view with unapplied code edits. */
export type ApplyDiscardChoice = "apply" | "discard" | "cancel";

export interface ApplyDiscardDialogData {
  /** The document's name, shown in the prompt. */
  name: string;
  /** The view being left ("XML", "JSON", "source"). */
  view: string;
}

/**
 * Prompt shown when leaving the source view (XML/JSON) with unapplied edits.
 * Three equal buttons: Apply (push edits to the diagram and switch),
 * Discard (drop edits and switch), Cancel (stay in source view).
 */
@Component({
  selector: "app-apply-discard-dialog",
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <div class="apply-discard">
      <mat-icon class="apply-discard__icon">code</mat-icon>
      <h1 mat-dialog-title>Unapplied {{ data.view }} changes</h1>
      <div mat-dialog-content>
        <p class="apply-discard__message">
          You have edited the {{ data.view }} for
          <strong>"{{ data.name }}"</strong> but have not applied the changes.
          What would you like to do before switching back to the diagram?
        </p>
      </div>
      <div mat-dialog-actions align="end">
        <button
          mat-stroked-button
          color="primary"
          [mat-dialog-close]="'apply'"
        >
          <mat-icon>check_circle</mat-icon> Apply and switch
        </button>
        <button mat-stroked-button [mat-dialog-close]="'discard'">
          <mat-icon>delete</mat-icon> Discard and switch
        </button>
        <button mat-button [mat-dialog-close]="'cancel'">
          <mat-icon>cancel</mat-icon> Cancel
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .apply-discard {
        padding: 8px 8px 0;
      }
      .apply-discard__icon {
        font-size: 40px;
        height: 40px;
        width: 40px;
        color: #1976d2;
        margin: 0 auto;
        display: block;
      }
      h1 {
        margin: 4px 0 8px;
        font-weight: 600;
        text-align: center;
        font-size: 18px;
      }
      .apply-discard__message {
        color: #55606e;
        line-height: 1.5;
        margin: 0 0 12px;
        text-align: center;
      }
      .apply-discard__message strong {
        color: #1f1f1f;
        word-break: break-word;
      }
    `,
  ],
})
export class ApplyDiscardDialogComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: ApplyDiscardDialogData) {}
}
