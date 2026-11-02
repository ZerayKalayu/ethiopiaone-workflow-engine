import { CommonModule } from "@angular/common";
import { Component, inject, isDevMode } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatDialog, MatDialogModule } from "@angular/material/dialog";
import { MatDividerModule } from "@angular/material/divider";
import { MatIconModule } from "@angular/material/icon";
import { MatMenuModule } from "@angular/material/menu";
import { MatTooltipModule } from "@angular/material/tooltip";
import {
  BACKEND_BASE_URL as CONFIG_BACKEND_BASE_URL,
  BACKEND_HEALTH_URL as CONFIG_HEALTH_URL,
} from "../core/config";
import { AppShellService, EMPTY_COMMANDS, ModelerMenuCommands } from "../core/services/app-shell.service";
import { WorkflowFileKind } from "../services/workflow-file-types";
import { AboutDialogComponent } from "./about-dialog.component";

export const SERVICEFLOW_UI_URL = isDevMode() ? "http://localhost:4200" : "/";

/**
 * The desktop-modeler-style application menu bar: File · Edit · View · Window
 * · Help. Rendered once at the top of the app shell and available on every
 * screen. Items dispatch through {@link AppShellService} so they hit whatever
 * screen is mounted, and disable themselves when no editor/document exists,
 * matching Camunda Modeler behaviour.
 */
@Component({
  selector: "app-menu-bar",
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    MatDialogModule,
    MatDividerModule,
  ],
  template: `
    <nav class="menu-bar">
      <span class="menu-bar__brand">
        <mat-icon class="menu-bar__brand-icon">account_tree</mat-icon>
        <span> Malam Workflow Modeler</span>
      </span>
      <button mat-button [matMenuTriggerFor]="fileMenu">File</button>
      <button mat-button [matMenuTriggerFor]="editMenu" [disabled]="!editorEnabled()">
        Edit
      </button>
      <button mat-button [matMenuTriggerFor]="viewMenu" [disabled]="!editorEnabled()">
        View
      </button>
      <button mat-button [matMenuTriggerFor]="windowMenu">Window</button>
      <button mat-button [matMenuTriggerFor]="helpMenu">Help</button>

      <span class="menu-bar__spacer"></span>
      <span class="menu-bar__status" *ngIf="shell.fileName()" [matTooltip]="shell.fileName()">
        {{ shell.fileName() }}<span class="menu-bar__dirty" *ngIf="shell.dirty()"> •</span>
      </span>
    </nav>

    <mat-menu #fileMenu="matMenu">
      <!--
        Camunda Modeler's shape: create, open, then save, with a divider between
        the two halves. One entry per *kind* under New File, one entry for
        opening anything, one recents list — never a per-format Open, because
        which editor a file opens in is decided by its extension, not by the
        menu item the user happened to click.
      -->
      <button mat-menu-item [matMenuTriggerFor]="newFileMenu">
        <mat-icon>add</mat-icon>
        <span>New File</span>
      </button>
      <button mat-menu-item (click)="cmd().openFile()">
        <mat-icon>folder_open</mat-icon>
        <span>Open File…</span>
      </button>
      <button
        mat-menu-item
        [matMenuTriggerFor]="recentMenu"
        [disabled]="shell.recents().length === 0"
      >
        <mat-icon>restore</mat-icon>
        <span>Open Recent</span>
      </button>
      <button mat-menu-item (click)="cmd().openPackageFromServer()">
        <mat-icon>cloud_download</mat-icon>
        <span>Open Package from Server…</span>
      </button>
      <mat-divider></mat-divider>

      <button mat-menu-item (click)="cmd().save()" [disabled]="!editorEnabled()">
        <mat-icon>save</mat-icon>
        <span>Save</span>
        <kbd>Ctrl+S</kbd>
      </button>
      <button mat-menu-item (click)="cmd().saveAs()" [disabled]="!editorEnabled()">
        <mat-icon>save_as</mat-icon>
        <span>Save File As…</span>
        <kbd>Ctrl+Shift+S</kbd>
      </button>
      <button mat-menu-item (click)="cmd().saveAll()" [disabled]="!editorEnabled()">
        <mat-icon>library_add_check</mat-icon>
        <span>Save All Files</span>
      </button>
      <mat-divider></mat-divider>

      <button mat-menu-item (click)="cmd().openExample()">
        <mat-icon>science</mat-icon>
        <span>Open BPMN Example</span>
      </button>
      <button mat-menu-item (click)="cmd().openDmnExample()">
        <mat-icon>science</mat-icon>
        <span>Open DMN Example</span>
      </button>
      <button mat-menu-item (click)="cmd().openFormExample()">
        <mat-icon>science</mat-icon>
        <span>Open Form Example</span>
      </button>
      <mat-divider></mat-divider>

      <!--
        Type-scoped opens, kept as imports: same dialog as Open File…, with the
        dropdown already on that one format.
      -->
      <button mat-menu-item (click)="cmd().openFile('bpmn')">
        <mat-icon>note_add</mat-icon>
        <span>Import .bpmn…</span>
      </button>
      <button mat-menu-item (click)="cmd().openFile('dmn')">
        <mat-icon>note_add</mat-icon>
        <span>Import .dmn…</span>
      </button>
      <button mat-menu-item (click)="cmd().openFile('form')">
        <mat-icon>note_add</mat-icon>
        <span>Import .form…</span>
      </button>
      <button mat-menu-item (click)="cmd().exportXml()" [disabled]="!editorEnabled()">
        <mat-icon>code</mat-icon>
        <span>Export .bpmn (XML)</span>
      </button>
      <button mat-menu-item (click)="cmd().exportSvg()" [disabled]="!editorEnabled()">
        <mat-icon>image</mat-icon>
        <span>Export .svg</span>
      </button>
      <button mat-menu-item (click)="cmd().exportDmnXml()" [disabled]="!editorEnabled()">
        <mat-icon>code</mat-icon>
        <span>Export .dmn (XML)</span>
      </button>
      <button mat-menu-item (click)="cmd().exportDmnSvg()" [disabled]="!editorEnabled()">
        <mat-icon>image</mat-icon>
        <span>Export .dmn.svg</span>
      </button>
      <mat-divider></mat-divider>

      <button mat-menu-item (click)="cmd().publishWorkflow()" [disabled]="!bpmnMode()">
        <mat-icon>publish</mat-icon>
        <span>Publish Package</span>
      </button>
      <!--
        Raw engine deploy. Only meaningful for a standalone document: a bound
        package (File > New File > Package) releases through Publish, which ships the
        whole package rather than the single artifact, so the entry is hidden
        rather than offered and refused.
      -->
      <button
        mat-menu-item
        *ngIf="!shell.bound()"
        (click)="cmd().deployTest()"
        [disabled]="!editorEnabled()"
      >
        <mat-icon>rocket_launch</mat-icon>
        <span>Deploy (test)</span>
      </button>
      <button mat-menu-item (click)="cmd().deployDmn()" [disabled]="!editorEnabled()">
        <mat-icon>account_tree</mat-icon>
        <span>Deploy Decision Table</span>
      </button>
      <button mat-menu-item (click)="cmd().deployForm()" [disabled]="!editorEnabled()">
        <mat-icon>cloud_upload</mat-icon>
        <span>Deploy Form (Draft)</span>
      </button>
      <button mat-menu-item (click)="cmd().publishForm()" [disabled]="!editorEnabled()">
        <mat-icon>verified</mat-icon>
        <span>Publish Form</span>
      </button>
      <button mat-menu-item (click)="cmd().checkCallableDecisions()" [disabled]="!editorEnabled()">
        <mat-icon>fact_check</mat-icon>
        <span>Check Deployed Decisions</span>
      </button>
      <mat-divider></mat-divider>

      <button mat-menu-item (click)="cmd().closeDocument()" [disabled]="!editorEnabled()">
        <mat-icon>close</mat-icon>
        <span>Close Diagram</span>
      </button>
    </mat-menu>

    <mat-menu #newFileMenu="matMenu">
      <button mat-menu-item (click)="cmd().newWorkflow()">
        <mat-icon>dynamic_feed</mat-icon>
        <span>Package (BPMN + DMN + Form)</span>
      </button>
      <mat-divider></mat-divider>
      <button mat-menu-item (click)="cmd().newBpmnFile()">
        <mat-icon>account_tree</mat-icon>
        <span>BPMN diagram</span>
      </button>
      <button mat-menu-item (click)="cmd().newDmnFile()">
        <mat-icon>table_chart</mat-icon>
        <span>DMN diagram</span>
      </button>
      <button mat-menu-item (click)="cmd().newFormFile()">
        <mat-icon>dynamic_form</mat-icon>
        <span>Form</span>
      </button>
    </mat-menu>

    <mat-menu #recentMenu="matMenu">
      <button mat-menu-item *ngFor="let recent of shell.recents()" (click)="cmd().openRecent(recent)">
        <mat-icon>{{ kindIcon(recent.kind) }}</mat-icon>
        <span>{{ recent.fileName }}</span>
      </button>
    </mat-menu>

    <mat-menu #editMenu="matMenu">
      <button mat-menu-item (click)="cmd().undo()" [disabled]="!editorEnabled()">
        <mat-icon>undo</mat-icon>
        <span>Undo</span>
        <kbd>Ctrl+Z</kbd>
      </button>
      <button mat-menu-item (click)="cmd().redo()" [disabled]="!editorEnabled()">
        <mat-icon>redo</mat-icon>
        <span>Redo</span>
        <kbd>Ctrl+Y</kbd>
      </button>
    </mat-menu>

    <mat-menu #viewMenu="matMenu">
      <button mat-menu-item (click)="cmd().zoom(1)">
        <mat-icon>zoom_in</mat-icon>
        <span>Zoom In</span>
      </button>
      <button mat-menu-item (click)="cmd().zoom(-1)">
        <mat-icon>zoom_out</mat-icon>
        <span>Zoom Out</span>
      </button>
      <button mat-menu-item (click)="cmd().zoomReset()">
        <mat-icon>fit_screen</mat-icon>
        <span>Reset Zoom</span>
      </button>
      <mat-divider></mat-divider>
      <button mat-menu-item (click)="cmd().togglePanel()">
        <mat-icon>tune</mat-icon>
        <span>Toggle Details Panel</span>
      </button>
      <button mat-menu-item (click)="cmd().openRunTab()">
        <mat-icon>play_circle</mat-icon>
        <span>Run / Simulate</span>
      </button>
      <mat-divider></mat-divider>
      <!-- Form-only views: only meaningful with a form document open. -->
      <button mat-menu-item [disabled]="!formMode()" (click)="cmd().toggleFormPreview()">
        <mat-icon>visibility</mat-icon>
        <span>Toggle Form Preview</span>
      </button>
      <button mat-menu-item [disabled]="!formMode()" (click)="cmd().toggleFormJson()">
        <mat-icon>data_object</mat-icon>
        <span>Toggle Form JSON Schema</span>
      </button>
      <!-- Diagram views: only meaningful with a BPMN or DMN document open. -->
      <button mat-menu-item [disabled]="!diagramMode()" (click)="cmd().toggleXml()">
        <mat-icon>code</mat-icon>
        <span>Toggle XML</span>
      </button>
    </mat-menu>

    <mat-menu #windowMenu="matMenu">
      <button mat-menu-item (click)="openExternal(BACKEND_URL)">
        <mat-icon>dns</mat-icon>
        <span>Backend — Integration Service</span>
      </button>
      <button mat-menu-item (click)="openExternal(SERVICEFLOW_URL)">
        <mat-icon>web</mat-icon>
        <span>ServiceFlow UI</span>
      </button>
      <mat-divider></mat-divider>
      <button mat-menu-item (click)="openExternal(BACKEND_HEALTH_URL)">
        <mat-icon>monitor_heart</mat-icon>
        <span>Backend Health</span>
      </button>
      <button mat-menu-item (click)="openExternal(BACKEND_API_URL)">
        <mat-icon>api</mat-icon>
        <span>Backend API</span>
      </button>
    </mat-menu>

    <mat-menu #helpMenu="matMenu">
      <button mat-menu-item (click)="openAbout()">
        <mat-icon>info</mat-icon>
        <span>About Malam Workflow Modeler</span>
      </button>
      <button mat-menu-item (click)="openExternal(ATLAS_README_URL)">
        <mat-icon>menu_book</mat-icon>
        <span>Documentation</span>
      </button>
    </mat-menu>
  `,
  styles: [
    `
      :host {
        display: block;
        background: #1e2632;
        color: #fff;
        flex: 0 0 auto;
      }
      .menu-bar {
        display: flex;
        align-items: center;
        height: 40px;
        gap: 2px;
        padding: 0 10px;
      }
      .menu-bar__brand {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin-right: 16px;
        font-weight: 600;
        letter-spacing: 0.02em;
        white-space: nowrap;
      }
      .menu-bar__brand-icon {
        color: #ffb74d;
      }
      .menu-bar ::ng-deep .mat-mdc-button {
        color: rgba(255, 255, 255, 0.92);
        font-size: 13px;
        line-height: 30px;
        border-radius: 4px;
        padding: 0 10px;
        min-width: 0;
      }
      .menu-bar ::ng-deep .mat-mdc-button:hover:not([disabled]) {
        background: rgba(255, 255, 255, 0.12);
      }
      .menu-bar ::ng-deep .mat-mdc-button:disabled {
        color: rgba(255, 255, 255, 0.35);
      }
      .menu-bar__spacer {
        flex: 1;
      }
      .menu-bar__status {
        font-size: 12px;
        opacity: 0.8;
        max-width: 260px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .menu-bar__dirty {
        color: #ffd54f;
        font-weight: 700;
      }
      mat-menu kbd {
        margin-left: auto;
        padding-left: 16px;
        font-family: "Roboto Mono", monospace;
        font-size: 11px;
        color: #55606e;
        opacity: 0.9;
      }
    `,
  ],
})
export class MenuBarComponent {
  private readonly dialog = inject(MatDialog);
  readonly shell = inject(AppShellService);

  readonly BACKEND_URL = CONFIG_BACKEND_BASE_URL;
  readonly SERVICEFLOW_URL = SERVICEFLOW_UI_URL;
  readonly BACKEND_HEALTH_URL = CONFIG_HEALTH_URL;
  // Swagger UI lives on the integration service along with the rest of the API.
  // Keep it relative (not http://localhost:8084/...) so the same link works
  // behind the edge proxy (http://localhost/swagger-ui/index.html), where the
  // service is only reachable through the proxy's /swagger-ui and /v3/api-docs
  // locations, and in dev, where proxy.conf.json forwards those same paths.
  readonly BACKEND_API_URL = `${CONFIG_BACKEND_BASE_URL}/swagger-ui/index.html`;
  readonly ATLAS_README_URL =
    "https://github.com/bpmn-io/bpmn-js";

  cmd(): ModelerMenuCommands {
    return this.shell.commands() ?? EMPTY_COMMANDS;
  }

  /**
   * Icon for a recents entry, so a mixed list still reads at a glance: one icon
   * per kind rather than one per list, since there is only one list now.
   */
  kindIcon(kind: WorkflowFileKind): string {
    switch (kind) {
      case "dmn":
        return "table_chart";
      case "form":
        return "dynamic_form";
      default:
        return "account_tree";
    }
  }

  editorEnabled(): boolean {
    return this.shell.commands() !== null && this.shell.hasDocument() !== null;
  }

  /** True while a form document is open, which is when its two views exist. */
  formMode(): boolean {
    return this.shell.mode() === "form";
  }

  /** True while a BPMN diagram is open, which is when the process model deploys. */
  bpmnMode(): boolean {
    return this.shell.mode() === "bpmn";
  }

  /** True while a BPMN or DMN diagram is open. */
  diagramMode(): boolean {
    const m = this.shell.mode();
    return m === "bpmn" || m === "dmn";
  }

  openExternal(url: string): void {
    // Use an anchor click rather than window.open so the navigation is treated
    // as a direct user gesture (avoids popup blockers) and works for both
    // absolute and relative URLs regardless of the document's base href.
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }

  openAbout(): void {
    this.dialog.open(AboutDialogComponent, {
      width: "460px",
      autoFocus: false,
    });
  }
}