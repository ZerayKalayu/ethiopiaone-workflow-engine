import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { FormJsSchema } from "../../models/form.model";
import { fieldKeys, toJsonSchema } from "../form-schema-codec";

/**
 * The JSON toggle's panel: the complete JSON Schema of the Form Definition.
 *
 * <p>It deliberately renders {@link toJsonSchema} - the exact same pure function
 * the deploy path uses to build `SaveFormRequest.schema`. Showing anything else
 * (the raw form-js layout document, a hand-rolled projection) would risk the
 * inspector and the thing that actually gets persisted drifting apart, and the
 * whole point of this panel is to show what will be saved.</p>
 */
@Component({
  selector: "app-form-json-panel",
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="json">
      <div class="json__header">
        <mat-icon class="json__icon">data_object</mat-icon>
        <span class="json__title">JSON Schema</span>
        <span class="json__meta">
          {{ fieldCount }} field{{ fieldCount === 1 ? "" : "s" }}
          <span class="json__meta-sep">·</span>
          {{ requiredCount }} required
        </span>
        <span class="json__spacer"></span>
        <span class="json__note">This is what Save draft / Publish stores</span>
        <button
          mat-icon-button
          matTooltip="Copy JSON Schema"
          aria-label="Copy JSON Schema"
          (click)="copy()"
        >
          <mat-icon>{{ copied ? "check" : "content_copy" }}</mat-icon>
        </button>
        <button
          mat-icon-button
          matTooltip="Hide JSON Schema"
          matTooltipPosition="left"
          aria-label="Hide JSON Schema"
          (click)="close.emit()"
        >
          <mat-icon>expand_more</mat-icon>
        </button>
      </div>
      <pre class="json__body">{{ pretty }}</pre>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        min-height: 0;
      }
      .json {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        background: #fbfbfd;
      }
      .json__header {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 0 0 auto;
        height: 34px;
        padding: 0 4px 0 12px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.1);
        color: rgba(0, 0, 0, 0.78);
      }
      .json__icon {
        font-size: 17px;
        width: 17px;
        height: 17px;
        opacity: 0.7;
      }
      .json__title {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.02em;
      }
      .json__meta,
      .json__note {
        font-size: 11px;
        color: rgba(0, 0, 0, 0.5);
        white-space: nowrap;
      }
      .json__meta-sep {
        margin: 0 4px;
      }
      .json__spacer {
        flex: 1;
      }
      .json__body {
        flex: 1 1 auto;
        min-height: 0;
        margin: 0;
        overflow: auto;
        padding: 12px 16px;
        font-family: "Roboto Mono", "Consolas", monospace;
        font-size: 12px;
        line-height: 1.55;
        color: #1f2430;
        white-space: pre;
        tab-size: 2;
      }
    `,
  ],
})
export class FormJsonPanelComponent implements OnChanges, OnDestroy {
  /** The form-js editor document being described. */
  @Input() formSchema: FormJsSchema | null = null;

  /** Raised when the panel is collapsed back into the toggle. */
  @Output() close = new EventEmitter<void>();

  pretty = "";
  fieldCount = 0;
  requiredCount = 0;
  copied = false;

  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Re-printed on every input. A form-js keystroke can arrive mid-word, but the
   * cost is one `toJsonSchema` pass over a document the deploy path already
   * walks, so there is nothing to debounce here.
   */
  ngOnChanges(): void {
    const json = toJsonSchema(this.formSchema ?? { components: [] });
    this.pretty = JSON.stringify(json, null, 2);
    this.fieldCount = fieldKeys(json).length;
    this.requiredCount = Array.isArray(json["required"]) ? json["required"].length : 0;
  }

  async copy(): Promise<void> {
    if (!this.pretty) return;
    try {
      await navigator.clipboard.writeText(this.pretty);
      this.copied = true;
      this.clearCopyTimer();
      this.copyTimer = setTimeout(() => {
        this.copied = false;
        this.copyTimer = null;
      }, 1500);
    } catch {
      // Clipboard access can be denied; the panel stays usable without it.
      this.copied = false;
    }
  }

  private clearCopyTimer(): void {
    if (this.copyTimer === null) return;
    clearTimeout(this.copyTimer);
    this.copyTimer = null;
  }

  ngOnDestroy(): void {
    this.clearCopyTimer();
  }
}