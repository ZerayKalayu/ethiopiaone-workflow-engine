import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
// The renderer, deliberately not `@bpmn-io/form-js`: the umbrella re-exports the
// Playground, a demo app that roughly doubles the chunk. This is the same
// package form-js itself renders deployed citizen forms with, so the preview
// cannot drift from what an applicant actually sees.
import { Form } from "@bpmn-io/form-js-viewer";
import { FormJsSchema } from "../../models/form.model";

/** Coalesces the property-panel keystroke storm into a single re-render. */
const REIMPORT_DEBOUNCE_MS = 300;

/** What the viewer renders before any document is open: nothing at all. */
const EMPTY_FORM_SCHEMA = { type: "default", keyed: true, components: [] } as const;

/** The viewer state as handed to a `changed` listener. */
interface PreviewState {
  data?: Record<string, unknown>;
}

/**
 * The Form Preview: a live, interactive render of the form being designed,
 * docked between the form-js editor's canvas and its properties panel. The
 * reading order across the editor is
 * [Components | Form Definition | Preview Form | Form Settings]; this component
 * is the third of those, and the parent draws the vertical divider tab that
 * opens, closes and resizes it.
 *
 * <p>It draws with the form-js *viewer* - the same renderer the deployed form
 * uses - so what is previewed is what a citizen will get, not an approximation
 * of it.</p>
 *
 * <p>Two behaviours keep it in step with the editor without fighting it:</p>
 * <ul>
 *   <li>the incoming schema is fingerprinted, so a re-render happens only when
 *       the schema genuinely changed - editing the editor's properties panel
 *       therefore never wipes what was typed here;</li>
 *   <li>re-imports carry the current data across, so layout tweaks made in the
 *       editor preserve the values entered in the preview.</li>
 * </ul>
 *
 * <p>Like the other canvases it is constructed and driven outside the Angular
 * zone, otherwise every keystroke in a preview field triggers a change
 * detection pass over the whole modeler. The parent creates and destroys it
 * with `@if` on the preview signal, so closing the preview also disposes of
 * the viewer - a `@defer` `when` trigger could not, since a loaded defer block
 * is never unloaded.</p>
 */
@Component({
  selector: "app-form-preview",
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="preview">
      <div class="preview__header">
        <mat-icon class="preview__icon">visibility</mat-icon>
        <span class="preview__title">Form Preview</span>
        <span class="preview__spacer"></span>
        <button
          mat-icon-button
          class="preview__close"
          matTooltip="Close Form Preview"
          matTooltipPosition="left"
          aria-label="Close Form Preview"
          (click)="close.emit()"
        >
          <mat-icon>last_page</mat-icon>
        </button>
      </div>

      <div class="preview__body">
        <div #formEl class="preview__form"></div>
        <div class="preview__empty" *ngIf="empty">
          <mat-icon>web_asset</mat-icon>
          <span>Drop components onto the canvas to see them here.</span>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        /*
          The dock is a flex row (.preview-dock > .preview-pane), so this host is
          a flex item. Without an explicit grow/basis it falls back to
          "flex: 0 1 auto" and sizes to its CONTENT, which left the viewer
          rendering in ~189px of the dock's 400px while the pane reported 400.
          Filling the pane is the whole point of the dock's width signal.
        */
        flex: 1 1 auto;
        width: 100%;
        height: 100%;
        min-width: 0;
        min-height: 0;
        background: #fff;
      }
      .preview {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
      }
      .preview__header {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 0 0 auto;
        height: 40px;
        padding: 0 4px 0 12px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.12);
        background: #fafafa;
      }
      .preview__icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
        color: rgba(0, 0, 0, 0.45);
      }
      .preview__title {
        font-size: 13px;
        font-weight: 600;
      }
      .preview__spacer {
        flex: 1;
      }
      .preview__close {
        color: rgba(0, 0, 0, 0.6);
      }
      .preview__body {
        position: relative;
        flex: 1 1 auto;
        min-height: 0;
        overflow: auto;
        padding: 16px;
      }
      .preview__form {
        min-height: 100%;
      }
      .preview__empty {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 16px;
        text-align: center;
        color: rgba(0, 0, 0, 0.45);
        font-size: 12px;
        pointer-events: none;
      }
      .preview__empty mat-icon {
        width: 32px;
        height: 32px;
        font-size: 32px;
        opacity: 0.5;
      }
    `,
  ],
})
export class FormPreviewComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild("formEl", { static: true }) formEl!: ElementRef<HTMLDivElement>;

  /**
   * The editor document to render. Re-rendered only when it actually differs
   * from the last import, so an unchanged schema is a no-op even though the
   * host re-emits it on every editor change.
   */
  @Input() schema: FormJsSchema | null = null;

  /** True while the schema holds no data-bearing components worth rendering. */
  @Input() empty = true;

  /** Raised when the user collapses the preview. */
  @Output() close = new EventEmitter<void>();

  private readonly zone = inject(NgZone);
  private form: Form | null = null;
  private fingerprint = "";
  private reimportTimer: ReturnType<typeof setTimeout> | null = null;
  /** Latest viewer state, captured from `changed`; `data` is what survives. */
  private lastState: PreviewState | null = null;

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => this.create());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.form || !changes["schema"]) return;
    this.scheduleImport();
  }

  ngOnDestroy(): void {
    this.clearTimer();
    this.form?.destroy();
    this.form = null;
  }

  private create(): void {
    this.form = new Form({ container: this.formEl.nativeElement });
    this.form.on("changed", (state: unknown) => {
      this.lastState = state as PreviewState;
    });
    this.importNow();
  }

  private scheduleImport(): void {
    this.clearTimer();
    this.reimportTimer = setTimeout(() => {
      this.reimportTimer = null;
      this.zone.runOutsideAngular(() => this.importNow());
    }, REIMPORT_DEBOUNCE_MS);
  }

  private clearTimer(): void {
    if (this.reimportTimer === null) return;
    clearTimeout(this.reimportTimer);
    this.reimportTimer = null;
  }

  /**
   * Imports the schema, skipping the work when it is unchanged.
   *
   * <p>The current data is read off the last `changed` event and handed to
   * `importSchema` as the new initial data, which is what lets a field survive
   * being re-rendered after an edit elsewhere in the schema.</p>
   */
  private importNow(): void {
    const form = this.form;
    if (!form) return;

    const next = this.fingerprintOf(this.schema);
    if (next === this.fingerprint) return;
    this.fingerprint = next;

    form
      .importSchema(this.schema ?? EMPTY_FORM_SCHEMA, this.currentData())
      .catch((err: Error) => console.error("Failed to render the form preview", err));
  }

  /** Entered values, or undefined when the preview is still pristine. */
  private currentData(): Record<string, unknown> | undefined {
    const data = this.lastState?.data;
    return data && Object.keys(data).length > 0 ? data : undefined;
  }

  private fingerprintOf(schema: FormJsSchema | null): string {
    try {
      return JSON.stringify(schema ?? null);
    } catch {
      // A cyclic or otherwise unserialisable schema is treated as "changed"
      // every time, which costs a re-render but never a crash.
      return `unserialisable:${Math.random()}`;
    }
  }
}