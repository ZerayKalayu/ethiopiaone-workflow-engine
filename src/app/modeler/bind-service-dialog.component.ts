import { Component, Inject } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatDialogModule, MAT_DIALOG_DATA } from "@angular/material/dialog";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatSelectModule } from "@angular/material/select";
import type { CatalogServiceOption } from "../core/services/custom-workflow.service";

export interface BindServiceDialogData {
  packageKey: string;
  packageVersion: number;
  services: CatalogServiceOption[];
}

/**
 * The post-publish "Bind to service?" prompt (D5 / P4c): the package is live,
 * and this is the one step that makes it reachable from the citizen flow —
 * pointing a catalog service at it.
 *
 * <p>Deliberately skippable and never blocking: binding can happen later
 * (re-running the prompt, or POST /packages/{id}/service-binding by hand), so
 * the dialog only ever returns the chosen service id, or null when dismissed.
 * The dialog itself does no HTTP — the caller fetches the service list first,
 * which keeps a failed catalog read from even opening a window.</p>
 */
@Component({
  selector: "app-bind-service-dialog",
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule],
  template: `
    <div class="bind">
      <mat-icon class="bind__icon">hub</mat-icon>
      <h1 mat-dialog-title>Bind to a catalog service?</h1>
      <div mat-dialog-content>
        <p class="bind__intro">
          <strong>{{ data.packageKey }} v{{ data.packageVersion }}</strong> is published.
          Point a citizen-facing service at it so new applications run this process
          instead of the previously bound one.
        </p>
        @if (data.services.length; as count) {
          <mat-form-field appearance="outline" class="bind__select">
            <mat-label>Catalog service ({{ count }})</mat-label>
            <mat-select [(value)]="selectedServiceId">
              @for (service of data.services; track service.id) {
                <mat-option [value]="service.id">{{ service.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        } @else {
          <p class="bind__empty">
            No catalog services exist yet. Create one in ServiceFlow first, then bind it
            to this package later.
          </p>
        }
      </div>
      <div mat-dialog-actions align="end">
        <button mat-stroked-button [mat-dialog-close]="null">Skip</button>
        <button
          mat-flat-button
          color="primary"
          [disabled]="!selectedServiceId"
          [mat-dialog-close]="selectedServiceId"
        >
          <mat-icon>link</mat-icon>
          Bind
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .bind {
        padding: 8px 8px 0;
      }
      .bind__icon {
        font-size: 40px;
        height: 40px;
        width: 40px;
        color: #ffb74d;
        margin: 0 auto;
        display: block;
      }
      h1 {
        margin: 4px 0 8px;
        font-weight: 600;
        text-align: center;
        font-size: 18px;
      }
      .bind__intro {
        color: #55606e;
        line-height: 1.5;
        margin: 0 0 12px;
      }
      .bind__select {
        width: 100%;
      }
      .bind__empty {
        color: #55606e;
        background: #f6f7f9;
        border-radius: 6px;
        padding: 10px 12px;
        margin: 0 0 4px;
        font-size: 13px;
        line-height: 1.5;
      }
    `,
  ],
})
export class BindServiceDialogComponent {
  selectedServiceId: string | null = null;

  constructor(@Inject(MAT_DIALOG_DATA) public data: BindServiceDialogData) {}
}
