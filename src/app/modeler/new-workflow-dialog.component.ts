import { Component, Inject } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatDialogModule, MAT_DIALOG_DATA } from "@angular/material/dialog";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatSelectModule } from "@angular/material/select";
import type { CatalogServiceOption } from "../core/services/custom-workflow.service";

/** One catalog service and what already exists for it. */
export interface NewWorkflowServiceChoice {
  service: CatalogServiceOption;
  /**
   * A DRAFT already covers this service. Only one DRAFT is allowed, so the entry
   * is shown disabled — the honest move is to open that draft from the server,
   * not start a second one.
   */
  draftInProgress: boolean;
  /**
   * The live package key, when the service already has a PUBLISHED package. The
   * service stays selectable: the new package becomes the next version of this
   * key, and the live one keeps serving until the new version is published.
   */
  publishedKey: string | null;
}

export interface NewWorkflowDialogData {
  services: NewWorkflowServiceChoice[];
}

/**
 * File > New File > Package: pick the catalog service the new package is for.
 * The three artifacts (BPMN, DMN, Form) are created automatically and named after
 * the service, so this is the only choice the author has to make up front.
 *
 * <p>A service is offered even when it is already live: versioning means a new
 * package supersedes the published one on publish, without taking the service out
 * of service first — so "New Package" is the start of the next version, warned
 * about rather than blocked. Only a service with an in-progress DRAFT is disabled
 * (one draft per service; continue that one from the server instead). The dialog
 * does no HTTP: the caller fetches the lists first, so a failed read never opens a
 * window. Returns the chosen {@link CatalogServiceOption}, or null when
 * dismissed.</p>
 */
@Component({
  selector: "app-new-workflow-dialog",
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule],
  template: `
    <div class="new-workflow">
      <mat-icon class="new-workflow__icon">dynamic_feed</mat-icon>
      <h1 mat-dialog-title>New Package</h1>
      <div mat-dialog-content>
        <p class="new-workflow__intro">
          Choose the service this package is for. You'll get a BPMN process, a decision
          table and a form, all named after it and saved together as one package.
        </p>
        @if (data.services.length) {
          <mat-form-field appearance="outline" class="new-workflow__select">
            <mat-label>Catalog service ({{ data.services.length }})</mat-label>
            <mat-select [(value)]="selectedServiceId">
              @for (choice of data.services; track choice.service.id) {
                <mat-option [value]="choice.service.id" [disabled]="choice.draftInProgress">
                  {{ choice.service.name }}
                  @if (choice.draftInProgress) {
                    <span class="new-workflow__taken">— draft in progress; open it from the server</span>
                  } @else if (choice.publishedKey) {
                    <span class="new-workflow__taken">— live; starts the next version</span>
                  }
                </mat-option>
              }
            </mat-select>
          </mat-form-field>
          @if (selectedEntry()?.publishedKey; as key) {
            <p class="new-workflow__note">
              <mat-icon class="new-workflow__note-icon">info</mat-icon>
              <span>
                This service is already live (<code>{{ key }}</code>). Your package starts as a
                new draft version — the live workflow keeps serving until you publish it.
              </span>
            </p>
          }
        } @else {
          <p class="new-workflow__empty">
            No catalog services exist yet. Create one in ServiceFlow first, then start a
            package for it.
          </p>
        }
      </div>
      <div mat-dialog-actions align="end">
        <button mat-stroked-button [mat-dialog-close]="null">Cancel</button>
        <button
          mat-flat-button
          color="primary"
          [disabled]="!selectedChoice()"
          [mat-dialog-close]="selectedChoice()"
        >
          <mat-icon>add</mat-icon>
          Create Package
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .new-workflow {
        padding: 8px 8px 0;
      }
      .new-workflow__icon {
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
      .new-workflow__intro {
        color: #55606e;
        line-height: 1.5;
        margin: 0 0 12px;
      }
      .new-workflow__select {
        width: 100%;
      }
      .new-workflow__taken {
        color: #9aa4b2;
        font-size: 12px;
      }
      .new-workflow__note {
        display: flex;
        gap: 8px;
        align-items: flex-start;
        color: #6d4c00;
        background: #fff8e1;
        border-radius: 6px;
        padding: 10px 12px;
        margin: 0 0 4px;
        font-size: 13px;
        line-height: 1.5;
      }
      .new-workflow__note-icon {
        font-size: 18px;
        height: 18px;
        width: 18px;
        flex: none;
        margin-top: 1px;
      }
      .new-workflow__note code {
        font-size: 12px;
        background: rgba(0, 0, 0, 0.06);
        padding: 0 4px;
        border-radius: 3px;
      }
      .new-workflow__empty {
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
export class NewWorkflowDialogComponent {
  selectedServiceId: string | null = null;

  constructor(@Inject(MAT_DIALOG_DATA) public data: NewWorkflowDialogData) {}

  /** The chosen service's full entry, or null while nothing is selected. */
  selectedEntry(): NewWorkflowServiceChoice | null {
    const id = this.selectedServiceId;
    if (!id) return null;
    return this.data.services.find((candidate) => candidate.service.id === id) ?? null;
  }

  /** The chosen service, or null while nothing (or a blocked one) is selected. */
  selectedChoice(): CatalogServiceOption | null {
    const entry = this.selectedEntry();
    return entry && !entry.draftInProgress ? entry.service : null;
  }
}
