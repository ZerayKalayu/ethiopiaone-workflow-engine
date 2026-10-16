import { Injectable, computed, inject, signal } from "@angular/core";
import { RecentFile, WorkflowFileService } from "../../services/workflow-file.service";
import { DEFAULT_FILE_FILTER_ID } from "../../services/workflow-file-types";
import { WorkflowSessionService } from "../../services/workflow-session.service";

/**
 * Commands the currently active editor (the modeler page) exposes to the
 * application menu bar. The modeler page registers itself when it mounts and
 * unregisters on teardown, so menu items can be enabled/disabled based on
 * whether an editor (and an open document) actually exists.
 */
export interface ModelerMenuCommands {
  /** File > New File > BPMN Diagram. */
  newBpmnFile(): void;
  /** File > New File > DMN Diagram. */
  newDmnFile(): void;
  /** File > New File > Form. */
  newFormFile(): void;
  /**
   * File > New File > Package: pick a catalog service and open the three artifacts
   * (BPMN + DMN + Form) it needs, bound to that service as one package.
   */
  newWorkflow(): void;
  /**
   * File > Open File… and the type-specific import entries.
   * @param filterId a {@link FILE_FILTERS} id; omit for the default "All Supported".
   */
  openFile(filterId?: string): Promise<void>;
  openRecent(recent: RecentFile): Promise<void>;
  /**
   * File > Open Package from Server…: pick an existing package (Process Model)
   * and reopen it as an editable session. A PUBLISHED package is edited as a new
   * draft version, so the live one keeps serving until the next publish.
   */
  openPackageFromServer(): void;
  openExample(): void;
  openDmnExample(): void;
  openFormExample(): void;
  /** File > Save File. Writes the active document, falling back to Save As. */
  save(): Promise<void>;
  /** File > Save File As… */
  saveAs(): Promise<void>;
  /** File > Save All Files. Writes every open document with unsaved edits. */
  saveAll(): Promise<void>;
  exportXml(): Promise<void>;
  exportSvg(): Promise<void>;
  exportDmnXml(): Promise<void>;
  exportDmnSvg(): Promise<void>;
  /**
   * Raw single-artifact engine deploy, offered for an unbound document only
   * (File > Deploy (test) and the toolbar's overflow menu). A bound workflow
   * releases through {@link publishWorkflow} instead.
   */
  deployTest(): void;
  /**
   * Validate and make the process model live. Unbound: create → validate →
   * publish the package. Bound: save the draft when needed, then promote it.
   */
  publishWorkflow(): void;
  /**
   * Reveal the Problems tab. The status bar's counter points at it, so the
   * counts and the findings behind them are one click apart.
   */
  openProblems(): void;
  /**
   * Open the Start Instance dialog and run one instance of the deployed
   * definition (POST /api/v1/custom-workflows/instances).
   */
  startInstance(): Promise<void>;
  /** Deploy the open form as a DRAFT. */
  deployForm(): void;
  /** Promote the open form to PUBLISHED. */
  publishForm(): void;
  /** Deploy the open DMN graph as a new version. */
  deployDmn(): void;
  /** List the decision ids a business rule task can call right now. */
  checkCallableDecisions(): void;
  undo(): void;
  redo(): void;
  zoom(direction: 1 | -1): void;
  zoomReset(): void;
  togglePanel(): void;
  /** Show/hide the docked Form Preview of the open form document. */
  toggleFormPreview(): void;
  /** Show/hide the docked JSON Schema of the open form document. */
  toggleFormJson(): void;
  /** Show/hide the docked raw XML of the open BPMN or DMN document. */
  toggleXml(): void;
  openRunTab(): void;
  closeDocument(): void;
}

/**
 * Signal-based bridge between the persistent application menu bar and the
 * currently rendered screen. The modeler page registers its command handlers
 * so the File/Edit/View menus behave like a desktop modeler, and recent files
 * are surfaced here so both the menu bar and the start screen can share them.
 */
@Injectable({ providedIn: "root" })
export class AppShellService {
  private readonly files = inject(WorkflowFileService);
  private readonly session = inject(WorkflowSessionService);

  private readonly _commands = signal<ModelerMenuCommands | null>(null);

  private readonly _recents = signal<RecentFile[]>([]);

  /** Editor commands registered by the active screen (null on the start screen). */
  readonly commands = this._commands.asReadonly();

  /**
   * One recents list for every supported kind, shared by the File menu's Open
   * Recent submenu and the start screen.
   */
  readonly recents = this._recents.asReadonly();

  /** True while a diagram document is open (BPMN or DMN). */
  readonly hasDocument = this.session.mode;

  /**
   * Which kind of document is open, so the menu bar can grey out the two
   * form-only view commands instead of offering them on a BPMN diagram.
   */
  readonly mode = this.session.mode;

  readonly dirty = this.session.dirty;
  readonly deploying = this.session.deploying;
  readonly fileName = this.session.fileName;

  /**
   * True when the open documents belong to a bound workflow (File > New >
   * Workflow). The File menu uses it to hide the raw Deploy (test) entry, which
   * is only meaningful for a standalone document.
   */
  readonly bound = computed(() => this.session.serviceBinding() !== null);

  private readonly _problems = signal<{ errors: number; warnings: number }>({
    errors: 0,
    warnings: 0,
  });

  /**
   * Live Problems-tab tallies for the status bar. Written by the modeler page
   * (local BPMN diagnostics + the backend's package findings) so the bar stays
   * put even though the panel itself lives behind a toggle.
   */
  readonly problems = this._problems.asReadonly();

  setProblems(problems: { errors: number; warnings: number }): void {
    this._problems.set(problems);
  }

  /**
   * Which definition may be started. A bound workflow starts its published
   * package's definition; a standalone document starts the definition its last
   * raw deploy created. Null until something has actually reached the engine.
   */
  readonly definitionId = computed<number | null>(() => {
    const pkg = this.session.workflowPackage();
    if (pkg?.definitionId != null) return pkg.definitionId;
    return this.session.bpmnDocument()?.serverId ?? null;
  });

  /** The filter a plain "Open File…" starts on. */
  readonly defaultOpenFilter = DEFAULT_FILE_FILTER_ID;

  registerCommands(commands: ModelerMenuCommands): void {
    this._commands.set(commands);
    void this.refreshRecents();
  }

  unregisterCommands(): void {
    this._commands.set(null);
    this._problems.set({ errors: 0, warnings: 0 });
  }

  async refreshRecents(): Promise<void> {
    this._recents.set(await this.files.listRecents());
  }
}

/** No-op command set for when no editor screen is mounted (menus stay inert). */
export const EMPTY_COMMANDS: ModelerMenuCommands = {
  newBpmnFile: () => {},
  newDmnFile: () => {},
  newFormFile: () => {},
  newWorkflow: () => {},
  async openFile() {},
  async openRecent() {},
  openPackageFromServer() {},
  openExample() {},
  openDmnExample() {},
  openFormExample() {},
  async save() {},
  async saveAs() {},
  async saveAll() {},
  async exportXml() {},
  async exportSvg() {},
  async exportDmnXml() {},
  async exportDmnSvg() {},
  deployTest() {},
  publishWorkflow() {},
  openProblems() {},
  async startInstance() {},
  deployForm() {},
  publishForm() {},
  deployDmn() {},
  checkCallableDecisions() {},
  undo() {},
  redo() {},
  zoom() {},
  zoomReset() {},
  togglePanel() {},
  toggleFormPreview() {},
  toggleFormJson() {},
  toggleXml() {},
  openRunTab() {},
  closeDocument() {},
};