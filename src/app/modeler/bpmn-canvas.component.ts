import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
} from "@angular/core";
// eslint-disable-next-line @typescript-eslint/no-var-requires
import BpmnModeler from "bpmn-js/lib/Modeler";
import { ETHIO_MODDLE_EXTENSION } from "./ethio-moddle-extension";

/**
 * Thin Angular wrapper around a `bpmn-js` Modeler instance. It owns the
 * lifecycle of the diagram canvas (create on init, destroy on teardown) and
 * re-emits the diagram-js events the rest of the app cares about
 * (selection changes, XML changes) as normal Angular outputs, so no other
 * component needs to know bpmn-js exists.
 */
@Component({
  selector: "app-bpmn-canvas",
  standalone: true,
  template: `<div #canvasEl class="bpmn-canvas"></div>`,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .bpmn-canvas {
        width: 100%;
        height: 100%;
        background: repeating-linear-gradient(
            0deg,
            rgba(0, 0, 0, 0.03) 0px,
            rgba(0, 0, 0, 0.03) 1px,
            transparent 1px,
            transparent 24px
          ),
          repeating-linear-gradient(
            90deg,
            rgba(0, 0, 0, 0.03) 0px,
            rgba(0, 0, 0, 0.03) 1px,
            transparent 1px,
            transparent 24px
          ),
          #ffffff;
      }
    `,
  ],
})
export class BpmnCanvasComponent implements AfterViewInit, OnDestroy {
  @ViewChild("canvasEl", { static: true }) canvasEl!: ElementRef<HTMLDivElement>;

  /** Initial BPMN 2.0 XML to render. Only read once, on init. */
  @Input() initialXml = "";

  /** Fired once the Modeler has been created and the initial XML imported. */
  @Output() modelerReady = new EventEmitter<any>();

  /** Fired whenever the user's selection in the canvas changes. */
  @Output() selectionChanged = new EventEmitter<any[]>();

  /** Fired whenever the diagram is mutated (add/move/delete/edit label, ...). */
  @Output() diagramChanged = new EventEmitter<void>();

  @Output() importError = new EventEmitter<string>();

  private modeler: any;

  /**
   * Suppresses `commandStack.changed` while XML is being imported. An import
   * resets the command stack, and that reset is bookkeeping rather than a user
   * edit - forwarding it would mark a brand new diagram dirty the moment it
   * opens (or a newly activated tab dirty on switch), prompting for unsaved
   * changes on a document the user never touched.
   */
  private importing = true;

  ngAfterViewInit(): void {
    this.modeler = new BpmnModeler({
      container: this.canvasEl.nativeElement,
      moddleExtensions: {
        ethio: ETHIO_MODDLE_EXTENSION,
      },
      keyboard: { bindTo: window },
    });

    const eventBus = this.modeler.get("eventBus");
    eventBus.on("selection.changed", (e: any) => {
      this.selectionChanged.emit(e.newSelection ?? []);
    });
    eventBus.on("commandStack.changed", () => {
      if (!this.importing) this.diagramChanged.emit();
    });

    // An import (the initial one, or the host's re-import when switching between
    // two BPMN tabs) resets the command stack; that reset is bookkeeping, not a
    // user edit. Swallow change events for the duration of every import so a
    // freshly opened or newly activated diagram is never marked dirty by it.
    eventBus.on("import.parse.start", () => {
      this.importing = true;
    });
    eventBus.on("import.render.start", () => {
      this.importing = true;
    });
    eventBus.on("import.render.complete", () => this.settleImport());
    eventBus.on("import.done", () => this.settleImport());

    this.modeler
      .importXML(this.initialXml)
      .then((result: { warnings: string[] }) => {
        if (result.warnings?.length) {
          console.warn("BPMN import warnings:", result.warnings);
        }
        this.modeler.get("canvas").zoom("fit-viewport");
        this.importing = false;
        this.modelerReady.emit(this.modeler);
      })
      .catch((err: Error) => {
        console.error("Failed to import BPMN XML", err);
        this.importing = false;
        this.importError.emit(err.message);
      });
  }

  ngOnDestroy(): void {
    this.modeler?.destroy();
  }

  /** Re-enable change forwarding once the surrounding import settles. */
  private settleImport(): void {
    setTimeout(() => {
      this.importing = false;
    }, 50);
  }
}
