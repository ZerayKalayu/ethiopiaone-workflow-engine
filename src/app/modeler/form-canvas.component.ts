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
// The editor subpackage, not the umbrella `@bpmn-io/form-js`: the umbrella also
// re-exports the Playground, which is a demo app and roughly doubles the chunk
// this import pulls down for a feature that only needs the editor.
import { FormEditor } from "@bpmn-io/form-js-editor";
import { FormJsSchema } from "../models/form.model";

/**
 * Thin Angular wrapper around a form-js `FormEditor`, the modeler's third
 * canvas alongside bpmn-js and dmn-js.
 *
 * The editor owns its own palette, form tree and properties panel, so this
 * component deliberately renders nothing but a host element and translates the
 * library's two events the rest of the app needs - `changed` and `import.done` -
 * into Angular outputs.
 *
 * The editor renders outside Angular, so it is constructed and driven outside
 * the zone as well; otherwise every keystroke in a properties field triggers a
 * change detection pass over the whole modeler. Events are re-entered before
 * they are emitted so the host's bindings still update.
 */
@Component({
  selector: "app-form-canvas",
  standalone: true,
  template: `<div #canvasEl class="form-canvas"></div>`,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .form-canvas {
        width: 100%;
        height: 100%;
        background: #ffffff;
        z-index: 10;
        overflow: hidden;
      }
    `,
  ],
})
export class FormCanvasComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild("canvasEl", { static: true }) canvasEl!: ElementRef<HTMLDivElement>;

  /**
   * The form-js document to load.
   *
   * Re-imported whenever the input reference changes, which is how the host
   * swaps in a different form document (File > New Form while already in form
   * mode). The host must therefore never feed the editor's own `saveSchema()`
   * output back in - that would re-import on every keystroke. Edits travel back
   * through {@link schemaChanged} instead.
   */
  @Input() schema: FormJsSchema = { type: "default", keyed: true, components: [] };

  /** Fired once the editor is constructed and the initial schema imported. */
  @Output() editorReady = new EventEmitter<FormEditor>();

  /** Fired whenever the user edits the form (add/move/delete/reconfigure). */
  @Output() schemaChanged = new EventEmitter<void>();

  /** Fired when the schema could not be imported, with the library's message. */
  @Output() importError = new EventEmitter<string>();

  private readonly zone = inject(NgZone);
  private editor: FormEditor | null = null;
  private importing = false;
  /** Last schema handed to importSchema, so an unchanged schema is not re-imported. */
  private lastImportedSchema = "";

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => this.create());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.editor || !changes["schema"]) return;
    const next = JSON.stringify(this.schema ?? null);
    if (next === this.lastImportedSchema) return;
    this.importDocument(this.schema);
  }

  ngOnDestroy(): void {
    this.editor?.destroy();
    this.editor = null;
  }

  /** The editor's current document, or null when it is not ready yet. */
  saveSchema(): FormJsSchema | null {
    return this.editor ? (this.editor.saveSchema() as FormJsSchema) : null;
  }

  /**
   * Applies an externally computed editor document - today that is the result of
   * a wizard page operation ({@code applyPageAction} in {@code form-pages.ts})
   * - through exactly the same re-import path an outside edit would take, so the
   * dirty flag, the preview and the JSON panel all see it.
   */
  applyEditorSchema(schema: FormJsSchema): void {
    this.importDocument(schema);
  }

  private create(): void {
    this.editor = new FormEditor({
      container: this.canvasEl.nativeElement,
    });

    this.editor.on("changed", () => {
      if (this.importing) return;
      this.zone.run(() => this.schemaChanged.emit());
    });

    this.importDocument(this.schema);
  }

  private importDocument(schema: FormJsSchema): void {
    const editor = this.editor;
    if (!editor) return;

    const serialized = JSON.stringify(schema ?? null);
    this.lastImportedSchema = serialized;

    this.importing = true;
    this.zone
      .runOutsideAngular(() => editor.importSchema(schema))
      .then(() => {
        this.importing = false;
        this.zone.run(() => this.editorReady.emit(editor));
      })
      .catch((err: Error) => {
        this.importing = false;
        console.error("Failed to import form schema", err);
        this.zone.run(() => this.importError.emit(err?.message ?? String(err)));
      });
  }
}