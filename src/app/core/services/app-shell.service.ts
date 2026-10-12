import { Injectable, inject, signal } from "@angular/core";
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
   * File > Open File… and the type-specific import entries.
   * @param filterId a {@link FILE_FILTERS} id; omit for the default "All Supported".
   */
  openFile(filterId?: string): Promise<void>;
  openRecent(recent: RecentFile): Promise<void>;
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
  deploy(): void;
  /** One click: create → validate → publish the BPMN + DMN + Form package. */
  deployProcessModel(): void;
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

  /** The filter a plain "Open File…" starts on. */
  readonly defaultOpenFilter = DEFAULT_FILE_FILTER_ID;

  registerCommands(commands: ModelerMenuCommands): void {
    this._commands.set(commands);
    void this.refreshRecents();
  }

  unregisterCommands(): void {
    this._commands.set(null);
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
  async openFile() {},
  async openRecent() {},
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
  deploy() {},
  deployProcessModel() {},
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