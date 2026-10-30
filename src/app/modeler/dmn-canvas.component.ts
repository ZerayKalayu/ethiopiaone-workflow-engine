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
import DmnModeler from "dmn-js/lib/Modeler";
import { ETHIO_DMN_MODDLE_EXTENSION, createEthioDnnModdleExtension } from "./ethio-dmn-moddle-extension";

/**
 * Thin Angular wrapper around a `dmn-js` Modeler instance. It owns the
 * lifecycle of the diagram canvas (create on init, destroy on teardown) and
 * re-emits the diagram-js events the rest of the app cares about
 * (selection changes, XML changes) as normal Angular outputs, so no other
 * component needs to know dmn-js exists.
 *
 * NOTE: the bare `dmn-js` default export is the read-only *Viewer* (no
 * palette, no editing, and it only opens a DRD when the Definitions already
 * has DI). `dmn-js/lib/Modeler` is the editable Modeler with palette + view
 * tabs, and it falls back to the decision-table view when the Definitions has
 * no DRD diagram. It is also a *Manager*, not a diagram-js instance: services
 * live on the active view, so `get(...)` must be routed through
 * `getActiveViewer()`.
 */
@Component({
  selector: "app-dmn-canvas",
  standalone: true,
  template: `<div #canvasEl class="dmn-canvas"></div>`,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .dmn-canvas {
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
export class DmnCanvasComponent implements AfterViewInit, OnDestroy {
  @ViewChild("canvasEl", { static: true }) canvasEl!: ElementRef<HTMLDivElement>;

  /** Initial DMN 2.0 XML to render. Only read once, on init. */
  @Input() initialXml = "";

  /** Fired once the Modeler has been created and the initial XML imported. */
  @Output() modelerReady = new EventEmitter<any>();

  /** Fired whenever the user's selection in the canvas changes. */
  @Output() selectionChanged = new EventEmitter<any[]>();

  /** Fired whenever the diagram is mutated (add/move/delete/edit label, ...). */
  @Output() diagramChanged = new EventEmitter<void>();

  /** Fired when an input/output column header is clicked (edit button). */
  @Output() columnSelected = new EventEmitter<any>();

  @Output() importError = new EventEmitter<string>();

  private modeler: any;

  /** Suppresses render-time change events during (re)imports and view switches. */
  private importing = true;

  /** The viewer whose eventBus we are currently bound to (for unbind on switch). */
  private boundViewer: any = null;
  private boundHandlers: { event: string; fn: (...args: any[]) => void }[] = [];

  ngAfterViewInit(): void {
    this.modeler = new DmnModeler({
      container: this.canvasEl.nativeElement,
      moddleExtensions: {
        ethio: createEthioDnnModdleExtension(),
      },
      keyboard: { bindTo: window },
    });

    // Re-bind whenever a new viewer comes into existence or the active view
    // changes (DRD <-> decision table <-> expressions are separate viewers,
    // each with its own eventBus). Unbind from the previous viewer first.
    this.modeler.on("viewer.created", () => this.bindActiveViewer());
    this.modeler.on("views.changed", () => this.bindActiveViewer());

    // Render/import fires `elements.changed` for bookkeeping too; those
    // are not user edits, so swallow them until the view settles.
    this.modeler.on("import.parse.start", () => {
      this.importing = true;
    });
    this.modeler.on("import.render.start", () => {
      this.importing = true;
    });
    this.modeler.on("import.render.complete", () => this.settle());
    this.modeler.on("import.done", () => this.settle());

    this.modeler
      .importXML(this.initialXml)
      .then((result: { warnings: string[] }) => {
        if (result.warnings?.length) {
          console.warn("DMN import warnings:", result.warnings);
        }
        this.fitDrdIfPossible();
        this.importing = false;
        // Bind to the now-active viewer and notify parent.
        this.bindActiveViewer();
        this.modelerReady.emit(this.modeler);
      })
      .catch((err: Error) => {
        console.error("Failed to import DMN XML", err);
        this.importing = false;
        this.importError.emit(err.message);
      });
  }

  ngOnDestroy(): void {
    this.unbindActiveViewer();
    this.modeler?.destroy();
  }

  /** Bind to the active viewer's eventBus, unbinding from the previous one first. */
  private bindActiveViewer(): void {
    const viewer = this.modeler?.getActiveViewer?.();
    if (!viewer || !viewer.get) return;
    if (viewer === this.boundViewer) return;

    this.unbindActiveViewer();

    const bus = viewer.get("eventBus");
    if (!bus) return;

    const onSelection = (e: any) => {
      this.selectionChanged.emit(e?.newSelection ?? e?.selection ?? []);
    };
    const onElementsChanged = () => {
      if (!this.importing) this.diagramChanged.emit();
    };
    const onInputEdit = (e: any) => {
      const clause = e?.input ?? null;
      console.log("[DMN header click] event: input.edit, element id:", clause?.id ?? clause?.businessObject?.id, "businessObject.$type:", clause?.$type ?? clause?.businessObject?.$type);
      this.columnSelected.emit(clause);
    };
    const onOutputEdit = (e: any) => {
      const clause = e?.output ?? null;
      console.log("[DMN header click] event: output.edit, element id:", clause?.id ?? clause?.businessObject?.id, "businessObject.$type:", clause?.$type ?? clause?.businessObject?.$type);
      this.columnSelected.emit(clause);
    };

    bus.on("selection.changed", onSelection);
    bus.on("elements.changed", onElementsChanged);
    bus.on("input.edit", onInputEdit);
    bus.on("output.edit", onOutputEdit);

    this.boundHandlers = [
      { event: "selection.changed", fn: onSelection },
      { event: "elements.changed", fn: onElementsChanged },
      { event: "input.edit", fn: onInputEdit },
      { event: "output.edit", fn: onOutputEdit },
    ];
    this.boundViewer = viewer;
  }

  private unbindActiveViewer(): void {
    if (!this.boundViewer) return;
    try {
      const bus = this.boundViewer.get?.("eventBus");
      for (const h of this.boundHandlers) {
        bus?.off?.(h.event, h.fn);
      }
    } catch {
      /* ignore */
    }
    this.boundHandlers = [];
    this.boundViewer = null;
  }

  /** Zoom the active DRD view (the only view with a canvas) to fit. */
  private fitDrdIfPossible(): void {
    try {
      const viewer = this.modeler?.getActiveViewer?.();
      const canvas = viewer?.get?.("canvas");
      if (canvas?.zoom) canvas.zoom("fit-viewport");
    } catch {
      // not the DRD view - nothing to fit
    }
  }

  /** Re-enable change forwarding once the surrounding event settles. */
  private settle(): void {
    setTimeout(() => {
      this.importing = false;
    }, 50);
  }
}