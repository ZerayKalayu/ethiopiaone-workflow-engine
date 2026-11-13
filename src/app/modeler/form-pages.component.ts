import { Component, EventEmitter, Input, Output, computed } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatCheckboxModule } from "@angular/material/checkbox";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { FormJsSchema } from "../models/form.model";
import { documentPages, FormPage } from "./form-schema-codec";
import { applyPageAction, FormPageAction, RenamePagePatch } from "./form-pages";

/**
 * The designer's wizard page navigator: a slim strip above the form-js canvas
 * in form mode, listing the form's pages and letting the author add, rename,
 * reorder and delete them (the Review & Submit page is managed by the app and is
 * not deletable here).
 *
 * <p>The component is purely presentational over the editor document handed in
 * via {@link schema}; every mutation is expressed as a {@link FormPageAction}
 * through {@link action}, and the host applies it and re-imports into the editor
 * (see {@code bpmn-modeler-page.component} -> {@code onFormPagesAction}).</p>
 */
@Component({
  selector: "app-form-pages",
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatInputModule],
  template: `
    <div class="form-pages">
      <div class="form-pages__list" role="list" aria-label="Form pages">
        @for (page of pages(); track page.key) {
          <div class="form-pages__item" [class.is-review]="page.review === true">
            <mat-icon class="form-pages__icon">description</mat-icon>
            @if (page.review === true) {
              <span class="form-pages__title">Review &amp; Submit</span>
            } @else {
              <input
                matInput
                class="form-pages__input"
                type="text"
                [ngModel]="page.title"
                (ngModelChange)="rename(page.key, $event)"
                aria-label="Page title"
              />
            }
            @if (page.review !== true) {
              <input
                matInput
                class="form-pages__meta"
                type="text"
                [ngModel]="page.titleAm ?? ''"
                placeholder="Amharic title"
                (ngModelChange)="patch(page.key, { titleAm: $event })"
                aria-label="Amharic page title"
              />
              <input
                matInput
                class="form-pages__meta"
                type="text"
                [ngModel]="page.description ?? ''"
                placeholder="Description"
                (ngModelChange)="patch(page.key, { description: $event })"
                aria-label="Page description"
              />
              <input
                matInput
                class="form-pages__meta"
                type="text"
                [ngModel]="page.visibleWhen ?? ''"
                placeholder="visibility (FEEL)"
                (ngModelChange)="patch(page.key, { visibleWhen: $event })"
                aria-label="Page visibility expression"
              />
              <mat-checkbox
                class="form-pages__review"
                [checked]="!!page.review"
                (change)="setReview(page.key, $event.checked)"
                [attr.aria-label]="'Mark ' + page.title + ' as the review page'"
              ></mat-checkbox>
            }
            <span class="form-pages__count">{{ page.fields.length }} field(s)</span>
            <button
              mat-icon-button
              type="button"
              class="form-pages__move"
              [disabled]="page.review === true"
              (click)="move(page.key, -1)"
              [attr.aria-label]="'Move page up: ' + page.title"
            >
              <mat-icon>arrow_upward</mat-icon>
            </button>
            <button
              mat-icon-button
              type="button"
              class="form-pages__move"
              [disabled]="page.review === true"
              (click)="move(page.key, 1)"
              [attr.aria-label]="'Move page down: ' + page.title"
            >
              <mat-icon>arrow_downward</mat-icon>
            </button>
            <button
              mat-icon-button
              type="button"
              class="form-pages__delete"
              [disabled]="page.review === true"
              (click)="remove(page.key)"
              [attr.aria-label]="'Delete page: ' + page.title"
            >
              <mat-icon>delete</mat-icon>
            </button>
          </div>
        }
      </div>
      <button mat-stroked-button type="button" class="form-pages__add" (click)="convert()">
        <mat-icon>alt_route</mat-icon>
        Convert to pages…
      </button>
      <button mat-stroked-button type="button" class="form-pages__add" (click)="add()">
        <mat-icon>add</mat-icon>
        Add page
      </button>
    </div>
  `,
  styles: [
    `
      :host {
        position: absolute;
        top: var(--form-canvas-header-h, 40px);
        left: var(--palette-w, 270px);
        right: calc(var(--settings-w, 300px) + var(--preview-slot-w, 34px));
        height: 48px;
        z-index: 5;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 12px;
        background: #fff;
        border-bottom: 1px solid rgba(0, 0, 0, 0.12);
      }
      .form-pages {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
      }
      .form-pages__list {
        display: flex;
        align-items: center;
        gap: 6px;
        flex: 1 1 auto;
        overflow-x: auto;
        min-height: 0;
      }
      .form-pages__item {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 4px 8px;
        border: 1px solid rgba(0, 0, 0, 0.18);
        border-radius: 14px;
        background: #fafafa;
        white-space: nowrap;
      }
      .form-pages__item.is-review {
        background: #eef0ff;
        border-color: #c7cbf5;
      }
      .form-pages__icon {
        width: 18px;
        height: 18px;
        color: rgba(0, 0, 0, 0.45);
      }
      .form-pages__input {
        width: 180px;
        font-size: 13px;
      }
      .form-pages__meta {
        width: 150px;
        font-size: 12px;
      }
      .form-pages__review {
        height: 24px;
      }
      .form-pages__title {
        font-size: 13px;
        font-weight: 600;
        color: #333;
      }
      .form-pages__count {
        font-size: 11px;
        color: rgba(0, 0, 0, 0.55);
      }
      .form-pages__move,
      .form-pages__delete {
        width: 28px;
        height: 28px;
      }
      .form-pages__add {
        flex: 0 0 auto;
        height: 36px;
        padding: 0 12px;
      }
    `,
  ],
})
export class FormPagesComponent {
  @Input() schema: FormJsSchema | null = null;

  @Output() action = new EventEmitter<FormPageAction>();

  readonly pages = computed<FormPage[]>(() => documentPages(this.schema));

  add(): void {
    this.action.emit({ type: "add-page", title: "New page" });
  }

  rename(key: string, title: string): void {
    const trimmed = title.trim();
    if (!trimmed) return;
    this.action.emit({ type: "rename-page", key, patch: { title: trimmed } });
  }

  /** Patches any subset of the page metadata (Amharic title / description / visibility / review). */
  patch(key: string, changes: RenamePagePatch): void {
    this.action.emit({ type: "rename-page", key, patch: changes });
  }

  setReview(key: string, checked: boolean): void {
    this.action.emit({ type: "rename-page", key, patch: { review: checked } });
  }

  move(key: string, direction: -1 | 1): void {
    this.action.emit({ type: "move-page", key, direction });
  }

  remove(key: string): void {
    this.action.emit({ type: "delete-page", key });
  }

  convert(): void {
    this.action.emit({ type: "convert-to-pages", pageSize: 3 });
  }
}
