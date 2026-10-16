import { Component, Inject } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatDialogModule, MAT_DIALOG_DATA } from "@angular/material/dialog";
import { MatIconModule } from "@angular/material/icon";

/** What the user chose in the close-with-unsaved-changes prompt. */
export type CloseChoice = "save" | "discard" | "cancel";

export interface DiscardChangesDialogData {
  /** The document's name, shown in the prompt the way a desktop modeler does. */
  name: string;
}

/**
 * The prompt shown when closing a document that has unsaved edits, matching
 * Camunda Modeler's shape: Save · Don't Save · Cancel.
 *
 * <p>It is deliberately a real dialog rather than `window.confirm` so the three
 * choices are equal buttons rather than OK/Cancel with a hidden meaning, and so
 * "Save" is offered - a browser confirm can only discard or abort.</p>
 *
 * <p>Returns the chosen {@link CloseChoice}; dismissing the dialog (Esc, backdrop)
 * resolves to `null`, which the caller treats as Cancel so no work is lost by
 * accident.</p>
 */
@Component({
  selector: "app-discard-changes-dialog",
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <div class="discard-changes">
      <mat-icon class="discard-changes__icon">save</mat-icon>
      <h1 mat-dialog-title>Save Changes</h1>
      <div mat-dialog-content>
        <p class="discard-changes__message">
          Do you want to save the changes made to
          <strong>"{{ data.name }}"</strong> before closing?
        </p>
      </div>
      <div mat-dialog-actions align="end">
        <button mat-flat-button color="primary" [mat-dialog-close]="'save'">
          <mat-icon>save</mat-icon>
          Save
        </button>
        <button mat-stroked-button [mat-dialog-close]="'discard'">Don't Save</button>
        <button mat-button [mat-dialog-close]="'cancel'">Cancel</button>
      </div>
    </div>
  `,
  styles: [
    `
      .discard-changes {
        padding: 8px 8px 0;
      }
      .discard-changes__icon {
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
      .discard-changes__message {
        color: #55606e;
        line-height: 1.5;
        margin: 0 0 12px;
        text-align: center;
      }
      .discard-changes__message strong {
        color: #1f1f1f;
        word-break: break-word;
      }
    `,
  ],
})
export class DiscardChangesDialogComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: DiscardChangesDialogData) {}
}
