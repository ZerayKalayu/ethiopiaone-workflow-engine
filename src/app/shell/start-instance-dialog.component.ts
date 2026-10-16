import { CommonModule } from "@angular/common";
import { Component } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatDialogModule, MatDialogRef } from "@angular/material/dialog";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatTooltipModule } from "@angular/material/tooltip";

/** What Start hands back to the caller once the user presses Start. */
export interface StartInstanceForm {
  businessKey?: string;
  variables?: Record<string, unknown>;
}

/**
 * The "Start an instance" dialog behind the status bar's Start Instance control.
 *
 * <p>Both fields are optional: the engine treats a missing `variables` as `{}`,
 * so an empty dialog starts a bare instance. Variables are typed as JSON because
 * that is what reaches `POST /api/v1/custom-workflows/instances` verbatim -
 * the engine stores them as passed rather than interpreting them.</p>
 *
 * <p>Validation is refused before the request, not after: a stray `{` in the
 * editor is a typo, and the far better feedback is an inline message than a 400
 * round trip.</p>
 */
@Component({
  selector: "app-start-instance-dialog",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
  ],
  template: `
    <h2 mat-dialog-title>Start an instance</h2>

    <mat-dialog-content>
      <p class="hint">
        Runs one instance of the deployed definition. Both fields are optional.
      </p>

      <mat-form-field appearance="outline" class="wide">
        <mat-label>Business key</mat-label>
        <input
          matInput
          aria-label="Business key"
          [(ngModel)]="businessKey"
          placeholder="optional correlation id"
        />
        <mat-icon matPrefix>key</mat-icon>
        <mat-hint>Stored on the instance so later searches can find it.</mat-hint>
      </mat-form-field>

      <mat-form-field appearance="outline" class="wide">
        <mat-label>Variables (JSON object)</mat-label>
        <textarea
          matInput
          rows="6"
          aria-label="Starting variables as JSON"
          [(ngModel)]="variablesText"
          placeholder="{ }"
          spellcheck="false"
        ></textarea>
        <mat-hint>Sent as the starting variables. Leave empty for none.</mat-hint>
      </mat-form-field>

      <p class="error" *ngIf="error" role="alert">
        <mat-icon>error_outline</mat-icon>
        <span>{{ error }}</span>
      </p>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close type="button">Cancel</button>
      <button mat-flat-button color="accent" type="button" (click)="start()">
        <mat-icon>play_arrow</mat-icon>
        Start
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .hint {
        margin: 0 0 16px;
        font-size: 13px;
        color: #5c6470;
      }
      .wide {
        display: block;
        width: 100%;
      }
      textarea {
        font-family: "Roboto Mono", monospace;
        font-size: 13px;
        line-height: 1.5;
      }
      .error {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 0;
        font-size: 13px;
        color: #d32f2f;
      }
      .error mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
      }
      mat-dialog-actions button mat-icon {
        margin-right: 4px;
        font-size: 20px;
        width: 20px;
        height: 20px;
      }
    `,
  ],
})
export class StartInstanceDialogComponent {
  businessKey = "";
  variablesText = "";
  error = "";

  constructor(private readonly ref: MatDialogRef<StartInstanceDialogComponent, StartInstanceForm>) {}

  start(): void {
    const raw = this.variablesText.trim();
    let variables: Record<string, unknown> | undefined;

    if (raw !== "") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        this.error = "Variables are not valid JSON.";
        return;
      }
      if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
        this.error = "Variables must be a JSON object, like { \"order\": 42 }.";
        return;
      }
      variables = parsed as Record<string, unknown>;
    }

    this.error = "";
    const key = this.businessKey.trim();
    this.ref.close({ ...(key ? { businessKey: key } : {}), ...(variables ? { variables } : {}) });
  }
}
