import { Component, Inject } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatDialogModule, MAT_DIALOG_DATA } from "@angular/material/dialog";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatSelectModule } from "@angular/material/select";
import type { ProcessModelPackage } from "../core/services/custom-workflow.service";

export interface OpenPackageDialogData {
  packages: ProcessModelPackage[];
}

/**
 * File > Open Package from Server…: pick an existing package (Process Model) to
 * reopen in the editor. The caller fetches the list first, so a failed read
 * never opens a window and this dialog stays a pure choice.
 *
 * <p>Both a DRAFT and a PUBLISHED package are offered, because either can be
 * edited — the difference is only what the next save does: a DRAFT is updated in
 * place, a PUBLISHED one is forked into a new DRAFT at the next version (which is
 * what the notice under the list explains). Returns the chosen
 * {@link ProcessModelPackage}, or null when dismissed.</p>
 */
@Component({
  selector: "app-open-package-dialog",
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule],
  template: `
    <div class="open-package">
      <mat-icon class="open-package__icon">cloud_download</mat-icon>
      <h1 mat-dialog-title>Open Package from Server</h1>
      <div mat-dialog-content>
        <p class="open-package__intro">
          Pick a package to reopen. Its process, decision table and form come back as editable
          tabs, and Save writes the same package.
        </p>
        @if (packages.length) {
          <mat-form-field appearance="outline" class="open-package__select">
            <mat-label>Package ({{ packages.length }})</mat-label>
            <mat-select [(value)]="selectedId">
              @for (pkg of packages; track pkg.id) {
                <mat-option [value]="pkg.id">
                  {{ pkg.packageKey }}
                  <span class="open-package__meta">
                    v{{ pkg.version }} · {{ pkg.status.toLowerCase() }}
                  </span>
                </mat-option>
              }
            </mat-select>
          </mat-form-field>
          <p class="open-package__note">
            A PUBLISHED package is edited as a new draft version, so the live one keeps serving
            until the new version is published.
          </p>
        } @else {
          <p class="open-package__empty">
            No packages exist on the server yet. Create one with File → New File → Package.
          </p>
        }
      </div>
      <div mat-dialog-actions align="end">
        <button mat-stroked-button [mat-dialog-close]="null">Cancel</button>
        <button
          mat-flat-button
          color="primary"
          [disabled]="!selectedPackage()"
          [mat-dialog-close]="selectedPackage()"
        >
          <mat-icon>edit_document</mat-icon>
          Open Package
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .open-package {
        padding: 8px 8px 0;
      }
      .open-package__icon {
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
      .open-package__intro {
        color: #55606e;
        line-height: 1.5;
        margin: 0 0 12px;
      }
      .open-package__select {
        width: 100%;
      }
      .open-package__meta {
        color: #9aa4b2;
        font-size: 12px;
      }
      .open-package__note {
        color: #55606e;
        background: #f6f7f9;
        border-radius: 6px;
        padding: 10px 12px;
        margin: 0 0 4px;
        font-size: 13px;
        line-height: 1.5;
      }
      .open-package__empty {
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
export class OpenPackageDialogComponent {
  selectedId: number | null = null;

  readonly packages: ProcessModelPackage[];

  constructor(@Inject(MAT_DIALOG_DATA) public data: OpenPackageDialogData) {
    // Most useful first: a live workflow before the draft that will replace it,
    // and within a key the newest version first, since that is the one worth
    // reopening.
    this.packages = [...data.packages].sort((a, b) => {
      if (a.packageKey !== b.packageKey) return a.packageKey.localeCompare(b.packageKey);
      if (a.status !== b.status) return a.status === "PUBLISHED" ? -1 : 1;
      return b.version - a.version;
    });
    this.selectedId = this.packages[0]?.id ?? null;
  }

  /** The chosen package, or null when nothing is selected. */
  selectedPackage(): ProcessModelPackage | null {
    return this.packages.find((pkg) => pkg.id === this.selectedId) ?? null;
  }
}
