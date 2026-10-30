import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { CdkDragDrop, DragDropModule } from "@angular/cdk/drag-drop";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatMenuModule } from "@angular/material/menu";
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
  dmn: "DMN diagram",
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
 *
 * <p>Chips can be dragged left/right to reorder them, the way Camunda Modeler's
 * tabs work. The drag is owned by the CDK drop list; this component only reports
 * the resulting indices and lets the session (the single source of truth for tab
 * order) apply them, so the order survives the strip re-rendering.</p>
 */
@Component({
  selector: "app-tab-strip",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DragDropModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
  ],
  template: `
    <div
      class="tab-strip"
      role="tablist"
      aria-label="Open documents"
      cdkDropList
      cdkDropListOrientation="horizontal"
      (cdkDropListDropped)="onDrop($event)"
    >
      <div
        class="tab"
        *ngFor="let tab of tabs; trackBy: trackById"
        cdkDrag
        [cdkDragData]="tab"
        role="tab"
        [attr.aria-selected]="tab.active"
        [class.tab--active]="tab.active"
        [class.tab--dirty]="tab.dirty"
        [attr.title]="tab.fileName || tab.name"
        (click)="activate.emit(tab.id)"
      >
        <mat-icon class="tab__kind">{{ iconFor(tab.kind) }}</mat-icon>
        <span
          class="tab__name"
          *ngIf="editingId !== tab.id"
          (dblclick)="startRename(tab, $event)"
        >{{ tab.name }}</span>
        <input
          *ngIf="editingId === tab.id"
          class="tab__name-input"
          [(ngModel)]="draftName"
          (keydown)="onRenameKey($event, tab)"
          (blur)="commitRename(tab)"
          autofocus
        />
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

      <!--
        The "+" that opens the New menu, the way Camunda Modeler's tab bar does.
        It sits just after the last tab (not pinned to the far right), so it
        travels with the strip and reads as "add another here". It is not a
        cdkDrag item, so CDK ignores it when computing drop positions.
      -->
      <button
        mat-icon-button
        class="tab__add"
        [matMenuTriggerFor]="newTabMenu"
        matTooltip="Create new..."
        aria-label="Create new"
      >
        <mat-icon>add</mat-icon>
      </button>
      <mat-menu #newTabMenu="matMenu">
        <button mat-menu-item (click)="create.emit('bpmn')">
          <mat-icon>{{ iconFor("bpmn") }}</mat-icon>
          <span>{{ labelFor("bpmn") }}</span>
        </button>
        <button mat-menu-item (click)="create.emit('dmn')">
          <mat-icon>{{ iconFor("dmn") }}</mat-icon>
          <span>{{ labelFor("dmn") }}</span>
        </button>
        <button mat-menu-item (click)="create.emit('form')">
          <mat-icon>{{ iconFor("form") }}</mat-icon>
          <span>{{ labelFor("form") }}</span>
        </button>
      </mat-menu>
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

      /* The "+" is chrome, not a tab: it sits just after the last tab and
         scrolls with the strip, matching Camunda Modeler's tab bar. */
      .tab__add {
        align-self: center;
        flex: 0 0 auto;
        margin: 0 4px;
        width: 28px;
        height: 28px;
        padding: 0;
        line-height: 28px;
        color: #5f6368;
      }

      .tab__add mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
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
      .tab__name-input {
        border: none;
        outline: none;
        background: #fff;
        font: inherit;
        color: inherit;
        padding: 0 2px;
        min-width: 60px;
        max-width: 160px;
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

      /* Drag-to-reorder. The preview is the chip lifted out under the cursor;
         the placeholder is the gap it leaves behind. CDK animates the other
         chips sliding into place. */
      .tab.cdk-drag-preview {
        box-sizing: border-box;
        border-radius: 3px;
        background: #ffffff;
        color: #1f1f1f;
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
        opacity: 0.95;
      }

      .tab.cdk-drag-placeholder {
        opacity: 0.3;
        background: #d0d0d0;
      }

      .tab-strip.cdk-drop-list-dragging .tab:not(.cdk-drag-placeholder) {
        transition: transform 180ms cubic-bezier(0, 0, 0.2, 1);
      }

      .cdk-drag-animating {
        transition: transform 180ms cubic-bezier(0, 0, 0.2, 1);
      }
    `,
  ],
})
export class TabStripComponent {
  @Input() tabs: TabRow[] = [];

  @Output() activate = new EventEmitter<string>();
  @Output() close = new EventEmitter<string>();
  @Output() reorder = new EventEmitter<{ from: number; to: number }>();
  @Output() create = new EventEmitter<TabRow["kind"]>();
  @Output() rename = new EventEmitter<{ id: string; name: string }>();

  editingId: string | null = null;
  draftName = "";

  startRename(tab: TabRow, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.editingId = tab.id;
    this.draftName = tab.name;
  }

  commitRename(tab: TabRow): void {
    if (this.editingId !== tab.id) return;
    const name = this.draftName.trim();
    this.editingId = null;
    if (name && name !== tab.name) {
      this.rename.emit({ id: tab.id, name });
    }
  }

  onRenameKey(event: KeyboardEvent, tab: TabRow): void {
    if (event.key === "Enter") {
      event.preventDefault();
      (event.target as HTMLInputElement).blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.editingId = null;
    }
  }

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
   * Reports a finished drag by index. A drop that lands back where it started is
   * not a reorder, so it is dropped rather than emitted.
   */
  onDrop(event: CdkDragDrop<TabRow[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    this.reorder.emit({ from: event.previousIndex, to: event.currentIndex });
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