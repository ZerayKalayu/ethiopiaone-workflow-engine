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

/**
 * Docked bottom panel displaying the formatted XML of the active BPMN or DMN diagram.
 * Mirrors the Form JSON panel's layout and behavior: resizable height, size/line counts,
 * copy-to-clipboard, and close button.
 */
@Component({
  selector: "app-xml-panel",
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="xml">
      <div class="xml__header">
        <mat-icon class="xml__icon">code</mat-icon>
        <span class="xml__title">{{ title }}</span>
        <span class="xml__meta">
          {{ lineCount }} line{{ lineCount === 1 ? "" : "s" }}
          <span class="xml__meta-sep">·</span>
          {{ formattedSize }}
        </span>
        <span class="xml__spacer"></span>
        <span class="xml__note">This is what Save / Export / Deploy stores</span>
        <button
          mat-icon-button
          matTooltip="Copy XML"
          aria-label="Copy XML"
          (click)="copy()"
        >
          <mat-icon>{{ copied ? "check" : "content_copy" }}</mat-icon>
        </button>
        <button
          mat-icon-button
          matTooltip="Hide XML"
          matTooltipPosition="left"
          aria-label="Hide XML"
          (click)="close.emit()"
        >
          <mat-icon>expand_more</mat-icon>
        </button>
      </div>
      <pre class="xml__body">{{ xml }}</pre>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        min-height: 0;
      }
      .xml {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        background: #fbfbfd;
      }
      .xml__header {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 0 0 auto;
        height: 34px;
        padding: 0 4px 0 12px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.1);
        color: rgba(0, 0, 0, 0.78);
      }
      .xml__icon {
        font-size: 17px;
        width: 17px;
        height: 17px;
        opacity: 0.7;
      }
      .xml__title {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.02em;
      }
      .xml__meta,
      .xml__note {
        font-size: 11px;
        color: rgba(0, 0, 0, 0.5);
        white-space: nowrap;
      }
      .xml__meta-sep {
        margin: 0 4px;
      }
      .xml__spacer {
        flex: 1;
      }
      .xml__body {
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
export class XmlPanelComponent implements OnChanges, OnDestroy {
  @Input() xml = "";
  @Input() title = "XML";
  @Output() close = new EventEmitter<void>();

  lineCount = 0;
  formattedSize = "0 B";
  copied = false;
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnChanges(): void {
    if (!this.xml) {
      this.lineCount = 0;
      this.formattedSize = "0 B";
      return;
    }
    this.lineCount = this.xml.split("\n").length;
    const bytes = new Blob([this.xml]).size;
    this.formattedSize = bytes > 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
  }

  async copy(): Promise<void> {
    if (!this.xml) return;
    try {
      await navigator.clipboard.writeText(this.xml);
      this.copied = true;
      this.clearCopyTimer();
      this.copyTimer = setTimeout(() => {
        this.copied = false;
        this.copyTimer = null;
      }, 1500);
    } catch {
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
