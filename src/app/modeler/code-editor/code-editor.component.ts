import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  ElementRef,
  AfterViewInit,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { EditorState } from "@codemirror/state";
import { EditorView, basicSetup } from "codemirror";
import { xml } from "@codemirror/lang-xml";
import { json } from "@codemirror/lang-json";

/** The document kind the editor is holding. */
export type CodeLanguage = "xml" | "json";

/**
 * A CodeMirror 6 wrapper for the editable code panels.
 *
 * It is deliberately small: it owns the editor instance, stays in sync with the
 * `value` input (model -> editor) and emits `valueChange` on user edits
 * (editor -> model). Programmatic syncs never re-emit, so the parent can set
 * `value` freely without an edit loop.
 *
 * <p>The editor is created lazily in `ngAfterViewInit` because CodeMirror
 * needs a real DOM element, and this component is sometimes instantiated while
 * its panel is collapsed (`*ngIf` false) - in which case there is no host
 * element to mount into yet.</p>
 */
@Component({
  selector: "app-code-editor",
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="code-editor" [class.code-editor--focused]="focused">
      <div class="code-editor__holder" #codeHolder></div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .code-editor {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
      }
      .code-editor__holder {
        flex: 1 1 auto;
        min-height: 0;
        position: relative;
        overflow: auto;
      }
      /* Dark theme for the editor surface, matching the modeler's dark side panes. */
      .cm-editor {
        height: 100%;
        display: flex;
        flex-direction: column;
      }
      .cm-scroller {
        flex: 1;
        min-height: 0;
        overflow: auto;
        font-family: "Roboto Mono", "Consolas", "Menlo", monospace;
        font-size: 12px;
        line-height: 1.5;
      }
      .cm-content {
        caret-color: #1976d2;
      }
    `,
  ],
})
export class CodeEditorComponent implements AfterViewInit, OnChanges, OnDestroy {
  /** The document content. Setting this synchronizes the editor (no emit). */
  @Input() value = "";
  /** The language mode: "xml" (default) or "json". */
  @Input() language: CodeLanguage = "xml";
  /** Whether the editor is read-only. */
  @Input() readOnly = false;

  /** Emitted when the user edits the document. Never emitted for programmatic syncs. */
  @Output() valueChange = new EventEmitter<string>();

  @ViewChild("codeHolder") codeHolder!: ElementRef<HTMLElement>;

  private view: EditorView | null = null;
  /** True while we are applying a programmatic value change; suppresses re-emit. */
  private syncing = false;

  /** Whether the editor currently has focus. */
  get focused(): boolean {
    return this.view ? this.view.hasFocus : false;
  }

  ngAfterViewInit(): void {
    this.createEditor();
    // Auto-focus so keyboard shortcuts (Ctrl+A select-all, etc.) work
    // immediately when the panel opens, without requiring a manual click.
    this.view?.focus();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.view) return;
    if (changes["value"]) {
      const next = changes["value"].currentValue ?? "";
      const current = this.view.state.doc.toString();
      if (next !== current) {
        this.syncing = true;
        this.view.dispatch({
          changes: { from: 0, to: current.length, insert: next },
        });
        this.syncing = false;
      }
    }
    if (changes["language"] || changes["readOnly"]) {
      this.recreateEditor();
    }
  }

  ngOnDestroy(): void {
    this.view?.destroy();
    this.view = null;
  }

  /** The current document content, or the last input value if the editor isn't ready. */
  getValue(): string {
    return this.view ? this.view.state.doc.toString() : this.value;
  }

  /** Focus the editor surface. */
  focus(): void {
    this.view?.focus();
  }

  // ------------------------------------------------------------------ internals

  private createEditor(): void {
    const holder = this.codeHolder.nativeElement;
    if (!holder) return;
    this.view = new EditorView({
      state: EditorState.create({
        doc: this.value,
        extensions: [
          basicSetup,
          this.language === "xml" ? xml() : json(),
          EditorView.editable.of(!this.readOnly),
          EditorView.updateListener.of((tr) => {
            if (this.syncing) return;
            // Emit on every document change (including select-all + paste), not
            // only when the text differs from the last emitted value: the dedup
            // cache could otherwise swallow a legitimate edit that happens to
            // match a previously emitted document.
            if (!tr.docChanged) return;
            this.valueChange.emit(tr.state.doc.toString());
          }),
        ],
      }),
      parent: holder,
    });
  }

  private recreateEditor(): void {
    this.view?.destroy();
    this.view = null;
    this.createEditor();
  }
}
