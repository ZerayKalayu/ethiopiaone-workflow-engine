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
      this.diagramChanged.emit();
    });

    this.modeler
      .importXML(this.initialXml)
      .then((result: { warnings: string[] }) => {
        if (result.warnings?.length) {
          console.warn("BPMN import warnings:", result.warnings);
        }
        this.modeler.get("canvas").zoom("fit-viewport");
        this.modelerReady.emit(this.modeler);
      })
      .catch((err: Error) => {
        console.error("Failed to import BPMN XML", err);
        this.importError.emit(err.message);
      });
  }

  ngOnDestroy(): void {
    this.modeler?.destroy();
  }
}
