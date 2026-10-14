import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";

/** One row of the strip. Identity and state only - the document stays in the session. */
export interface TabRow {
  id: string;
  kind: "bpmn" | "dmn" | "form";
  name: string;
  fileName: string;
  dirty: boolean;
  active: boolean;
}

const KIND_ICON: Record<TabRow["kind"], string> = {
  bpmn: "account_tree",
  dmn: "table_chart",
  form: "description",
};

const KIND_LABEL: Record<TabRow["kind"], string> = {
  bpmn: "BPMN diagram",
  dmn: "DMN decision table",
  form: "Form",
};

/**
 * The strip of open documents, above the canvas.
 *
 * <p>One chip per open document, in the order they were opened. The chip shows
 * what kind of model it is, its name, a dot when it has unsaved edits, and a
 * close button. Clicking a chip activates that tab; the close button closes just
 * that one and stops the click from also activating it, which is why it is a
 * separate target rather than a second click handler on the chip.</p>
 *
 * <p>The strip scrolls horizontally rather than wrapping or shrinking chips, so
 * the names stay readable no matter how many documents are open.</p>
 */
@Component({
  selector: "app-tab-strip",
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="tab-strip" role="tablist" aria-label="Open documents">
      <div
        class="tab"
        *ngFor="let tab of tabs; trackBy: trackById"
        role="tab"
        [attr.aria-selected]="tab.active"
        [class.tab--active]="tab.active"
        [class.tab--dirty]="tab.dirty"
        [attr.title]="tab.fileName || tab.name"
        (click)="activate.emit(tab.id)"
      >
        <mat-icon class="tab__kind">{{ iconFor(tab.kind) }}</mat-icon>
        <span class="tab__name">{{ tab.name }}</span>
        <span class="tab__dot" *ngIf="tab.dirty" matTooltip="Unsaved changes">•</span>
        <button
          mat-icon-button
          class="tab__close"
          [attr.aria-label]="'Close ' + tab.name"
          [matTooltip]="'Close ' + tab.name"
          (click)="onClose($event, tab)"
        >
          <mat-icon>close</mat-icon>
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .tab-strip {
        display: flex;
        align-items: stretch;
        gap: 2px;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: thin;
        background: #f5f5f5;
        border-bottom: 1px solid #e0e0e0;
        flex: 0 0 auto;
        min-height: 36px;
      }

      .tab-strip::-webkit-scrollbar {
        height: 6px;
      }
      .tab-strip::-webkit-scrollbar-thumb {
        background: #c7c7c7;
        border-radius: 3px;
      }

      .tab {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 0 6px 0 10px;
        min-width: 0;
        max-width: 220px;
        cursor: pointer;
        border-right: 1px solid #e0e0e0;
        background: #ececec;
        color: #5f6368;
        font-size: 12.5px;
        user-select: none;
      }

      .tab:hover {
        background: #e4e4e4;
      }

      .tab--active {
        background: #ffffff;
        color: #1f1f1f;
        /* The active tab reads as connected to the canvas below it. */
        box-shadow: inset 0 -2px 0 0 #1976d2;
      }

      .tab__kind {
        font-size: 17px;
        width: 17px;
        height: 17px;
        flex: 0 0 auto;
      }

      .tab__name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .tab__dot {
        color: #1976d2;
        font-size: 15px;
        line-height: 1;
        flex: 0 0 auto;
      }

      .tab__close {
        width: 22px;
        height: 22px;
        line-height: 22px;
        flex: 0 0 auto;
        opacity: 0;
      }

      .tab__close mat-icon {
        font-size: 15px;
        width: 15px;
        height: 15px;
      }

      /* Hovering the chip is the only hover a chip has, so that is when the
         close button appears - an always-visible x on every chip is noise. */
      .tab:hover .tab__close,
      .tab--active .tab__close {
        opacity: 1;
      }
    `,
  ],
})
export class TabStripComponent {
  @Input() tabs: TabRow[] = [];

  @Output() activate = new EventEmitter<string>();
  @Output() close = new EventEmitter<string>();

  trackById(_index: number, tab: TabRow): string {
    return tab.id;
  }

  iconFor(kind: TabRow["kind"]): string {
    return KIND_ICON[kind];
  }

  labelFor(kind: TabRow["kind"]): string {
    return KIND_LABEL[kind];
  }

  /**
   * Closing must not also activate: the close button sits inside the chip, so the
   * click would otherwise bubble to the chip and reopen a tab the user just
   * closed (or reopen the one that took its place).
   */
  onClose(event: MouseEvent, tab: TabRow): void {
    event.stopPropagation();
    event.preventDefault();
    this.close.emit(tab.id);
  }
}