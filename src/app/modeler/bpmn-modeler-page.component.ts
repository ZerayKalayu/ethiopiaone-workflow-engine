import { CommonModule } from "@angular/common";
import {
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
  WritableSignal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatDividerModule } from "@angular/material/divider";
import { MatDialog, MatDialogModule } from "@angular/material/dialog";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatMenuModule } from "@angular/material/menu";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { MatSnackBar, MatSnackBarModule } from "@angular/material/snack-bar";
import { MatTabsModule } from "@angular/material/tabs";
import { MatTooltipModule } from "@angular/material/tooltip";
import { firstValueFrom, map } from "rxjs";
import { AppShellService, ModelerMenuCommands } from "../core/services/app-shell.service";
import {
  CustomWorkflowService,
  DeployedForm,
  PackageFinding,
  PackageValidationReport,
  ProcessModelPackage,
} from "../core/services/custom-workflow.service";
import type {
  ActiveService,
  CatalogServiceOption,
  PackageArtifacts,
  ServiceTypeOption,
} from "../core/services/custom-workflow.service";
import { FormJsSchema, FormJsonSchema } from "../models/form.model";
import { ValidationIssue } from "../models/workflow.model";
import { BpmnSimulationService } from "../services/bpmn-simulation.service";
import {
  CodeIssue,
  checkFormSchema,
  checkJson,
  checkSize,
  checkXmlWellFormed,
  extractDmnDecisionId,
  extractDmnDefinitionsId,
  extractEthioCalledDecisionRefs,
  extractEthioFormKeys,
  extractProcessId,
  formatJson,
  formatXml,
  hasBpmnDi,
  hasDmnDi,
  prepareFormSchema,
} from "./code-import";
import {
  OpenedFile,
  RecentFile,
  WorkflowFileService,
} from "../services/workflow-file.service";
import {
  WorkflowFileKind,
  unsupportedFileMessage,
} from "../services/workflow-file-types";
import {
  WorkflowSessionService,
  DmnViewState,
  serializeFormSchema,
} from "../services/workflow-session.service";
import { BpmnCanvasComponent } from "./bpmn-canvas.component";
import type { ApplyDiscardChoice, ApplyDiscardDialogData } from "./apply-discard-dialog.component";
import { ApplyDiscardDialogComponent } from "./apply-discard-dialog.component";
import { BindServiceDialogComponent } from "./bind-service-dialog.component";
import { DiscardChangesDialogComponent } from "./discard-changes-dialog.component";
import type {
  CloseChoice,
  DiscardChangesDialogData,
} from "./discard-changes-dialog.component";
import { NewWorkflowDialogComponent } from "./new-workflow-dialog.component";
import { OpenPackageDialogComponent } from "./open-package-dialog.component";
import { DmnCanvasComponent } from "./dmn-canvas.component";
import { buildDmnVariableCatalog } from "../core/dmn/dmn-variable-catalog";
import { normalizeInputClauseTypeRef } from "../core/dmn/dmn-input-binding";
import { DmnInputPickerComponent } from "./dmn-input-picker.component";
import { FormPagesComponent } from "./form-pages.component";
import { applyPageAction, FormPageAction } from "./form-pages";
// Referenced only inside an `@defer` block, so the form-js bundle (~690 kB) is
// only downloaded when a form is actually opened - same as the other canvases.
import { FormCanvasComponent } from "./form-canvas.component";
import { fieldKeys, toJsonSchema, validatePages } from "./form-schema-codec";
// FormHeader renders eagerly - it is a plain row of Material controls. The
// preview is referenced only from an `@defer` block for the same reason as the
// editor above: the form-js viewer it pulls in must stay out of the eager
// bundle, or the 3 MB budget is blown before a form is opened. The JSON panel
// has no such dependency, so it is a plain `@if` - see the note in the template.
import { FormHeaderComponent } from "./form-header/form-header.component";
import { ServicePickerComponent } from "./service-picker/service-picker.component";
import { ServiceTypePickerComponent } from "./service-type-picker/service-type-picker.component";
import { CodePanelComponent } from "./code-panel/code-panel.component";
import { FormPreviewComponent } from "./form-preview/form-preview.component";
import { ProblemsPanelComponent } from "./problems-panel/problems-panel.component";
import { PropertiesPanelComponent } from "./properties-panel/properties-panel.component";
import { SimulationPanelComponent } from "./simulation-panel/simulation-panel.component";
import { StartScreenComponent } from "../start/start-screen.component";
import { StartInstanceDialogComponent } from "../shell/start-instance-dialog.component";
import { ModelerToolbarComponent } from "./toolbar/modeler-toolbar.component";
import { TabRow, TabStripComponent } from "./tab-strip/tab-strip.component";
import { BpmnValidationService } from "./validation/bpmn-validation.service";

/** Narrowest the Form Preview may be dragged. */
const PREVIEW_MIN_WIDTH = 300;

/** Never let the preview take more than this share of the editor row. */
const PREVIEW_MAX_SHARE = 0.5;

/** Default Form Preview width, before the user drags its tab. */
const PREVIEW_DEFAULT_WIDTH = 400;

/**
 * Width of the vertical "Preview Form" strip. It sits between the Form
 * Definition and the preview itself, so it is subtracted from the preview's
 * share of the row to get the preview's own width.
 */
const PREVIEW_TAB_WIDTH = 34;

/**
 * Fallback width for form-js's Form Settings panel, used until the real one
 * has been measured. Must match form-js's own `--properties-panel-width`
 * default, which is what the CSS would otherwise fall back to.
 */
const FORM_SETTINGS_FALLBACK_WIDTH = 300;

/**
 * Fallback width of form-js's Components palette, matching its own
 * `--palette-width` default. Used to indent the "Form definition" caption to
 * the canvas's left edge before the real measurement lands.
 */
const FORM_PALETTE_FALLBACK_WIDTH = 270;

/** Bounds for the bottom JSON Schema panel. */
const JSON_MIN_HEIGHT = 120;
const JSON_MAX_SHARE = 0.6;

/**
 * How far the pointer must travel before a press counts as a drag rather than a
 * click. A couple of pixels of jitter is what most people do while clicking.
 */
const DRAG_SLOP = 3;
const JSON_DEFAULT_HEIGHT = 220;

/** Keeps a dragged panel size inside its lower and upper bounds. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * The modeler screen. It hosts three interchangeable canvases - bpmn-js,
 * dmn-js and form-js - and swaps between them on `session.mode()`.
 *
 * The mode owns which document is loaded; this component only wires the chrome
 * (toolbar, details panel, validation, file commands) around it, so each canvas
 * stays a self-contained wrapper that no other component has to know about.
 *
 * Each canvas is destroyed when the mode changes and recreated on the way back,
 * which is why it re-reads the document from the session on every mount.
 */
@Component({
  selector: "app-bpmn-modeler-page",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatSnackBarModule,
    MatDialogModule,
    MatTabsModule,
    MatProgressSpinnerModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    MatDividerModule,
    BpmnCanvasComponent,
    DmnCanvasComponent,
    DmnInputPickerComponent,
    FormCanvasComponent,
    FormHeaderComponent,
    ServicePickerComponent,
    ServiceTypePickerComponent,
    FormPreviewComponent,
    CodePanelComponent,
    ModelerToolbarComponent,
    TabStripComponent,
    FormPagesComponent,
    PropertiesPanelComponent,
    SimulationPanelComponent,
    ProblemsPanelComponent,
    StartScreenComponent,
  ],
  providers: [BpmnSimulationService, BpmnValidationService],
  template: `
    <!--
      No document is open yet (a fresh load, or after Close Diagram). The
      editor chrome is only meaningful with a document behind it, so show the
      start screen instead of an empty frame - otherwise the page renders as
      a blank space and it looks like the app failed to boot.
    -->
    <app-start-screen *ngIf="!session.mode()"></app-start-screen>

    <ng-container *ngIf="session.mode() as mode">
      <app-modeler-toolbar
        [name]="displayName()"
        [fileName]="session.fileName()"
        [version]="displayVersion()"
        [bound]="workflowBound()"
        [workflowServiceName]="workflowServiceName()"
        [workflowStatus]="workflowStatus()"
        [workflowDirty]="session.hasDirtyTab()"
        [workflowBusy]="lifecycleBusy()"
        [busyAction]="busyAction() ?? ''"
        [publishDisabled]="publishDisabled()"
        [publishDisabledReason]="publishDisabledReason()"
        [deployDisabled]="deployBlocked()"
        [panelVisible]="panelVisible()"
        (nameChange)="rename($event)"
        (back)="closeDocument()"
        (undo)="undo()"
        (redo)="redo()"
        (zoomIn)="zoom(1)"
        (zoomOut)="zoom(-1)"
        (zoomReset)="zoomReset()"
        (openFile)="openFile()"
        (exportXml)="exportXml()"
        (exportSvg)="exportSvg()"
        (exportDmnXml)="exportDmnXml()"
        (exportDmnSvg)="exportDmnSvg()"
        (save)="saveWorkflow()"
        (saveAs)="saveAs()"
        (publishWorkflow)="publishWorkflow()"
        (deployTest)="deployTest()"
        (togglePanel)="panelVisible.set(!panelVisible())"
      ></app-modeler-toolbar>

      <!--
        One chip per open document, above the canvas. Every New File / Open File /
        Open Recent / Open Example adds one, and clicking a chip switches to it -
        see activateTab, which is the only thing that changes which document the
        editors show.
      -->
      <app-tab-strip
        [tabs]="tabRows()"
        (activate)="activateTab($event)"
        (close)="closeTab($event)"
        (reorder)="session.moveTab($event.from, $event.to)"
        (create)="onCreateTab($event)"
        (rename)="onTabRename($event)"
      ></app-tab-strip>

      <!--
        FORM: form-js draws no chrome of its own, so the form's own header -
        its title and the preview toggle - sits above it, the way Camunda
        Modeler frames its form editor.
      -->
      <app-form-header
        *ngIf="mode === 'form'"
        [name]="displayName()"
        [previewVisible]="previewVisible()"
        [formKey]="session.formDocument()?.formKey"
        [version]="session.formDocument()?.version"
        (nameChange)="rename($event)"
        (togglePreview)="togglePreview()"
      ></app-form-header>

      <div
        #layout
        class="layout"
        [class.layout--with-panel]="sidePaneVisible() && !sourceViewActive()"
        [class.layout--form]="mode === 'form'"
        [class.layout--source-view]="sourceViewActive()"
      >
        <!--
          BPMN and DMN bring their own everything, so the row is just the canvas.
        -->
        <main
          class="canvas-pane"
          #canvasPane
          [style.--preview-slot-w.px]="previewSlotWidth()"
          [style.--preview-pane-w.px]="previewPaneWidth()"
          [style.--settings-w.px]="settingsWidth()"
          [style.--palette-w.px]="paletteWidth()"
        >
          <!-- BPMN: bpmn-js owns its palette, so the details panel is ours. -->
          <app-bpmn-canvas
            *ngIf="mode === 'bpmn'"
            [hidden]="sourceViewActive()"
            [initialXml]="bpmnXml()"
            (modelerReady)="onModelerReady($event)"
            (selectionChanged)="onSelectionChanged($event)"
            (diagramChanged)="onDiagramChanged()"
            (importError)="onImportError($event)"
          ></app-bpmn-canvas>

          <!-- DMN: dmn-js ships its own properties panel inside the modeler. -->
          <app-dmn-canvas
            *ngIf="mode === 'dmn'"
            [initialXml]="dmnXml()"
            (modelerReady)="onDmnReady($event)"
            (selectionChanged)="onDmnSelectionChanged($event)"
            (diagramChanged)="onDmnChanged()"
            (importError)="onImportError($event)"
            (columnSelected)="onDmnColumnSelected($event)"
          ></app-dmn-canvas>
          <app-dmn-input-picker
            *ngIf="mode === 'dmn' && !sourceViewActive()"
            class="dmn-input-picker-float"
            [selectedClause]="activeDmnColumn()"
            [catalog]="dmnInputCatalog()"
            [modeler]="dmnModeler"
            [formSourceLabel]="dmnFormSourceLabel()"
            [hasForm]="dmnHasForm()"
          ></app-dmn-input-picker>
          <style>
            .dmn-input-picker-float { position: absolute; right: 12px; top: 48px; width: 320px; max-height: calc(100% - 60px); overflow: auto; background: #fff; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,.15); z-index: 1000; }
          </style>


          <!--
            FORM: form-js renders palette + canvas + properties panel itself,
            so it takes the whole row. Same split as the preview: @if owns the
            mode, @defer keeps form-js out of the eager bundle.
          -->
          @if (mode === 'form') {
            <!-- Wizard page navigator: add / rename / reorder / delete pages. -->
            <app-form-pages
              [schema]="formSchema()"
              (action)="onFormPagesAction($event)"
            ></app-form-pages>

            @defer (on immediate) {
              <app-form-canvas
                [hidden]="sourceViewActive()"
                [schema]="formInput()"
                (editorReady)="onFormEditorReady($event)"
                (schemaChanged)="onFormSchemaChanged()"
                (importError)="onImportError($event)"
              ></app-form-canvas>
            } @placeholder {
              <div class="canvas-loading">
                <mat-spinner diameter="36"></mat-spinner>
                <span>Loading form editor…</span>
              </div>
            }

            <!--
              The "Form definition" section header, sitting directly above the
              drop area it names - the main white region where Text fields,
              Text areas and File pickers are dragged in.

              It cannot be nested inside the canvas itself: that region is
              form-js's .fjs-form-container, which the library creates and owns,
              and there is no slot to put our own element into. So it is placed
              here, immediately after the editor, and sized to line up with the
              canvas column exactly - the left inset skips form-js's 270px
              palette, the right inset skips the Form Settings pane and the
              preview dock. Both widths are custom properties measured from the
              live DOM, so the header stays glued to the canvas even when those
              panes are resized. It is a sibling of the editor rather than a
              child, so it adds no padding and cannot interfere with the drop
              target's own hit area.

              Sentence case, per the design: the form header bar owns the
              document's *name*, this owns the *section's* name.
            -->
            <div class="form-canvas-header">Form definition</div>

            <!--
              FORM PREVIEW, wedged between the Form Definition and the Form
              Settings so the reading order stays
              [Components | Form Definition | Preview Form | Form Settings].

              Those first, second and fourth panes are form-js's own - its editor
              is a single flex row (palette 270px | canvas flex:1 | settings
              300px) and it offers no slot to put anything else into. So rather
              than fight the flex row, we open a gap in it: a left margin on
              .fjs-properties-panel-container pushes the settings pane right and
              starves the canvas, and this absolutely positioned dock - taken out
              of flow, anchored to the canvas pane's right edge minus the
              measured settings width - drops into exactly that gap. Widths come
              from custom properties rather than inline styles so the CSS owns
              the arithmetic; --settings-w has a fallback matching form-js's own
              --properties-panel-width, so the first paint is right before the
              measurement lands.

              Two blocks, because the two halves of the dock have opposite needs.
              The tab is plain Material and must be visible immediately - it is
              the control that opens the preview - so it renders eagerly. The
              preview itself pulls in ~1 MB of form-js viewer that must stay out
              of the eager chunk, so it is the deferred one. Folding the viewer
              into the editor's defer block instead would have been simpler and
              would have cost a second eager chunk: main.js went 3.79 MB to
              4.73 MB the first time this was written without it.

              Both are @if for the *mode* and @defer for the *bundle*. A "when"
              trigger is one-way, so a defer block that had loaded once stayed
              mounted for the rest of the session - it followed the user into
              BPMN and DMN mode, where its panes broke the canvas grid - and a
              plain @if would have pulled form-js into main.
            -->
            <div class="preview-dock">
              <!--
                The vertical "Form Preview" strip: click it to show the preview,
                click it again - or press the >| close button in the preview's
                own header - to hide it. It never disappears, so the preview is
                always one click away. It doubles as the grab strip that
                resizes the boundary with the Form Definition.
              -->
              <div
                class="preview-tab"
                role="separator"
                aria-orientation="vertical"
                [attr.aria-valuenow]="previewVisible() ? previewWidth() : 0"
                [attr.aria-label]="
                  previewVisible() ? 'Form Preview' : 'Show Form Preview'
                "
                [matTooltip]="
                  previewVisible()
                    ? 'Drag to resize, click to close the preview'
                    : 'Show Form Preview'
                "
                matTooltipPosition="left"
                (pointerdown)="startPreviewResize($event)"
                (click)="togglePreviewFromTab()"
              >
                <span class="preview-tab__label">Form Preview</span>
              </div>

              @if (previewVisible()) {
                @defer (on immediate) {
                  <aside class="preview-pane">
                    <app-form-preview
                      [schema]="formSchema()"
                      [empty]="formIsEmpty()"
                      (close)="previewVisible.set(false)"
                    ></app-form-preview>
                  </aside>
                }
              }
            </div>
          }
        </main>

      <!--
        Full-panel source view (XML/JSON). Positioned absolutely on top of the
        canvas so bpmn-js/dmn-js/form-js can always render into the canvas
        (never display:none). The code-panel provides its own header and pinned
        action bar; the editor stretches between them.
        The canvas-pane is position: relative so this absolutely positioned pane
        fills it exactly.
      -->
        @if (sourceViewActive()) {
          <div class="source-view-pane">
            <app-code-panel
              [title]="sourceViewTitle()"
              [kind]="sourceViewKind()"
              [language]="sourceViewLanguage()"
              [value]="currentCodeValue()"
              [issues]="codeIssues()"
              [modified]="codeModified()"
              [statusText]="codeStatusText()"
              [readOnly]="isReadOnly()"
              [onUserEdit]="onUserEdit"
              (close)="switchToDiagram()"
              (apply)="applyCodePanel()"
              (revert)="revertCodePanel()"
              (format)="formatCodePanel()"
              (importFiles)="importCodeFiles($event)"
              (valueChange)="onCodeContentChange($event)"
            ></app-code-panel>
          </div>
        }

        <aside class="side-pane" *ngIf="sidePaneVisible() && !sourceViewActive()">
          <mat-tab-group
            animationDuration="150ms"
            [(selectedIndex)]="tabIndex"
          >
            <mat-tab label="Properties">
              <app-properties-panel
                [modeler]="modeler"
                [element]="selectedElement"
              ></app-properties-panel>
            </mat-tab>
            <mat-tab label="Run">
              <app-simulation-panel
                [modeler]="modeler"
                [definitionId]="bpmnDocument()?.id ?? ''"
              ></app-simulation-panel>
            </mat-tab>
            <mat-tab label="Problems">
              <app-problems-panel
                [issues]="allIssues()"
                (select)="focusIssue($event)"
              ></app-problems-panel>
            </mat-tab>
          </mat-tab-group>
        </aside>
      </div>

      <!--
        JSON toggle: the complete JSON Schema of the Form Definition, docked
        above the bottom bar and toggled from it - the same place Camunda
        Modeler keeps its JSON view.

        Structural @if rather than @defer: a defer block is a one-way trigger,
        so once it has loaded, flipping the condition back to false leaves it
        mounted - the panel could be opened but never closed. Nothing is lost
        by not deferring it: this panel is plain Material plus the same
        toJsonSchema call the deploy path already makes eagerly, so it drags no
        form-js code into the initial bundle. It is re-created on every open, so
        it always mirrors the current document.
      -->
      <!--
        Form documents are anchored to a catalog service, which the backend
        requires before the first deploy. In BPMN/DMN mode that belongs in the
        properties panel; forms have no such panel, so it gets its own strip.

        The service type is optional and scoping, not cosmetic: the backend keys
        a form on (serviceId, serviceType) and allows exactly one published
        version per pair, so a per-type form (a passport RENEWAL form) and a
        service-wide one are different documents that must be deployed from
        separate saves.
      -->
      <div class="form-retired-banner" *ngIf="mode === 'form' && !packagePinnedOpen() && formDocument()?.status === 'RETIRED' && currentPublishedForm() as pub">
        This version is retired. Current published: v{{ pub.version }}.
        <button mat-stroked-button type="button" (click)="loadServerForm(pub.id)">Open current v{{ pub.version }}</button>
      </div>
      <div class="form-meta" *ngIf="mode === 'form' && formDocument() as form">
        <div role="tablist" class="view-tabs">
          <button
            role="tab"
            [attr.aria-selected]="currentViewMode() === 'diagram'"
            [class.view-tab--active]="currentViewMode() === 'diagram'"
            [matTooltip]="
              currentViewMode() === 'diagram'
                ? 'Switch to the JSON source view'
                : 'Switch back to the form designer'
            "
            (click)="switchToDiagram()"
          >
            <mat-icon>view_list</mat-icon> Designer
          </button>
          <button
            role="tab"
            [attr.aria-selected]="currentViewMode() === 'source'"
            [class.view-tab--active]="currentViewMode() === 'source'"
            [matTooltip]="
              currentViewMode() === 'source'
                ? 'Switch back to the form designer'
                : 'Switch to the JSON source view'
            "
            (click)="switchToSource()"
          >
            <mat-icon>code</mat-icon> JSON
          </button>
        </div>
        <mat-divider vertical></mat-divider>

        <app-service-picker
          [value]="form.serviceId ?? null"
          (valueChange)="onFormServiceChange($event ?? '')"
          (serviceChange)="onFormServiceSelected($event)"
          matTooltip="Choose the public service this form is for. Use the form key in a user task's form binding."
        ></app-service-picker>
        <app-service-type-picker
          [serviceId]="form.serviceId ?? null"
          [value]="form.serviceType ?? null"
          [existingForms]="serverFormsForSelectedService()"
          (valueChange)="onFormServiceTypeChange($event ?? '')"
          (openExisting)="loadServerForm($event.id)"
        ></app-service-type-picker>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Form key</mat-label>
          <input
            matInput
            [ngModel]="form.formKey ?? ''"
            (ngModelChange)="onFormKeyChange($event)"
            placeholder="slug of the title"
          />
        </mat-form-field>


        <span
          class="form-meta__status"
          *ngIf="form.status"
          [class.form-meta__status--published]="form.status === 'PUBLISHED'"
          [matTooltip]="
            form.status === 'PUBLISHED'
              ? 'Published - a package may reference this form'
              : 'Draft - a package may not reference this form until it is published'
          "
        >
          {{ form.status }}
        </span>

        <span class="spacer"></span>

        <button
          mat-icon-button
          [matMenuTriggerFor]="serverFormsMenu"
          (menuOpened)="refreshServerForms()"
          matTooltip="Open a form stored on the server"
        >
          <mat-icon>cloud_download</mat-icon>
        </button>
        <mat-menu #serverFormsMenu="matMenu">
          <button mat-menu-item (click)="refreshServerForms()">
            <mat-icon>refresh</mat-icon>
            Reload list
          </button>
          <button
            mat-menu-item
            *ngFor="let serverForm of serverForms()"
            (click)="loadServerForm(serverForm.id)"
          >
            <mat-icon>description</mat-icon>
            {{ serverForm.title || "Form " + serverForm.id }}
            · v{{ serverForm.version }} · {{ serverForm.status }}
          </button>
          <p class="form-meta__empty" *ngIf="!serverForms().length">
            No forms on the server yet.
          </p>
        </mat-menu>

        <button mat-stroked-button color="primary" (click)="deployForm()" [disabled]="session.deploying()">
          <mat-icon>save</mat-icon>
          Save
        </button>
        <button
          mat-raised-button
          color="accent"
          [disabled]="!form.serverId || session.deploying()"
          [matTooltip]="
            form.serverId
              ? 'Publish this version so a package can reference it'
              : 'Save a draft first'
          "
          (click)="publishForm()"
        >
          <mat-icon>publish</mat-icon>
          Publish
        </button>
      </div>

      <!--
        BPMN & DMN bottom status bar: contains the bottom-left XML toggle icon button,
        matching the Form definition JSON toggle placement.
      -->
      <!-- DMN bottom bar -->
      <div class="form-meta" *ngIf="mode === 'dmn' && dmnDocument() as dmn">
        <div role="tablist" class="view-tabs">
          <button
            role="tab"
            [attr.aria-selected]="currentViewMode() === 'diagram'"
            [class.view-tab--active]="currentViewMode() === 'diagram'"
            [matTooltip]="
              currentViewMode() === 'diagram'
                ? 'Switch to the XML source view'
                : 'Switch back to the decision table'
            "
            (click)="switchToDiagram()"
          >
            <mat-icon>view_list</mat-icon> Diagram
          </button>
          <button
            role="tab"
            [attr.aria-selected]="currentViewMode() === 'source'"
            [class.view-tab--active]="currentViewMode() === 'source'"
            [matTooltip]="
              currentViewMode() === 'source'
                ? 'Switch back to the decision table'
                : 'Switch to the XML source view'
            "
            (click)="switchToSource()"
          >
            <mat-icon>code</mat-icon> XML
          </button>
        </div>
        <mat-divider vertical></mat-divider>
        <span class="form-meta__key">Decision key: {{ dmn.dmnKey || dmn.decisionTableId }}</span>
        <span class="form-meta__status" [class.form-meta__status--published]="dmn.status === 'PUBLISHED' || dmn.deployed">
          {{ (dmn.status === 'PUBLISHED' || dmn.deployed) ? 'PUBLISHED' : 'DRAFT' }}
        </span>
        <span class="form-meta__version" *ngIf="dmn.version">Version: v{{ dmn.version }}</span>
        <span class="spacer"></span>
        <button mat-icon-button (click)="exportDmnXml()" matTooltip="Download the .dmn file"><mat-icon>file_download</mat-icon></button>
        <button mat-stroked-button color="primary" (click)="deployDmn()" [disabled]="session.deploying()"><mat-icon>save</mat-icon> Save</button>
        <button mat-raised-button color="accent" [disabled]="!dmn.serverId || session.deploying()" (click)="publishDmn()"><mat-icon>publish</mat-icon> Publish</button>
      </div>

      <!-- BPMN bottom status bar -->
      <div class="diagram-meta" *ngIf="mode === 'bpmn'">
        <div role="tablist" class="view-tabs">
          <button
            role="tab"
            [attr.aria-selected]="currentViewMode() === 'diagram'"
            [class.view-tab--active]="currentViewMode() === 'diagram'"
            [matTooltip]="
              currentViewMode() === 'diagram'
                ? 'Switch to the XML source view'
                : 'Switch back to the diagram'
            "
            (click)="switchToDiagram()"
          >
            <mat-icon>view_list</mat-icon> Diagram
          </button>
          <button
            role="tab"
            [attr.aria-selected]="currentViewMode() === 'source'"
            [class.view-tab--active]="currentViewMode() === 'source'"
            [matTooltip]="
              currentViewMode() === 'source'
                ? 'Switch back to the diagram'
                : 'Switch to the XML source view'
            "
            (click)="switchToSource()"
          >
            <mat-icon>code</mat-icon> XML
          </button>
          <button
            mat-icon-button
            matTooltip="Paste XML from clipboard and switch to diagram"
            (click)="pasteXmlFromClipboard()"
          >
            <mat-icon>content_paste</mat-icon>
          </button>
        </div>
        <mat-divider vertical></mat-divider>

        <span class="diagram-meta__hint">
          {{ viewCaption() }}
        </span>
      </div>
    </ng-container>
  `,
  styles: [
    `
      /*
        The shell is [menu | page | status bar] in one 100vh column, so the page
        must take what is left rather than claim the whole viewport - which it
        used to do, pushing 40px (and now 68px) past the bottom edge.
      */
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-height: 0;
        overflow: hidden;
      }
      .layout {
        flex: 1 1 auto;
        min-height: 0;
        display: grid;
        grid-template-columns: 1fr;
        grid-template-rows: minmax(0, 1fr);
        position: relative;
      }
      .layout--with-panel {
        grid-template-columns: 1fr 340px;
      }
      /*
        Form mode needs no layout of its own: form-js lays out Components, Form
        Definition and Form Settings as one flex row that fills the canvas pane.
        The Form Preview is not form-js's to place, so the canvas pane keeps the
        default grid and the preview is docked over a gap opened inside it - see
        .preview-dock.
      */
      .layout--form .canvas-pane {
        flex: 1 1 auto;
        /* Height of the caption band reserved above the form-js editor. Read by
           the caption, the editor's top offset and the preview dock so the
           three can never drift apart. */
        --form-canvas-header-h: 40px;
      }
      /*
        Reserve a band at the top of the editor for the "Form definition"
        caption. The whole form-js editor is pushed down by the caption's height
        (not just the canvas column) so no pane is left hanging into it; the
        caption itself is inset to the canvas column's own width, so the extra
        band simply reads as empty header space above the palette and settings
        panes - which is how a section header over a canvas normally looks.

        Only the Angular host is offset, never the form-js element inside it:
        the two nest, so styling both would stack the margins and push the
        editor twice as far down as the caption is tall. The height is reduced by
        the same amount to make room rather than to overflow.
      */
      .layout--form .canvas-pane app-form-canvas {
        margin-top: var(--form-canvas-header-h);
        height: calc(100% - var(--form-canvas-header-h));
      }
      /*
        Open the gap. form-js's row is [palette | canvas flex:1 | settings], so a
        left margin on the settings pane starves the canvas by exactly the
        preview's share and pushes the settings pane right, leaving the space
        between them free. flex:1 on the canvas means it absorbs the loss and
        form-js re-lays out the form on its own; nothing else in the row moves.
        Needs ::ng-deep: the target lives inside the form-js editor's own DOM,
        which our emulated encapsulation cannot reach.
      */
      .layout--form .canvas-pane ::ng-deep .fjs-properties-panel-container {
        margin-left: var(--preview-slot-w, 34px);
      }
      /*
        The preview assembly, taken out of flow and dropped into that gap:
        anchored to the canvas pane's right edge, offset by the measured width of
        the Form Settings pane so it sits immediately to its left. Widths are
        driven by the custom properties bound on .canvas-pane; the fallbacks
        match PREVIEW_TAB_WIDTH and form-js's --properties-panel-width so the
        layout is correct even before the measurement lands.
      */
      .preview-dock {
        position: absolute;
        top: var(--form-canvas-header-h);
        bottom: 0;
        right: var(--settings-w, 300px);
        width: var(--preview-slot-w, 34px);
        display: flex;
        flex-direction: row;
        z-index: 3;
        pointer-events: none;
      }
      .preview-dock > * {
        pointer-events: auto;
      }
      /*
        The "Form definition" caption, lined up with the drop area it names.
        Absolutely positioned against the canvas pane and inset by the widths of
        the panes it must not overlap: form-js's palette on the left (measured),
        then the Form Settings pane plus the preview dock on the right. Because
        it is inset by those same custom properties the preview slot and settings
        pane are driven by, it tracks both when they open, close and resize.
      */
      .form-canvas-header {
        position: absolute;
        top: 0;
        left: var(--palette-w, 270px);
        right: calc(var(--settings-w, 300px) + var(--preview-slot-w, 34px));
        z-index: 2;
        height: var(--form-canvas-header-h);
        display: flex;
        align-items: center;
        padding: 0 16px;
        background: #fff;
        border-bottom: 1px solid rgba(0, 0, 0, 0.12);
        font-size: 13px;
        font-weight: 600;
        color: #333;
        /* Never intercept a drag meant for the canvas beneath it. */
        pointer-events: none;
        user-select: none;
      }
      .preview-pane {
        position: relative;
        display: flex;
        flex: 1 1 auto;
        min-width: 0;
        min-height: 0;
        background: #fff;
      }
      /*
        The vertical strip between the Form Definition and the preview. The label
        is set top-to-bottom with the glyphs rotated 90 degrees - the same
        treatment the Operate side lanes use - and the strip is both the click
        target that opens or closes the preview and the grab target that resizes
        it.
      */
      .preview-tab {
        flex: 0 0 34px;
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 0;
        border-right: 1px solid rgba(0, 0, 0, 0.12);
        background: #fafafa;
        cursor: col-resize;
        touch-action: none;
        user-select: none;
      }
      .preview-tab:hover {
        background: rgba(63, 81, 181, 0.08);
      }
      .preview-tab__label {
        writing-mode: vertical-rl;
        text-orientation: mixed;
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.02em;
        color: rgba(0, 0, 0, 0.55);
        white-space: nowrap;
      }
      .json-pane {
        position: relative;
        display: flex;
        flex-direction: column;
        flex: 0 0 auto;
        min-height: 0;
        border-top: 1px solid rgba(0, 0, 0, 0.12);
      }
      .json-pane app-form-json-panel {
        flex: 1 1 auto;
        min-height: 0;
        overflow: hidden;
      }
      /*
        The JSON splitter is a 6px grab strip centred on the pane edge rather
        than eating into it, so the panel keeps exactly the height it is told.
        (The vertical grab strip is gone: the Form Preview tab is that handle.)
      */
      .splitter {
        position: absolute;
        z-index: 2;
        background: transparent;
        touch-action: none;
      }
      .splitter:hover {
        background: rgba(63, 81, 181, 0.35);
      }
      .splitter--horizontal {
        left: 0;
        right: 0;
        top: -3px;
        height: 6px;
        cursor: row-resize;
      }
      .canvas-pane {
        position: relative;
        min-width: 0;
        min-height: 0;
        background: #f0f1f5;
        overflow: hidden;
      }
      .canvas-loading {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        height: 100%;
        color: rgba(0, 0, 0, 0.55);
        font-size: 13px;
      }
      .side-pane {
        border-left: 1px solid rgba(0, 0, 0, 0.1);
        background: #fafafa;
        display: flex;
        flex-direction: column;
        min-height: 0;
      }
      /*
        The details panel and its Run/Problems siblings must scroll: the side
        pane has a fixed height, so the tab group and its body have to be told
        to fill and overflow rather than grow. Without this the single grid row
        sized to the tallest content, the lower sections (e.g. a user task's
        Form Id) were clipped by :host's overflow:hidden, and .panel's own
        overflow never engaged because it was never height-constrained.
      */
      .side-pane > mat-tab-group {
        flex: 1 1 auto;
        min-height: 0;
        display: flex;
        flex-direction: column;
      }
      ::ng-deep .side-pane .mat-mdc-tab-body-wrapper {
        flex: 1 1 auto;
        min-height: 0;
      }
      ::ng-deep .side-pane .mat-mdc-tab-body-content {
        overflow-y: auto;
      }
      .form-meta {
        display: flex;
        align-items: center;
        gap: 12px;
        flex: 0 0 auto;
        flex-wrap: wrap;
        padding: 6px 12px;
        border-top: 1px solid rgba(0, 0, 0, 0.1);
        background: #fafafa;
      }
      .form-meta mat-form-field,
      .form-meta app-service-picker,
      .form-meta app-service-type-picker {
        min-width: 200px;
        flex: 0 1 260px;
      }
      .form-meta__hint {
        font-size: 11px;
        color: rgba(0, 0, 0, 0.5);
      }
      .form-meta__status {
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        padding: 3px 8px;
        border-radius: 10px;
        background: rgba(0, 0, 0, 0.08);
        color: rgba(0, 0, 0, 0.6);
        white-space: nowrap;
      }
      .form-meta__key,
      .form-meta__version {
        font-size: 12px;
        color: rgba(0, 0, 0, 0.7);
        margin-right: 8px;
        white-space: nowrap;
      }
      .form-meta__status--published {
        background: #e6f4ea;
        color: #1e6b34;
      }
      .form-meta__empty {
        font-size: 12px;
        color: rgba(0, 0, 0, 0.5);
        margin: 0;
        padding: 10px 16px;
      }
      .json-toggle {
        font-size: 12px;
        flex: 0 0 auto;
      }
      .json-toggle ::ng-deep .mdc-button__label {
        gap: 6px;
      }
      .json-toggle--active {
        background: rgba(63, 81, 181, 0.12);
      }
      .diagram-meta {
        display: flex;
        align-items: center;
        gap: 12px;
        flex: 0 0 auto;
        padding: 6px 12px;
        border-top: 1px solid rgba(0, 0, 0, 0.1);
        background: #fafafa;
      }
      .diagram-meta__hint {
        font-size: 11px;
        color: rgba(0, 0, 0, 0.5);
      }
      .xml-toggle {
        font-size: 12px;
        flex: 0 0 auto;
      }
      .xml-toggle ::ng-deep .mdc-button__label {
        gap: 6px;
      }
      .xml-toggle--active {
        background: rgba(63, 81, 181, 0.12);
      }
      .xml-pane {
        position: relative;
        display: flex;
        flex-direction: column;
        flex: 0 0 auto;
        min-height: 0;
        border-top: 1px solid rgba(0, 0, 0, 0.12);
      }
      .xml-pane app-xml-panel {
        flex: 1 1 auto;
        min-height: 0;
        overflow: hidden;
      }
      .spacer {
        flex: 1;
      }

      /* Source view: full-panel code editor absolutely positioned on top of the
         canvas so bpmn-js/dmn-js can always render into the canvas behind it. */
      .source-view-pane {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        background: #fff;
        z-index: 2;
      }
      .source-view-pane app-code-panel {
        flex: 1 1 auto;
        min-height: 0;
        overflow: hidden;
      }

      /* View tab strip at bottom-left: Diagram / XML (or JSON). */
      .view-tabs {
        display: flex;
        align-items: center;
        gap: 0;
        flex: 0 0 auto;
      }
      .view-tabs [role="tab"] {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 6px 14px;
        font-size: 12px;
        color: rgba(0, 0, 0, 0.7);
        background: transparent;
        border: none;
        border-bottom: 2px solid transparent;
        cursor: pointer;
        outline: none;
      }
      .view-tabs [role="tab"]:hover {
        background: rgba(0, 0, 0, 0.04);
      }
      .view-tabs [role="tab"][aria-selected="true"],
      .view-tabs [role="tab"].view-tab--active {
        color: #1976d2;
        font-weight: 600;
        border-bottom: 2px solid #1976d2;
        background: rgba(63, 81, 181, 0.08);
      }
      .view-tabs [role="tab"] mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
      }

      /* Caption next to the view tabs. */
      .view-tabs__caption {
        font-size: 12px;
        color: rgba(0, 0, 0, 0.7);
        white-space: nowrap;
        margin-left: 12px;
      }

      /* When source view is active, the layout still fills the screen but the
         canvas is hidden via [hidden]. The source-view-pane fills the canvas-pane. */
    `,
  ],
})
export class BpmnModelerPageComponent implements OnInit, OnDestroy {
  private readonly shell = inject(AppShellService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly customWorkflow = inject(CustomWorkflowService);
  private readonly files = inject(WorkflowFileService);
  private readonly zone = inject(NgZone);

  readonly session = inject(WorkflowSessionService);
  readonly validation = inject(BpmnValidationService);

  readonly bpmnDocument = this.session.bpmnDocument;
  readonly dmnDocument = this.session.dmnDocument;
  readonly formDocument = this.session.formDocument;

  readonly panelVisible = signal(true);
  readonly tabIndex = signal(0);

  /**
   * Findings from the backend's package validator - the cross-document checks
   * the diagram-local BPMN validation cannot make (DMN input bindings, form
   * field reachability, formKey resolvability). They only arrive from a
   * "Deploy Process Model" run, so they live beside `validation.issues()`
   * rather than inside it, and are cleared on the next attempt.
   */
  readonly packageIssues = signal<ValidationIssue[]>([]);

  /** Everything the Problems tab lists: local diagnostics first, package findings after. */
  readonly allIssues = computed(() => [
    ...this.validation.issues(),
    ...this.packageIssues(),
  ]);

  /**
   * The toolbar's lifecycle segment, read straight off the session: which catalog
   * service the three open documents belong to (File > New File > Package), where the
   * server-side package stands, and whether the two verbs may act.
   *
   * <p>An unbound document has no package and no service, so the chip shows the
   * file instead and Publish routes through the raw package deploy that has always
   * backed "Deploy Process Model".</p>
   */
  readonly workflowServiceName = computed(() => this.session.serviceBinding()?.serviceName ?? "");
  readonly workflowBound = computed(() => this.session.serviceBinding() !== null);

  /**
   * Effective lifecycle state, not just the stored package status: a PUBLISHED
   * package with edits back on screen reads as DRAFT until those edits are saved,
   * which is exactly when the next publish would ship them. A session with no
   * package at all is UNSAVED.
   */
  readonly workflowStatus = computed(() => {
    const pkg = this.session.workflowPackage();
    if (!pkg) return "UNSAVED";
    return this.session.hasDirtyTab() ? "DRAFT" : pkg.status;
  });

  /** Which lifecycle verb is in flight, so the spinner lands on the right button. */
  readonly busyAction = signal<"save" | "publish" | "test-deploy" | null>(null);
  readonly lifecycleBusy = computed(() => this.busyAction() !== null);

  /**
   * Publish is the process-model release, so it only runs from the BPMN diagram,
   * only when nothing else is in flight, and only once the diagram has no
   * error-level issue - the same gate the old Deploy button used, now explained
   * up front instead of after a click.
   */
  readonly publishDisabled = computed(
    () => this.session.mode() !== "bpmn" || this.lifecycleBusy() || this.deployBlocked(),
  );
  readonly publishDisabledReason = computed(() => {
    if (this.session.mode() !== "bpmn") {
      return "Open the BPMN diagram — the process model publishes from the diagram";
    }
    if (this.lifecycleBusy()) return "An operation is already in progress";
    const errors = this.validation.errorCount();
    if (errors > 0) {
      return `Fix ${errors} validation problem${errors === 1 ? "" : "s"} to publish`;
    }
    return "";
  });

  /**
   * Whether the Form Preview is docked between the Form Definition and the
   * Form Settings, and whether the JSON Schema is docked above the bottom bar.
   * Both default to the Camunda Modeler arrangement - preview open, JSON
   * collapsed - and both only render in form mode.
   *
   * <p>Each renders through structural control flow (`@if`), not a `@defer`
   * `when` trigger: a defer block that has loaded is never unloaded, so a
   * one-way trigger would make both panes impossible to close.</p>
   */
  readonly previewVisible = signal(true);
  readonly jsonVisible = signal(false);
  readonly dmnReadyVersion = signal(0);
  readonly selectedDmnClause = signal<any>(null);
  readonly dmnInputCatalog = computed(() => {
    const form = this.session.formDocument?.() ?? this.session.formDocument?.();
    const schema = (form as any)?.schema;
    if (!schema?.components) return [];
    const mapping = (form as any)?.variableMapping ?? {};
    return buildDmnVariableCatalog(schema, mapping);
  });
  readonly activeDmnColumn = computed(() => this.selectedDmnClause());
  readonly dmnHasForm = computed(() => this.dmnInputCatalog().length > 0);
  readonly dmnInputColumns = computed(() => {
    this.dmnReadyVersion();
    const m = this.dmnModeler;
    if (!m) return [];
    try {
      const viewer = m.getActiveViewer?.() ?? m;
      const sheet = viewer?.get?.("sheet");
      const root = sheet?.getRoot?.();
      const inputs = root?.input ?? root?.businessObject?.input ?? [];
      return Array.isArray(inputs) ? inputs : [];
    } catch { return []; }
  });
  readonly dmnFormSourceLabel = computed(() => (this.dmnHasForm() ? "From the open form" : "No form linked"));
  readonly xmlVisible = signal(false);
  readonly xmlHeight = signal(JSON_DEFAULT_HEIGHT);
  readonly xmlContent = signal("");

  /** Last applied code-panel text, used for Revert and "modified" detection. */
  readonly codeBaseline = signal("");
  /** Validation issues from the last check of the visible panel's text. */
  readonly codeIssues = signal<CodeIssue[]>([]);
  /** Form JSON panel text (serialized form-js document). */
  readonly jsonContent = signal("");
  /** Set while the page is applying code to a modeler, to suppress re-refresh. */
  private readonly applyingCode = signal(false);

  /** Per-tab view mode: "diagram" (visual editor) or "source" (XML/JSON code view). */
  readonly tabViewModes = signal<Record<string, "diagram" | "source">>({});

  /** Per-tab unapplied code content, so switching tabs preserves pending edits. */
  readonly tabUnappliedCode = signal<Record<string, string>>({});

  /** Set after switchToDiagram() successfully imports code, so reloadCanvasForActiveTab
   *  skips re-importing the (stale) session XML over the freshly imported content. */
  private readonly skipCanvasReload = signal<boolean>(false);

  /** Whether the active tab's editor is in source view. */
  readonly sourceViewActive = computed(() => {
    const id = this.session.activeTabId();
    return id ? this.tabViewModes()[id] === "source" : false;
  });

  /** The active tab's current view mode. */
  readonly currentViewMode = computed(() => {
    const id = this.session.activeTabId();
    return id ? (this.tabViewModes()[id] ?? "diagram") : "diagram";
  });

  /** Whether the current artifact is published/read-only. */
  readonly isReadOnly = computed(() => this.workflowStatus() === "PUBLISHED");

  /** Label for the source tab, depends on mode. */
  readonly sourceTabLabel = computed(() => {
    const mode = this.session.mode();
    if (mode === "form") return "JSON";
    return "XML";
  });

  /** Caption text shown next to the view tabs, reflects the active view. */
  readonly viewCaption = computed(() => {
    const mode = this.session.mode();
    const isSource = this.sourceViewActive();
    if (mode === "form") return isSource ? "Form JSON" : "Form designer";
    if (mode === "dmn") return isSource ? "DMN 1.3 XML" : "DMN 1.3 decision requirements diagram";
    return isSource ? "BPMN 2.0 XML" : "BPMN 2.0 process diagram";
  });

  /** The text currently shown in the visible code panel, or "" when none is open. */
  currentCodeValue(): string {
    const mode = this.session.mode();
    if (mode === "form") return this.jsonContent();
    if (mode === "bpmn" || mode === "dmn") return this.xmlContent();
    return "";
  }

  /** Whether the visible panel has unapplied edits. */
  readonly codeModified = computed(() => this.currentCodeValue() !== this.codeBaseline());

  /** Status line for the visible panel: "Valid", "Errors (n)", "Modified, not applied". */
  readonly codeStatusText = computed(() => {
    const issues = this.codeIssues();
    if (issues.length > 0) return `Errors (${issues.length})`;
    if (this.codeModified()) return "Modified, not applied";
    return "Valid";
  });

  /**
   * The identity of the open form document.
   *
   * The mode-tracking effect has to react to *which* document is open, not just
   * to the mode: opening a form from the server replaces the document without
   * leaving form mode, and the editor would otherwise keep rendering the
   * previous one. Tracking the id through a computed is what makes that safe -
   * the form document signal is replaced on every keystroke (the editor writes
   * back through it), and tracking it directly would push each keystroke
   * straight back into the editor input and wipe the field being typed in.
   */
  private readonly formDocumentId = computed(() => this.session.formDocument()?.id ?? null);

  /** The form definitions stored on the server, for the "open from server" menu. */
  readonly serverForms = signal<DeployedForm[]>([]);
  readonly currentPublishedForm = computed(() => {
    const form = this.session.formDocument();
    if (!form?.formKey) return null;
    return (this.serverForms() ?? []).find((f) => f.formKey === form.formKey && f.status === 'PUBLISHED' && f.id !== form.serverId) ?? null;
  });

  /** Width/height of the two docked panels, dragged by their splitters. */
  readonly previewWidth = signal(PREVIEW_DEFAULT_WIDTH);
  readonly jsonHeight = signal(JSON_DEFAULT_HEIGHT);

  /**
   * Width of the Form Preview itself: zero while it is closed, so the CSS
   * collapses it without needing a second class on the pane.
   */
  readonly previewPaneWidth = computed(() =>
    this.previewVisible() ? this.previewWidth() : 0,
  );

  /**
   * How much of the editor row the preview assembly takes - the vertical tab
   * plus, when open, the preview. This is the left margin added to form-js's
   * Form Settings pane, and it is what opens the gap the dock sits in.
   */
  readonly previewSlotWidth = computed(
    () => PREVIEW_TAB_WIDTH + this.previewPaneWidth(),
  );

  /**
   * Measured width of form-js's Form Settings pane, so the dock can be anchored
   * to its left edge. form-js does not expose this as an inheritable custom
   * property (it declares `--properties-panel-width` on the inner panel only),
   * and the pane is not user-resizable, so measuring it once per editor is
   * enough - the CSS fallback covers the frames before the measurement lands.
   */
  readonly settingsWidth = signal(FORM_SETTINGS_FALLBACK_WIDTH);

  /**
   * Measured width of form-js's Components palette. Used only to indent the
   * "Form definition" caption so it starts at the canvas's left edge rather than
   * the editor's. form-js declares `--palette-width` on the palette container
   * itself, which is not inherited by our sibling, so it is read from the live
   * element the same way the settings width is.
   */
  readonly paletteWidth = signal(FORM_PALETTE_FALLBACK_WIDTH);

  /**
   * The document handed to the form editor. Deliberately *not* the live
   * `session.formDocument().schema`: the editor owns the document while it is
   * mounted, and feeding `saveSchema()` output back would re-import on every
   * keystroke. It is only reassigned when a different form document is opened.
   */
  readonly formInput = signal<FormJsSchema>({ type: "default", keyed: true, components: [] });

  readonly bpmnXml = computed(() => this.bpmnDocument()?.xml ?? "");
  readonly dmnXml = computed(() => this.dmnDocument()?.xml ?? "");

  /**
   * The open documents, as the strip needs them: identity and state, never the
   * document body. Mapped rather than passed straight through so the strip
   * cannot reach the documents themselves and so its `kind` stays the closed
   * union the component declares.
   */
  readonly tabRows = computed<TabRow[]>(() =>
    this.session.tabs().map((tab) => ({
      id: tab.id,
      kind: tab.kind,
      name: tab.name,
      fileName: tab.fileName,
      dirty: tab.dirty,
      active: tab.active,
    })),
  );

  readonly displayName = computed(() => {
    const mode = this.session.mode();
    if (mode === "dmn") return this.dmnDocument()?.name ?? "";
    if (mode === "form") return this.formDocument()?.name ?? "";
    return this.bpmnDocument()?.name ?? "";
  });

  readonly displayVersion = computed(() => {
    const mode = this.session.mode();
    if (mode === "dmn") return this.dmnDocument()?.version ?? 1;
    if (mode === "form") return this.formDocument()?.version ?? 1;
    return this.bpmnDocument()?.version ?? 1;
  });

  /** Deploy is only gated on validation for BPMN; forms validate on the server. */
  readonly deployBlocked = computed(
    () => this.session.mode() === "bpmn" && this.validation.deployBlocked(),
  );

  /** form-js draws its own properties panel, so ours must stay out of the way. */
  readonly sidePaneVisible = computed(
    () => this.panelVisible() && this.session.mode() === "bpmn",
  );

  /**
   * The live form-js document, for the read-only consumers of it: the preview
   * and the JSON Schema panel.
   *
   * <p>Unlike {@link formInput}, tracking the session here is safe - neither
   * consumer writes the schema back, so this cannot loop. The preview
   * fingerprints what it receives and re-imports only on a real change, and the
   * JSON panel just re-prints the string.</p>
   */
  readonly formSchema = computed<FormJsSchema | null>(
    () => this.formDocument()?.schema ?? null,
  );

  /** True while the form holds no data-bearing fields worth previewing. */
  readonly formIsEmpty = computed(() => fieldKeys(this.jsonSchema()).length === 0);

  /** The deployable JSON Schema of the open form. */
  readonly jsonSchema = computed(() => toJsonSchema(this.formSchema() ?? { components: [] }));

  modeler: any = null;
  dmnModeler: any = null;
  formEditor: any = null;
  selectedElement: any = null;

  /**
   * The kind whose editor was on screen, so the transition effect knows which
   * document is being left behind.
   */
  private lastMode: WorkflowFileKind | null = null;

  /** The last form document handed to the editor, so a re-open is recognised. */
  private lastFormId: string | null = null;

  /**
   * The editor row and the whole screen, used as the measuring boxes the two
   * splitters drag against: the preview may not eat more than half the row, the
   * JSON panel may not eat more than `JSON_MAX_SHARE` of the screen.
   */
  @ViewChild("layout") layoutEl?: ElementRef<HTMLElement>;
  @ViewChild("canvasPane") canvasPane?: ElementRef<HTMLElement>;
  @ViewChild("formCanvas") formCanvas?: FormCanvasComponent;
  private readonly host = inject(ElementRef) as ElementRef<HTMLElement>;

  /**
   * Set by the drag helper when the pointer actually moved, so the click that
   * follows a resize is not also read as a toggle.
   */
  packagePinnedOpen = signal(false);
  private previewDragMoved = false;

  private readonly commands: ModelerMenuCommands = {
    newBpmnFile: () => this.newFile(),
    newDmnFile: () => this.newDmnFile(),
    newFormFile: () => this.newFormFile(),
    newWorkflow: () => this.newWorkflow(),
    openFile: (filterId) => this.openFile(filterId),
    openRecent: (recent) => this.openRecent(recent),
    openPackageFromServer: () => this.openPackageFromServer(),
    openExample: () => this.openExample(),
    openDmnExample: () => this.openDmnExample(),
    openFormExample: () => this.openFormExample(),
    save: () => this.saveWorkflow(),
    saveAs: () => this.saveAs(),
    saveAll: () => this.saveAll(),
    exportXml: () => this.exportXml(),
    exportSvg: () => this.exportSvg(),
    exportDmnXml: () => this.exportDmnXml(),
    exportDmnSvg: () => this.exportDmnSvg(),
    deployTest: () => this.deployTest(),
    publishWorkflow: () => this.publishWorkflow(),
    openProblems: () => this.showProblems(),
    startInstance: () => this.startInstance(),
      deployForm: () => this.deployForm(),
      publishForm: () => this.publishForm(),
      deployDmn: () => void this.deployDmn(),
      checkCallableDecisions: () => this.checkCallableDecisions(),
    undo: () => this.undo(),
    redo: () => this.redo(),
    zoom: (direction) => this.zoom(direction),
    zoomReset: () => this.zoomReset(),
    togglePanel: () => this.panelVisible.set(!this.panelVisible()),
    toggleFormPreview: () => this.togglePreview(),
    toggleFormJson: () => this.toggleJson(),
    toggleXml: () => void this.toggleXml(),
    openRunTab: () => this.tabIndex.set(1),
    closeDocument: () => this.closeDocument(),
  };

  constructor() {
    // Only `mode` is tracked deliberately. The form document changes on every
    // keystroke (`onFormSchemaChanged` writes it back to the session), so
    // tracking it here would push each saved schema straight back into the
    // editor input and re-import mid-edit. Reading it untracked means this
    // only runs when the *mode* changes, which is the transition we care
    // about: hand the newly opened document to a freshly created editor.
    //
    // Content is NOT captured here any more, and the reason is the tab model.
    // This effect runs *after* the session has already switched tabs, so by the
    // time it fires the outgoing tab is no longer the active one and its content
    // would land on the wrong tab. Capturing therefore happens explicitly, in
    // `captureActiveTab`, before whatever replaces or switches the document -
    // which is also the only place that can capture a switch between two tabs
    // of the same kind, since that never reaches this effect at all.
    //
    // `allowSignalWrites` is required, not decorative: handing the document to
    // the editor means writing `formInput`, and Angular 17 rejects a signal
    // write inside an effect by default (NG0600). Without it the effect threw
    // on the first form and never ran again, so switching to another form
    // while already in form mode silently left the previous document loaded.
    effect(
      () => {
        const mode = this.session.mode();
        // Tracked through the computed, so this fires on a new *document* as
        // well as a new mode - see formDocumentId.
        const formId = mode === "form" ? this.formDocumentId() : null;

        this.lastMode = mode;

        if (mode === "form") {
          this.xmlVisible.set(false);
          const form = untracked(() => this.session.formDocument());
          if (form && (this.lastFormId === null || this.lastFormId !== formId)) {
            this.formInput.set(form.schema);
          }
          this.lastFormId = formId;
          // The "open from server" menu is populated when form mode is entered,
          // so the strip does not fire a request per render.
          this.refreshServerForms();
          return;
        }
        this.jsonVisible.set(false);
        if (mode === null) {
          this.xmlVisible.set(false);
        }
        this.lastFormId = null;

        this.formEditor = null;
        this.modeler = null;
        this.dmnModeler = null;
      },
      { allowSignalWrites: true },
    );

    /*
     * The status bar lives outside this component, so the Problems tallies are
     * pushed up through the shell instead of being read from here. Pushing writes
     * another signal, which Angular rejects inside an effect without the flag -
     * same reason the effect above carries it.
     */
    effect(
      () => {
        let errors = 0;
        let warnings = 0;
        for (const issue of this.allIssues()) {
          if (issue.severity === "error") errors += 1;
          else warnings += 1;
        }
        this.shell.setProblems({ errors, warnings });
      },
      { allowSignalWrites: true },
    );
  }

  ngOnInit(): void {
    this.shell.registerCommands(this.commands);
  }

  /**
   * Makes the toolbar's and File menu's keyboard hints real. Ctrl/Cmd+S is Save,
   * Ctrl/Cmd+Shift+S is Save As; both go through the same session-aware routing
   * the menus use, so a bound workflow saves its server draft and a standalone
   * document writes its file. The event is claimed only when a document is open,
   * so the browser's own Ctrl+S is left alone on the start screen.
   */
  @HostListener("window:keydown", ["$event"])
  onGlobalKeydown(event: KeyboardEvent): void {
    const ctrl = event.ctrlKey || event.metaKey;
    // Ctrl+Alt+X toggles Diagram / Source view.
    if (ctrl && event.altKey && event.key.toLowerCase() === "x") {
      event.preventDefault();
      if (this.session.mode() === "form" || this.session.mode() === "bpmn" || this.session.mode() === "dmn") {
        if (this.sourceViewActive()) void this.switchToDiagram();
        else void this.switchToSource();
      }
      return;
    }
    if (!ctrl || event.altKey || this.session.mode() === null) return;
    if (event.key.toLowerCase() !== "s") return;
    event.preventDefault();
    if (event.shiftKey) void this.saveAs();
    else void this.saveWorkflow();
  }

  ngOnDestroy(): void {
    this.shell.unregisterCommands();
    this.formEditor?.destroy?.();
    this.formEditor = null;
  }

  // ---------------------------------------------------------------- documents

  /**
   * Serialises the document on screen into its tab, so the tab can be saved or
   * bundled without being switched back to.
   *
   * <p>This has to happen before *anything* that replaces the live document -
   * opening another document of the same kind, switching tabs, closing one - and
   * not only on the way out of a kind. That is the whole reason the tab model
   * carries content: bpmn-js and dmn-js hold their edits in the mounted editor
   * and never write them back to the session document, so a second BPMN tab would
   * otherwise silently discard everything typed into the first.</p>
   */
  private async captureActiveTab(): Promise<void> {
    const id = this.session.activeTabId();
    if (id === null) return;
    const content = await this.currentContent();
    this.session.setTabContent(id, content);
    // Which DMN view is on screen lives in the dmn-js manager, which the switch
    // is about to tear down, so it is captured alongside the content for the same
    // reason: it cannot be recovered once the editor is gone.
    if (this.session.mode() === "dmn") {
      this.session.setTabDmnView(id, this.currentDmnView());
    }
    // Content alone is not the whole tab: the strip reads the live document while
    // a tab is on screen and its snapshot once it is not, so a rename would
    // otherwise snap back to the old name the moment another document opens.
    this.session.snapshotActiveTab();
  }

  /**
   * Runs an action that replaces the live document with a newly opened one.
   *
   * <p>Three things have to happen, in this order: the outgoing tab's content is
   * captured while its editor still exists, the new document is created and
   * registered as a tab of its own, and the canvas is put in step. The last one is
   * not optional — opening a second diagram *of the same kind* changes no signal
   * the `*ngIf` watches, so without it the canvas would keep showing the document
   * that was open before, which is the same trap `activateTab` has to handle.</p>
   */
  private async openNew<T>(create: () => T): Promise<T> {
    await this.captureActiveTab();
    const previousKind = this.session.mode();
    const created = create();
    this.session.registerActiveTab();
    await this.reloadCanvasForActiveTab(previousKind);
    return created;
  }

  /**
   * Switches to another tab.
   *
   * <p>The outgoing tab's content is captured first, then the session loads the
   * target into the live signals. The canvases only re-import when the *kind*
   * changes, so the reload after a same-kind switch is done explicitly here -
   * see {@link reloadCanvasForActiveTab}.</p>
   */
  async activateTab(id: string): Promise<void> {
    if (id === this.session.activeTabId()) return;

    // Save the outgoing tab's view mode and any unapplied code.
    const outgoingId = this.session.activeTabId();
    if (outgoingId !== null) {
      this.tabViewModes.update((m) => ({ ...m, [outgoingId]: this.currentViewMode() }));
      const code = this.session.mode() === "form" ? this.jsonContent() : this.xmlContent();
      if (code && code.trim()) {
        this.tabUnappliedCode.update((c) => ({ ...c, [outgoingId]: code }));
      }
    }

    await this.captureActiveTab();
    const previousKind = this.session.mode();
    if (!this.session.activateTab(id)) return;

    // Restore the incoming tab's view mode. If it was in source view, restore
    // its unapplied code into the editor signals.
    const incomingMode = this.tabViewModes()[id] ?? "diagram";
    if (incomingMode === "source") {
      const savedCode = this.tabUnappliedCode()[id];
      if (savedCode !== undefined) {
        const mode = this.session.mode();
        if (mode === "form") {
          this.jsonContent.set(savedCode);
        } else {
          this.xmlContent.set(savedCode);
        }
        this.codeBaseline.set(savedCode);
        this.codeIssues.set([]);
      } else {
        // No saved code yet: generate from the current in-memory diagram.
        void this.switchToSource();
      }
    }

    await this.reloadCanvasForActiveTab(previousKind);
  }

  /**
   * Closes one tab, asking first when it has unsaved edits. Closing the active tab
   * activates a neighbour, so the canvas has to be brought in line exactly as it is
   * on a switch; closing an inactive one changes nothing on screen.
   */
  async closeTab(id: string): Promise<void> {
    const tab = this.session.tabs().find((candidate) => candidate.id === id);
    if (!tab) return;

    // A clean document closes silently, the way a desktop modeler does; only a
    // document with unsaved edits is worth stopping for. The prompt offers the
    // same three answers as Camunda Modeler: Save / Don't Save / Cancel.
    if (tab.dirty) {
      const choice = await firstValueFrom(
        this.dialog
          .open<DiscardChangesDialogComponent, DiscardChangesDialogData, CloseChoice>(
            DiscardChangesDialogComponent,
            { data: { name: tab.name }, width: "420px", autoFocus: false },
          )
          .afterClosed(),
      );
      if (choice !== "save" && choice !== "discard") return;
      if (choice === "save" && !(await this.saveTabForClose(id))) return;
    }

    const wasActive = id === this.session.activeTabId();
    const previousKind = this.session.mode();

    // Clean up per-tab state for the closed tab.
    this.tabViewModes.update((m) => {
      const { [id]: _, ...rest } = m;
      return rest;
    });
    this.tabUnappliedCode.update((c) => {
      const { [id]: _, ...rest } = c;
      return rest;
    });

    if (wasActive) await this.captureActiveTab();
    this.session.closeTab(id);
    if (!wasActive) return;

    if (this.session.activeTabId() === null) {
      // The last tab went: fall back to the start screen.
      this.panelVisible.set(true);
      this.tabIndex.set(0);
      this.resetFormViews();
      this.resetDiagramViews();
      return;
    }
    await this.reloadCanvasForActiveTab(previousKind);
  }

  /**
   * Saves one tab as "Save" in the close prompt would: the active tab is
   * serialised live (only the mounted editor can produce it), an off-screen tab
   * is written from the content its editor left behind, and a bound package is
   * saved to the server as a draft so its BPMN + DMN + Form stay together.
   *
   * @returns true only when something was written, so a cancelled picker (or a
   * document the editor never produced content for) aborts the close instead of
   * dropping the edits.
   */
  private async saveTabForClose(id: string): Promise<boolean> {
    if (this.session.serviceBinding()) {
      return this.saveWorkflowDraft();
    }

    const isActive = id === this.session.activeTabId();
    const content = isActive ? await this.currentContent() : this.session.tabContent(id);
    if (content === null || content === undefined) return false;

    const saved = isActive
      ? await this.session.save(content)
      : await this.session.saveTab(id, content);

    return saved !== null;
  }

  /**
   * Puts the editor on screen in step with the newly active tab.
   *
   * <p>Across kinds the `*ngIf` on each canvas has already swapped the editor and
   * the mode-tracking effect has handed the new document over, so there is nothing
   * left to do. Across the *same* kind nothing is swapped - the canvas stays
   * mounted - and bpmn-js/dmn-js read their initial XML exactly once, on init, so
   * without the explicit re-import below the previous tab's diagram would simply
   * stay on screen. This is the one place that compensates for it.</p>
   *
   * <p>What it re-imports is the tab's captured content, not the document's
   * stored `xml`. bpmn-js and dmn-js hold their edits in the editor and never
   * write them back, so a tab's `xml` is whatever it was when it was opened or
   * last saved; `content` is what the user actually left on the canvas. Importing
   * the stored XML would silently undo their edits on every switch.</p>
   */
  private async reloadCanvasForActiveTab(previousKind: WorkflowFileKind | null): Promise<void> {
    // If switchToDiagram() just imported code into the live editor, skip the
    // re-import here so it doesn't overwrite the fresh content with stale
    // session XML.
    if (this.skipCanvasReload()) {
      this.skipCanvasReload.set(false);
      return;
    }

    const kind = this.session.mode();
    if (kind === null) return;

    // A new document was picked: the selection belonged to the old one.
    this.selectedElement = null;

    // If the active tab is in source view, the canvas is hidden; nothing to
    // (re)import into it. The source view already has its code.
    if (this.sourceViewActive()) return;

    if (kind !== previousKind) {
      // Different editor, or the first document of its kind in this session - in
      // both cases the canvas was created for exactly this document already.
      if (!this.sourceViewActive()) void this.refreshCodeContent(kind as "bpmn" | "dmn");
      return;
    }

    if (kind === "form") {
      // The effect's form-document-id guard already re-fed `formInput`, which is
      // what `form-canvas` re-imports on; nothing to do beyond the view state.
      this.resetFormViews();
      return;
    }

    const activeId = this.session.activeTabId();
    const captured = activeId === null ? null : this.session.tabContent(activeId);

    if (kind === "bpmn") {
      const xml = captured?.trim() ? captured : this.bpmnXml();
      if (!xml.trim() || !this.modeler) return;
      try {
        await this.modeler.importXML(xml);
        // Canvas was hidden while in source view; resize so it renders correctly.
        this.onReturnToDiagram();
        this.modeler.get("canvas").zoom("fit-viewport");
        // Re-anchor the properties panel the way a fresh import would: the old
        // selection is gone, so the diagram root is what is on offer.
        this.selectedElement = this.modeler.get("canvas").getRootElement();
        this.validation.revalidate();
      } catch (err) {
        this.onImportError(describeError(err));
      }
      if (!this.sourceViewActive()) void this.refreshCodeContent("bpmn");
      return;
    }

    // DMN: importXML/saveXML live on the dmn-js Manager, not on its active viewer -
    // the same split `serialize` and `editorService` already handle.
    const dmnXml = captured?.trim() ? captured : this.dmnXml();
    if (!dmnXml.trim() || !this.dmnModeler) return;
    try {
      const { warnings } = await this.dmnModeler.importXML(dmnXml);
      if (warnings?.length) console.warn("DMN import warnings:", warnings);
      this.onReturnToDiagram();
      this.dmnViewer()?.get?.("canvas")?.zoom?.("fit-viewport");
      // `importXML` reopens the view the *manager* was last on, which on a
      // same-kind switch is the tab we just left; open this tab's own view.
      this.restoreDmnView();
    } catch (err) {
      this.onImportError(describeError(err));
    }
    if (!this.sourceViewActive()) void this.refreshCodeContent("dmn");
  }

  /** File > New File > BPMN Diagram. */
  newFile(): void {
    void this.openNew(() => this.session.newDocument());
  }

  /** File > New File > DMN Diagram. */
  newDmnFile(): void {
    void this.openNew(() => this.session.newDmnDocument());
  }

  /** File > New File > Form. */
  newFormFile(): void {
    void this.openNewForm(() => this.session.newFormDocument());
  }

  /** The tab bar's "+" menu: same handlers as File > New File, by kind. */
  onCreateTab(kind: TabRow["kind"]): void {
    switch (kind) {
      case "bpmn":
        this.newFile();
        break;
      case "dmn":
        this.newDmnFile();
        break;
      case "form":
        this.newFormFile();
        break;
    }
  }

  /**
   * File > New File > Package: start a service-bound session of three artifacts.
   *
   * <p>Reads the catalog and which services already own a workflow so the picker
   * can be honest about each one. A service with an in-progress DRAFT is disabled
   * (only one DRAFT is allowed); a service that is already PUBLISHED stays
   * selectable, and the dialog warns that the new package becomes its next
   * version — that is the versioning path, and publishing the new draft retires
   * the live one. A failed active-check does not block the flow: it is treated as
   * "nothing exists yet" and the backend stays the final gate.</p>
   */
  newWorkflow(): void {
    this.customWorkflow.listCatalogServices().subscribe({
      next: (services) => {
        this.customWorkflow.listActiveServices().subscribe({
          next: (active) => this.openNewWorkflowDialog(services, active),
          error: () => this.openNewWorkflowDialog(services, []),
        });
      },
      error: (err: unknown) => this.notify(`Could not load services: ${describeError(err)}`),
    });
  }

  private openNewWorkflowDialog(
    services: CatalogServiceOption[],
    active: ActiveService[],
  ): void {
    const byService = new Map<string, { draft: boolean; publishedKey: string | null }>();
    for (const entry of active) {
      const current = byService.get(entry.serviceId) ?? { draft: false, publishedKey: null };
      if (entry.status === "DRAFT") current.draft = true;
      if (entry.status === "PUBLISHED") current.publishedKey = entry.packageKey;
      byService.set(entry.serviceId, current);
    }
    const choices = services
      .map((service) => {
        const entry = byService.get(service.id);
        return {
          service,
          draftInProgress: entry?.draft ?? false,
          publishedKey: entry?.publishedKey ?? null,
        };
      })
      .sort((a, b) => a.service.name.localeCompare(b.service.name));

    this.dialog
      .open(NewWorkflowDialogComponent, {
        data: { services: choices },
        width: "520px",
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((chosen: CatalogServiceOption | null) => {
        if (chosen) void this.beginWorkflow(chosen);
      });
  }

  /** Replaces the session with a fresh workflow for the chosen service. */
  private async beginWorkflow(service: CatalogServiceOption): Promise<void> {
    await this.captureActiveTab();
    const previousKind = this.session.mode();
    this.session.startWorkflow({ serviceId: service.id, serviceName: service.name });
    await this.reloadCanvasForActiveTab(previousKind);
    this.notify(`Started a package for ${service.name}: BPMN + DMN + Form.`);
  }

  /**
   * File > Open Package from Server…: list the packages on the server, pick one,
   * and reopen its stored artifacts as an editable session.
   *
   * <p>A PUBLISHED package is opened just like a DRAFT, because the next save
   * forks a new draft version rather than editing the live one — the session
   * records the package status so {@link saveWorkflowDraft} picks the right verb.
   * That is what makes a live workflow editable without taking it out of service
   * first.</p>
   */
  openPackageFromServer(): void {
    this.customWorkflow.listPackages().subscribe({
      next: (packages) => this.openPackageDialog(packages),
      error: (err: unknown) => this.notify(`Could not load packages: ${describeError(err)}`),
    });
  }

  private openPackageDialog(packages: ProcessModelPackage[]): void {
    this.dialog
      .open(OpenPackageDialogComponent, {
        data: { packages },
        width: "560px",
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((chosen: ProcessModelPackage | null) => {
        if (chosen) void this.loadPackage(chosen);
      });
  }

  /**
   * Replaces the session with the stored artifacts of one package. The three
   * tabs are rebuilt by {@link WorkflowSessionService.adoptPackage}, so this only
   * has to fetch them, resolve the service name for the binding chip, and hand
   * the canvas the document that is now active — the same dance
   * {@link beginWorkflow} and {@link loadServerForm} each do their own way.
   */
  private async loadPackage(pkg: ProcessModelPackage): Promise<void> {
    await this.captureActiveTab();
    const previousKind = this.session.mode();

    let artifacts: PackageArtifacts;
    try {
      artifacts = await firstValueFrom(this.customWorkflow.getPackageArtifacts(pkg.id));
    } catch (err) {
      this.notify(`Could not open the package: ${describeError(err)}`);
      return;
    }

    const isDraft = artifacts.status === "DRAFT";
    this.packagePinnedOpen.set(!isDraft);
    const refreshed: string[] = [];

    if (isDraft) {
      try {
        const dmns = await firstValueFrom(this.customWorkflow.listDmns());
        if (artifacts.dmns.length && artifacts.dmns[0]) {
          const pinned = artifacts.dmns[0];
          const live = dmns
            .filter((d: any) => d.dmnKey === pinned.dmnKey)
            .sort((a: any, b: any) => (b.version ?? 0) - (a.version ?? 0))[0];
          if (live && live.id !== pinned.id) {
            artifacts.dmns[0] = { ...pinned, id: live.id, version: live.version };
            refreshed.push(`DMN ${pinned.dmnKey} v${pinned.version} -> v${live.version}`);
          }
        }
      } catch { /* keep pinned */ }

      try {
        const forms = await firstValueFrom(this.customWorkflow.listForms());
        if (artifacts.forms.length && artifacts.forms[0]) {
          const pinned = artifacts.forms[0];
          const live = forms
            .filter((f: any) => f.formKey === pinned.formKey)
            .sort((a: any, b: any) => (b.version ?? 0) - (a.version ?? 0))[0];
          if (live && live.id !== pinned.id) {
            const detail = await firstValueFrom(this.customWorkflow.getForm(live.id));
            artifacts.forms[0] = { ...pinned, id: live.id, version: live.version, status: live.status, schema: detail.schema ?? pinned.schema };
            refreshed.push(`form ${pinned.formKey} v${pinned.version} -> v${live.version}`);
          }
        }
      } catch { /* keep pinned */ }
    }

    try {
      const forms = await firstValueFrom(this.customWorkflow.listForms());
      if (!isDraft && artifacts.forms.length && artifacts.forms[0]) {
        const pinned = artifacts.forms[0];
        const live = forms
          .filter((f: any) => f.formKey === pinned.formKey)
          .sort((a: any, b: any) => (b.version ?? 0) - (a.version ?? 0))[0];
        if (live && live.id !== pinned.id) {
          const detail = await firstValueFrom(this.customWorkflow.getForm(live.id));
          artifacts.forms[0] = { ...pinned, id: live.id, version: live.version, status: live.status, schema: detail.schema ?? pinned.schema };
          refreshed.push(`form ${pinned.formKey} v${pinned.version} -> v${live.version}`);
        }
      }
    } catch { /* keep pinned */ }

    this.session.adoptPackage(artifacts, await this.serviceNameFor(artifacts.serviceCatalogId));

    const form = this.session.formDocument();
    if (form) this.formInput.set(form.schema);

    await this.reloadCanvasForActiveTab(previousKind);
    this.notify(
      `Opened ${artifacts.packageKey} v${artifacts.version} (${artifacts.status.toLowerCase()}).` +
        (artifacts.status === "PUBLISHED"
          ? " Saving it creates a new draft version."
          : ""),
    );
  }

  /**
   * The display name of a package's service, for the binding chip. A package
   * created before V47 has no service recorded, in which case there is no name
   * to resolve and the session leaves the workflow unbound.
   */
  private async serviceNameFor(serviceId: string | null): Promise<string> {
    if (!serviceId) return "";
    try {
      const services = await firstValueFrom(this.customWorkflow.listCatalogServices());
      return services.find((service) => service.id === serviceId)?.name ?? "";
    } catch {
      return "";
    }
  }

  openExample(): void {
    void this.openNew(() => this.session.adoptExample());
  }

  openDmnExample(): void {
    void this.openNew(() => this.session.adoptExampleDmn());
  }

  openFormExample(): void {
    void this.openNewForm(() => this.session.adoptExampleForm());
  }

  /**
   * New/Open for a form, which additionally has to hand the schema over before
   * the deferred block can instantiate the editor - `formInput` is what that
   * block reads, and the mode effect only sets it once the editor exists.
   */
  private async openNewForm<T extends { schema: FormJsSchema }>(create: () => T): Promise<T> {
    const doc = await this.openNew(create);
    this.formInput.set(doc.schema);
    return doc;
  }

  closeDocument(): void {
    const activeId = this.session.activeTabId();
    if (activeId) {
      void this.closeTab(activeId);
      return;
    }
    this.session.clear();
    this.panelVisible.set(true);
    this.tabIndex.set(0);
    this.resetFormViews();
    this.resetDiagramViews();
  }

  rename(name: string): void {
    this.session.rename(name);
  }

  // -------------------------------------------------------------------- files

  /**
   * File > Open File…. One entry point for all three kinds: the dialog decides
   * what can be picked, the service decides what was picked, and the session
   * routes it to the editor that owns the kind. A file whose extension is not
   * one this modeler edits is reported and nothing is opened.
   */
  async openFile(filterId?: string): Promise<void> {
    try {
      const result = await this.files.open(filterId);
      if (result.status === "cancelled") return;
      if (result.status === "unsupported") {
        this.notify(unsupportedFileMessage(result.fileName));
        return;
      }
      this.adopt(result.file);
      await this.shell.refreshRecents();
    } catch (err) {
      this.notify(`Could not open the file: ${describeError(err)}`);
    }
  }

  /** File > Open Recent > <name>. The recent carries its own kind. */
  async openRecent(recent: RecentFile): Promise<void> {
    try {
      if (!(await this.files.ensurePermission(recent.handle, "read"))) {
        this.notify(`No permission to read "${recent.fileName}".`);
        return;
      }
      const content = await this.files.readHandle(recent.handle);
      await this.adopt({
        fileName: recent.fileName,
        content,
        kind: recent.kind,
        handle: recent.handle,
      });
    } catch (err) {
      // The file may have been moved or deleted since it was listed; recents
      // prunes those on read, so drop this one too rather than leaving it to
      // fail again next time.
      await this.files.removeRecent(recent.id);
      await this.shell.refreshRecents();
      this.notify(`Could not open "${recent.fileName}": ${describeError(err)}`);
    }
  }

  /**
   * Hands an opened file to the session as a new tab and applies the per-kind
   * follow-up the editors need. The form-js editor is created by a deferred
   * block that reads `formInput`, so a form's schema has to be handed over
   * before the block can instantiate it.
   */
  private async adopt(file: OpenedFile): Promise<void> {
    const doc = await this.openNew(() => {
      switch (file.kind) {
        case "dmn":
          return this.session.adoptDmnFile(file);
        case "form":
          return this.session.adoptFormFile(file);
        default:
          return this.session.adoptBpmnFile(file);
      }
    });
    // Set before the deferred block can instantiate the editor (as with New Form).
    if (file.kind === "form") this.formInput.set((doc as { schema: FormJsSchema }).schema);
  }

  /**
   * The single Save verb, shared by the toolbar and File > Save. It routes by
   * session: a bound package (File > New File > Package) is saved to the server as a
   * package DRAFT, so the whole BPMN + DMN + Form unit stays together; any other
   * document is written to its own file, exactly as before.
   */
  async saveWorkflow(): Promise<void> {
    if (!(await this.ensureCodeApplied())) return;

    // Wizard forms are validated the same way before saving as before
    // publishing - a multi-page form with empty pages, misplaced fields or bad
    // visibility must not reach a draft. Classic (page-less) forms skip this.
    const pageIssues = this.wizardPageIssues();
    if (pageIssues.length > 0) {
      this.packageIssues.set(pageIssues);
      this.notify(
        `Wizard validation failed - ${pageIssues.length} error(s) block saving: ${pageIssues.map((i) => i.message).join(" ")}`,
      );
      this.showProblems();
      return;
    }

    if (this.session.serviceBinding()) {
      await this.saveWorkflowDraft();
      return;
    }
    await this.saveToFile();
  }

  /** File > Save File / unbound toolbar Save. Writes the active document to its file. */
  async saveToFile(): Promise<void> {
    if (!(await this.ensureCodeApplied())) return;
    const content = await this.currentContent();
    if (content === null) return;
    try {
      const saved = await this.session.save(content);
      if (saved) this.notify(`Saved ${saved.fileName}.`);
    } catch (err) {
      this.notify(`Could not save: ${describeError(err)}`);
    }
  }

  /** File > Save File As… */
  async saveAs(): Promise<void> {
    if (!(await this.ensureCodeApplied())) return;
    const content = await this.currentContent();
    if (content === null) return;
    try {
      const saved = await this.session.saveAs(content);
      if (saved) this.notify(`Saved ${saved.fileName}.`);
    } catch (err) {
      this.notify(`Could not save: ${describeError(err)}`);
    }
  }

  /**
   * File > Save All Files.
   *
   * <p>Writes every open document that has unsaved edits and leaves the editor
   * and the active tab exactly where they were. The on-screen tab is serialised
   * live; any other dirty tab is written from the content its editor produced the
   * last time it was on screen, which is the state the user left it in. A
   * document that never got that far — an unsupported new one — is reported
   * rather than written from stale XML.</p>
   */
  async saveAll(): Promise<void> {
    const dirtyTabs = this.session.tabs().filter((tab) => tab.dirty);
    if (dirtyTabs.length === 0) {
      this.notify("Nothing to save — no documents have unsaved changes.");
      return;
    }

    const activeId = this.session.activeTabId();
    const contents: Record<string, string> = {};
    const unwritable: string[] = [];

    for (const tab of dirtyTabs) {
      const content =
        tab.id === activeId
          ? await this.currentContent()
          : this.session.tabContent(tab.id);
      if (content !== null && content !== undefined) contents[tab.id] = content;
      else unwritable.push(tab.name || tab.fileName);
    }

    if (Object.keys(contents).length === 0) {
      this.notify("Nothing could be written — switch to each document and save it.");
      return;
    }

    try {
      const written = await this.session.saveAll(contents);
      const notes: string[] = [
        written.length > 0
          ? `Saved ${written.join(", ")}.`
          : "Save cancelled — nothing was written.",
      ];
      if (unwritable.length > 0) {
        notes.push(`Not written: ${unwritable.join(", ")}.`);
      }
      this.notify(notes.join(" "));
    } catch (err) {
      this.notify(`Could not save all: ${describeError(err)}`);
    }
  }

  // ------------------------------------------------------------------ exports

  async exportXml(): Promise<void> {
    if (this.session.mode() !== "bpmn") return this.notify("Only BPMN diagrams export XML.");
    const xml = await this.currentContent();
    if (xml === null) return;
    this.files.download(`${this.bpmnDocument()?.processId ?? "diagram"}.bpmn`, xml, "application/xml");
  }

  async exportSvg(): Promise<void> {
    if (this.session.mode() !== "bpmn") return this.notify("Only BPMN diagrams export SVG.");
    try {
      const { svg } = await this.modeler.saveSVG();
      this.files.downloadSvg(`${this.bpmnDocument()?.processId ?? "diagram"}.svg`, svg);
    } catch (err) {
      this.notify(`Could not export: ${describeError(err)}`);
    }
  }

  async exportDmnXml(): Promise<void> {
    if (this.session.mode() !== "dmn") return this.notify("Only decision tables export XML.");
    const xml = await this.currentContent();
    if (xml === null) return;
    this.files.download(`${this.dmnDocument()?.decisionTableId ?? "decision"}.dmn`, xml);
  }

  async exportDmnSvg(): Promise<void> {
    if (this.session.mode() !== "dmn") return this.notify("Only decision tables export SVG.");
    // saveSVG is a Manager API too - see serialize() for why.
    if (!this.dmnModeler) return this.notify("The decision table editor is not ready yet.");
    try {
      const { svg } = await this.dmnModeler.saveSVG();
      this.files.downloadSvg(`${this.dmnDocument()?.decisionTableId ?? "decision"}.svg`, svg);
    } catch (err) {
      this.notify(`Could not export: ${describeError(err)}`);
    }
  }

  // ------------------------------------------------------------------ deploys

  /**
   * Raw single-artifact engine deploy. It exists for an unbound document only -
   * the toolbar keeps it in the overflow menu as "Deploy (test)", and File >
   * Deploy (test) mirrors that. A bound session never reaches here: its release
   * path is Publish, which ships the whole package.
   */
  async deployTest(): Promise<void> {
    if (this.lifecycleBusy()) return;
    if (this.session.mode() === "form") return this.deployForm();
    if (this.session.mode() === "dmn") return this.deployDmn();
    const xml = await this.currentContent();
    if (xml === null) return;
    if (this.validation.deployBlocked()) {
      return this.notify("Fix the errors in the Problems tab before deploying.");
    }
    this.busyAction.set("test-deploy");
    this.session.deploy(xml).subscribe({
      next: (def) => this.notify(`Deployed as v${def.version}.`),
      error: (err: unknown) => this.notify(`Deployment failed: ${describeError(err)}`),
      complete: () => this.busyAction.set(null),
    });
  }

  /**
   * One click ships the whole Process Model: create the package from the open
   * BPMN, the DMN it calls and (when one is open) the form, run the backend's
   * cross-document validation, and publish when no errors remain.
   *
   * <p>Validation errors are not a failed request here - they resolve and land
   * in the Problems tab with click-to-select on the element they are about,
   * which is the flow the tab exists for.</p>
   */
  async deployProcessModel(): Promise<void> {
    if (this.session.mode() !== "bpmn") {
      return this.notify("Open the BPMN diagram first - the process model deploys from the diagram.");
    }
    if (!(await this.ensureCodeApplied())) return;
    const bpmn = this.session.bpmnDocument();
    if (!bpmn) return this.notify("No BPMN document is open.");
    const bpmnXml = await this.currentContent();
    if (bpmnXml === null) return;

    if (this.validation.deployBlocked()) {
      this.showProblems();
      return this.notify("Fix the errors in the Problems tab before deploying.");
    }

    // DMN is optional: a package may be BPMN-only or BPMN + Form. When a
    // decision table is open, send the XML its own editor produced the last
    // time it was on screen - that is the state the user left it in, and it may
    // hold edits the document object never saw - and treat an empty result as
    // absent, so no blank 'dmn' part is uploaded.
    //
    // Which DMN and which form that is follows the D2 rule: the BPMN on screen,
    // plus the most recently used DMN and form. The DMN is never the active tab
    // here (the guard above requires a BPMN to be active), so its captured
    // content is authoritative; the stored XML is only a fallback.
    const selection = this.session.deploySelection();
    const dmn = this.session.dmnDocument();
    const dmnContent = selection.dmn ? this.session.tabContent(selection.dmn.id) : null;
    const rawDmn = dmn ? (dmnContent?.trim() ? dmnContent : dmn.xml) : "";
    const dmnXml = rawDmn && rawDmn.trim() ? rawDmn : null;

    const form = this.session.formDocument();
    if (form && !form.serviceId) {
      return this.notify("Select the service this form belongs to before deploying the process model.");
    }

    // With one document of each kind open there is nothing to choose, so the
    // deploy stays the single click it has always been. It is only worth
    // interrupting once a second tab of a kind makes "which one?" a real
    // question - and then the answer is shown rather than assumed.
    if (this.hasAmbiguousDeploySet(selection)) {
      const shipping = [`BPMN — ${selection.bpmn?.name ?? "—"}`];
      if (dmnXml) shipping.push(`DMN — ${selection.dmn?.name ?? "—"}`);
      if (form) shipping.push(`Form — ${selection.form?.name ?? "—"}`);
      const proceed = window.confirm(
        `Several documents of the same kind are open.\n\nThis deploy ships:\n${shipping
          .map((line) => `  • ${line}`)
          .join("\n")}\n\nContinue?`,
      );
      if (!proceed) return;
    }

    this.busyAction.set("publish");
    this.packageIssues.set([]);
    this.session.deployProcessModel(bpmnXml, dmnXml).subscribe({
      next: (result) => {
        this.packageIssues.set(this.toIssues(result.report));
        if (result.published) {
          const parts = [
            "BPMN",
            ...(dmnXml ? ["DMN"] : []),
            ...(form ? ["Form"] : []),
          ].join(" + ");
          this.notify(
            `Process model published: ${result.created.packageKey} v${result.published.version} (${parts}).`,
          );
          this.promptServiceBinding(result.created);
        } else {
          this.showProblems();
          this.notify(
            `${result.report.errors.length} error(s) block publishing - see the Problems tab.`,
          );
        }
      },
      error: (err: unknown) =>
        this.notify(`Process model deploy failed: ${describePackageError(err)}`),
      complete: () => this.busyAction.set(null),
    });
  }

  /**
   * Whether more than one document of a kind is open, which is the only
   * situation where D2's "the current one of each kind" is a choice the user
   * might have made differently.
   */
  private hasAmbiguousDeploySet(selection: {
    bpmn: { id: string } | null;
    dmn: { id: string } | null;
    form: { id: string } | null;
  }): boolean {
    const counts: Record<WorkflowFileKind, number> = { bpmn: 0, dmn: 0, form: 0 };
    for (const tab of this.session.tabs()) counts[tab.kind] += 1;
    return (Object.keys(counts) as WorkflowFileKind[]).some((kind) => counts[kind] > 1);
  }

  /**
   * The bundle a draft save or a publish sends: the BPMN serialised on screen,
   * plus the DMN the D2 rule picks (the most recently activated DMN tab's own
   * content, falling back to the stored XML).
   *
   * <p>Shared by {@link saveWorkflowDraft} and {@link publishWorkflow} so the
   * draft that is saved and the draft that is published are byte-identical -
   * a publish must never ship something other than what was last saved.</p>
   */
  private async workflowBundle(): Promise<{ bpmnXml: string; dmnXml: string | null } | null> {
    if (!this.session.serviceBinding()) {
      this.notify("Start a package from a service first - File > New File > Package.");
      return null;
    }
    if (this.session.mode() !== "bpmn") {
      this.notify("Open the BPMN diagram first - a package saves from the diagram.");
      return null;
    }
    const bpmnXml = await this.currentContent();
    if (bpmnXml === null) return null;

    const form = this.session.formDocument();
    if (form && !form.serviceId) {
      this.notify("Select the service this form belongs to before saving the package.");
      return null;
    }

    const selection = this.session.deploySelection();
    const dmn = this.session.dmnDocument();
    const dmnContent = selection.dmn ? this.session.tabContent(selection.dmn.id) : null;
    const rawDmn = dmn ? (dmnContent?.trim() ? dmnContent : dmn.xml) : "";
    return { bpmnXml, dmnXml: rawDmn && rawDmn.trim() ? rawDmn : null };
  }

  /**
   * Saves the bound workflow's BPMN + DMN + Form as a package DRAFT, without
   * publishing. The session remembers the package id and lock version, so a
   * second save updates that same row instead of littering the history; on
   * success the session's dirty flags clear, so the toolbar chip flips from
   * UNSAVED (or dirty DRAFT) to a clean DRAFT.
   *
   * @returns true only when the server confirmed the save, so Publish can tell a
   * completed save from a failed one before promoting the draft.
   */
  async saveWorkflowDraft(): Promise<boolean> {
    if (this.lifecycleBusy()) return false;
    const bundle = await this.workflowBundle();
    if (!bundle) return false;

    this.busyAction.set("save");
    this.packageIssues.set([]);
    try {
      const pkg = await firstValueFrom(
        this.session.saveWorkflowDraft(bundle.bpmnXml, bundle.dmnXml),
      );
      this.session.markWorkflowSaved();
      this.notify(`Package draft saved as ${pkg.packageKey} (${pkg.status}).`);
      return true;
    } catch (err) {
      this.notify(`Could not save the draft: ${describePackageError(err)}`);
      return false;
    } finally {
      this.busyAction.set(null);
    }
  }

  /**
   * Wizard structural validation for the open form, as errors only.
   *
   * <p>Shared by Save and Publish: a multi-page form must carry unique page
   * keys, no empty pages, no fields outside pages and parseable visibility
   * expressions before it can be shipped. A classic (page-less) form is not a
   * wizard and returns no issues, so existing single-page behaviour is untouched.</p>
   */
  private wizardPageIssues(): ValidationIssue[] {
    if (this.session.mode() !== "form") return [];
    const issues = validatePages(this.formSchema());
    // Wizard findings surface as Problems-tab entries; the error severity is
    // what Save and Publish refuse to ship with.
    return issues
      .filter((issue) => issue.severity === "error")
      .map((issue) => ({
        severity: "error" as const,
        elementId: issue.pageKey,
        elementName: issue.pageKey,
        message: `${issue.code}: ${issue.message}`,
      }));
  }

  /**
   * Validates and makes the process model live - the single Publish verb.
   *
   * <p>For an unbound document it is the existing one-click package flow
   * (create → validate → publish). For a bound workflow it saves the draft first
   * when there is nothing saved or edits are pending, so the published artifact is
   * byte-identical to the screen, then promotes that draft. Validation errors are
   * not a failed request - they resolve and land in the Problems tab, the same as
   * a process-model deploy, because that is what the tab is for.</p>
   */
  async publishWorkflow(): Promise<void> {
    if (this.lifecycleBusy()) return;
    if (!(await this.ensureCodeApplied())) return;

    // Wizard forms must be structurally valid before they can be published:
    // unique page keys, no empty pages, no fields outside pages, a single
    // trailing Review & Submit page and parseable visibility expressions.
    // A classic (page-less) form skips this and publishes exactly as before.
    const pageIssues = this.wizardPageIssues();
    if (pageIssues.length > 0) {
      this.packageIssues.set(pageIssues);
      this.notify(
        `Wizard validation failed - ${pageIssues.length} error(s) block publishing: ${pageIssues.map((i) => i.message).join(" ")}`,
      );
      this.showProblems();
      return;
    }

    if (!this.session.serviceBinding()) {
      return this.deployProcessModel();
    }

    // Anything other than a live DRAFT has to be turned into one first: a
    // package with nothing saved yet does not exist, and a PUBLISHED or RETIRED
    // one cannot be promoted again (saving it forks a new draft version, which is
    // what gets published).
    const current = this.session.workflowPackage();
    if (!current || current.status !== "DRAFT" || this.session.hasDirtyTab()) {
      const saved = await this.saveWorkflowDraft();
      if (!saved) return;
    }

    this.busyAction.set("publish");
    this.packageIssues.set([]);
    try {
      const result = await firstValueFrom(this.session.publishWorkflow());
      this.packageIssues.set(this.toIssues(result.report));
      if (result.published) {
        this.notify(
          `Package published: ${result.published.packageKey} v${result.published.version}.`,
        );
      } else {
        this.showProblems();
        this.notify(
          `${result.report.errors.length} error(s) block publishing - see the Problems tab.`,
        );
      }
    } catch (err) {
      this.notify(`Publish failed: ${describePackageError(err)}`);
    } finally {
      this.busyAction.set(null);
    }
  }

  /** Reveals the Problems tab - the destination every deploy failure points at. */
  private showProblems(): void {
    this.panelVisible.set(true);
    this.tabIndex.set(2);
  }

  /**
   * Status bar > Start Instance. Asks for an optional business key and starting
   * variables, then runs `POST /api/v1/custom-workflows/instances` against the
   * definition the bar already resolved (a published package for a bound
   * workflow, the last raw deploy for a standalone document).
   *
   * <p>Nothing is started if the dialog is dismissed, and a rejected request is
   * reported rather than swallowed - the engine refuses an unknown or
   * not-yet-deployed definition outright.</p>
   */
  async startInstance(): Promise<void> {
    const definitionId = this.shell.definitionId();
    if (definitionId === null) {
      return this.notify("Deploy the process model first - there is no definition to start.");
    }

    const form = await firstValueFrom(
      this.dialog
        .open(StartInstanceDialogComponent, { width: "480px", autoFocus: false })
        .afterClosed(),
    );
    if (!form) return;

    try {
      const instance = await firstValueFrom(
        this.customWorkflow.startInstance({ definitionId, ...form }),
      );
      this.notify(`Instance ${instance.instanceKey} started (${instance.status}).`);
    } catch (err) {
      this.notify(`Could not start an instance: ${describeError(err)}`);
    }
  }

  /**
   * The optional D5/P4c step after a publish: offer to point a catalog service
   * at the package, which is what makes it reachable from the citizen flow.
   *
   * <p>Every outcome other than "user picked a service and the bind succeeded"
   * is a no-op — an unreachable catalog or an empty service list skips the
   * prompt entirely (binding can be repeated later), Skip and Escape just
   * dismiss, and a failed bind only reports. The published state is never
   * touched either way.</p>
   */
  private promptServiceBinding(pkg: ProcessModelPackage): void {
    this.customWorkflow.listCatalogServices().subscribe({
      next: (services) => {
        if (!services.length) {
          return;
        }
        this.dialog
          .open(BindServiceDialogComponent, {
            data: { packageKey: pkg.packageKey, packageVersion: pkg.version, services },
            width: "460px",
          })
          .afterClosed()
          .subscribe((serviceId: string | null) => {
            if (!serviceId) {
              return;
            }
            this.customWorkflow.bindServiceToPackage(pkg.id, serviceId).subscribe({
              next: () =>
                this.notify(
                  `Bound to the service — new applications now run ${pkg.packageKey} v${pkg.version}.`,
                ),
              error: (err: unknown) => this.notify(`Binding failed: ${describeError(err)}`),
            });
          });
      },
      // Catalog unreadable (backend down, auth hiccup): the publish already
      // stands, so the prompt is simply not shown rather than shown broken.
      error: () => undefined,
    });
  }

  /**
   * Backend findings become Problems-tab issues. A `subject` that names a
   * diagram element (a BPMN element id) gets click-to-select; anything else -
   * a decision id, a formKey, a service id - stays a plain line with the
   * subject prefixed, so the target is still identifiable.
   */
  private toIssues(report: PackageValidationReport): ValidationIssue[] {
    const registry = this.modeler?.get("elementRegistry");
    const toIssue = (finding: PackageFinding, severity: "error" | "warning"): ValidationIssue => {
      const message = `${finding.code}: ${finding.message}`;
      const element = finding.subject ? registry?.get(finding.subject) : undefined;
      if (element) {
        return { severity, elementId: finding.subject, elementName: element.name, message };
      }
      return {
        severity,
        message: finding.subject ? `[${finding.subject}] ${message}` : message,
      };
    };
    return [
      ...report.errors.map((finding) => toIssue(finding, "error")),
      ...report.warnings.map((finding) => toIssue(finding, "warning")),
    ];
  }

  /**
   * Deploys the open decision table. The server parses the document on the way
   * in, so a malformed or unsupported table fails here as a 400 rather than
   * becoming an incident on a live token later.
   */
  async deployDmn(): Promise<void> {
    if (this.session.mode() !== "dmn") {
      return this.notify("Open a DMN decision table first.");
    }
    if (!(await this.ensureCodeApplied())) return;
    const xml = await this.currentContent();
    if (xml === null) return;
    this.session.deployDmn(xml).subscribe({
      next: (def) => {
        const ids = def.decisionIds?.length ? ` Decisions: ${def.decisionIds.join(", ")}.` : "";
        this.notify(`Decision table deployed as ${def.dmnKey ?? "graph"} v${def.version}.${ids}`);
      },
      error: (err: unknown) => this.notify(`Deployment failed: ${describeError(err)}`),
    });
  }

  async publishDmn(): Promise<void> {
    if (this.session.mode() !== "dmn") {
      return this.notify("Open a DMN decision table first.");
    }
    if (!(await this.ensureCodeApplied())) return;
    this.session.publishDmn().subscribe({
      next: (def) => this.notify(`Decision table active as ${def.dmnKey ?? "graph"} v${def.version}.`),
      error: (err: unknown) => this.notify(`Could not publish the decision table: ${describeError(err)}`),
    });
  }

  /**
   * Which decision ids the engine can currently resolve. Used to tell "this
   * task calls a decision nobody has deployed" apart from "this task is
   * misconfigured", which look identical from inside the properties panel.
   */
  checkCallableDecisions(): void {
    this.session
      .listCallableDecisions()
      .subscribe({
        next: (result) =>
          this.notify(
            result.decisionIds.length
              ? `Callable decisions: ${result.decisionIds.join(", ")}.`
              : "No decision tables are deployed yet - a business rule task will raise an incident.",
          ),
        error: (err: unknown) => this.notify(`Could not read deployed decisions: ${describeError(err)}`),
      });
  }

  async deployForm(): Promise<void> {
    if (this.session.mode() !== "form") {
      return this.notify("Open a form first.");
    }
    if (this.session.formDocument()?.status === "RETIRED") {
      return this.notify("This version is retired and read-only. Open the current draft to make changes.");
    }
    if (!(await this.ensureCodeApplied())) return;
    const validation = this.session.validateFormForPublish();
    if (!validation.valid) {
      return this.notify(`Cannot save: ${validation.errors.join("; ")}`);
    }
    this.busyAction.set("save");
    this.session.deployForm().subscribe({
      next: (form) => this.notify(`Form saved as draft v${form.version}.`),
      error: (err: unknown) => this.notify(`Could not save the form: ${describeError(err)}`),
      complete: () => this.busyAction.set(null),
    });
  }

  publishForm(): void {
    if (this.session.mode() !== "form") {
      return this.notify("Open a form first.");
    }
    const validation = this.session.validateFormForPublish();
    if (!validation.valid) {
      return this.notify(`Cannot publish: ${validation.errors.join("; ")}`);
    }
    if (this.session.formDocument()?.status === "RETIRED") {
      this.busyAction.set(null);
      return this.notify("This version is retired and cannot be published. Open the current draft instead.");
    }
    this.busyAction.set("publish");
    this.session.publishForm().subscribe({
      next: (form) => this.notify(`Form published as v${form.version}.`),
      error: (err: unknown) => this.notify(`Could not publish the form: ${describeError(err)}`),
      complete: () => this.busyAction.set(null),
    });
  }

  // -------------------------------------------------------------- canvas wiring

  onModelerReady(modeler: any): void {
    this.modeler = modeler;
    this.validation.attach(modeler.get("elementRegistry"));
    this.selectedElement = modeler.get("canvas").getRootElement();
    if (this.xmlVisible()) {
      void this.refreshCodeContent("bpmn");
    }
  }

  onSelectionChanged(selection: any[]): void {
    if (selection.length > 0) {
      this.selectedElement = selection[0];
    } else if (this.modeler) {
      this.selectedElement = this.modeler.get("canvas").getRootElement();
    }
  }

  onDiagramChanged(): void {
    if (this.applyingCode()) return;
    this.validation.revalidate();
    this.session.markDirty();
    if (this.xmlVisible()) {
      void this.refreshCodeContent("bpmn");
    }
  }

  onDmnReady(modeler: any): void {
    this.dmnModeler = modeler;
    this.dmnReadyVersion.update((v) => v + 1);
    // One-time cleanup: move legacy typeRef from <input> to <inputExpression>.
    try {
      const viewer = modeler?.getActiveViewer?.();
      const sheet = viewer?.get?.("sheet");
      const root = sheet?.getRoot?.();
      const inputs = root?.input ?? root?.businessObject?.input ?? [];
      const list = Array.isArray(inputs) ? inputs : [];
      for (const inp of list) normalizeInputClauseTypeRef(inp);
    } catch { /* ignore */ }
    this.restoreDmnView();
    if (this.xmlVisible()) {
      void this.refreshCodeContent("dmn");
    }
  }

  onDmnSelectionChanged(selection?: any[]): void {
    console.log("[DMN selection] raw:", selection);
    const sel = Array.isArray(selection) ? selection : [];
    for (const e of sel) {
      console.log("  el keys:", Object.keys(e || {}), "type:", e?.$type, "bo:", e?.businessObject?.$type, "col:", e?.column?.$type ?? e?.column?.businessObject?.$type);
    }
    let chosen: any = null;
    for (const e of sel) {
      const bo = e?.businessObject ?? e;
      if (String(bo?.$type ?? "").includes("InputClause") || String(bo?.$type ?? "").includes("OutputClause")) { chosen = bo; break; }
      const colBo = e?.column?.businessObject ?? e?.column;
      if (String(colBo?.$type ?? "").includes("InputClause") || String(colBo?.$type ?? "").includes("OutputClause")) { chosen = colBo; break; }
    }
    this.selectedDmnClause.set(chosen);
    console.log("  -> selectedDmnClause:", this.selectedDmnClause());
  }
  onDmnColumnSelected(clause: any): void {
    console.log("[DMN columnSelected] clause:", clause?.$type ?? clause?.businessObject?.$type, clause?.id ?? clause?.businessObject?.id);
    this.selectedDmnClause.set(clause ?? null);
  }



  @HostListener("document:click", ["$event"])
  onDmnDocumentClick(event: MouseEvent): void {
    if (this.session.mode() !== "dmn") return;
    if (!this.selectedDmnClause()) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest?.(".dmn-input-picker-float")) return;
    if (target.closest?.(".cdk-overlay-container")) return;
    if (target.closest?.("th.input-cell, th.output-cell, .edit-button")) return;
    if (target.closest?.(".context-menu-container, .context-menu")) return;
    this.selectedDmnClause.set(null);
  }

  onDmnChanged(): void {
    if (this.applyingCode()) return;
    this.session.markDmnDirty();
    if (this.xmlVisible()) {
      void this.refreshCodeContent("dmn");
    }
  }

  onFormEditorReady(editor: any): void {
    this.formEditor = editor;
    // The Form Settings pane and Components palette exist only now, and both
    // the preview dock and the "Form definition" caption are anchored to them,
    // so measure once the deferred block has laid out.
    requestAnimationFrame(() => this.measureFormJsPanes());
  }

  /**
   * Read form-js's pane widths into signals the CSS can use: the Form Settings
   * pane (so the preview dock and the caption can be anchored to its left edge)
   * and the Components palette (so the caption can skip it).
   *
   * <p>getBoundingClientRect().width is used rather than offsetWidth because it
   * is unaffected by the margin-left the preview slot adds to the settings pane -
   * measuring the border box keeps this stable while the preview is dragged.
   * Falls back to form-js's own defaults if a pane is not in the DOM yet.</p>
   */
  private measureFormJsPanes(): void {
    const host = this.canvasPane?.nativeElement;
    if (!host) return;
    const settings = host.querySelector(".fjs-properties-panel-container");
    const palette = host.querySelector(".fjs-palette-container");
    if (settings) {
      const width = Math.round(settings.getBoundingClientRect().width);
      if (width > 0) this.settingsWidth.set(width);
    }
    if (palette) {
      const width = Math.round(palette.getBoundingClientRect().width);
      if (width > 0) this.paletteWidth.set(width);
    }
  }

  onFormSchemaChanged(): void {
    const schema = this.formEditor?.saveSchema?.();
    if (schema) {
      this.session.updateFormSchema(schema as FormJsSchema);
      this.updateFormInputIfNeeded(schema as FormJsSchema);
    }
    // Keep the JSON code panel in sync with the editor, but never overwrite
    // unapplied code edits on every keystroke.
    if (this.jsonVisible() && !this.codeModified()) {
      void this.refreshCodeContent("form");
    }
  }

  /** Ensure formInput stays in sync when schema changes, but only for multi-page forms
   * that have x-form-js-pages in their schema. Legacy single-page forms are
   * unaffected, preserving the "work exactly as before" constraint. */
  private updateFormInputIfNeeded(schema: FormJsSchema): void {
    if (schema['x-form-js-pages'] !== undefined) {
      this.formInput.set(schema);
    }
  }

  /** Applies a designer wizard-page action (add / rename / move / delete / convert / move-field). */
  onFormPagesAction(action: FormPageAction): void {
    const schema = this.formDocument()?.schema ?? { type: "default", keyed: true, components: [] };
    const next = applyPageAction(schema, action);
    if (JSON.stringify(next) === JSON.stringify(schema)) return;
    void this.formCanvas?.applyEditorSchema(next);
    this.updateFormInputIfNeeded(next);
    // Synchronize the session's form document schema so that the
    // {@link formSchema} computed and the {@code app-form-pages} host component
    // receive the updated schema (with x-form-js-pages) and the Pages Navigator
    // renders the new page(s).
    this.session.setFormSchema(next);
  }

  /** Whether the form's service type is locked to the selected service's type. */
  readonly serverFormsForSelectedService = computed(() => {
    const id = this.formDocument()?.serviceId;
    if (!id) return [];
    return (this.serverForms() ?? []).filter((f) => f.serviceId === id);
  });


  readonly formServiceTypeLocked = signal(false);
  readonly selectedServiceForForm = signal<CatalogServiceOption | null>(null);
  readonly formServiceTypes = signal<ServiceTypeOption[]>([]);


  onTabRename(event: { id: string; name: string }): void {
    this.session.renameTab(event.id, event.name);
  }


  onFormServiceChange(serviceId: string): void {
    this.session.setFormService(serviceId.trim());
    if (!serviceId.trim()) {
      this.selectedServiceForForm.set(null);
      this.formServiceTypes.set([]);
      this.formServiceTypeLocked.set(false);
    }
  }

  onFormServiceSelected(service: CatalogServiceOption | null): void {
    this.selectedServiceForForm.set(service);
    this.formServiceTypes.set([]);
    this.formServiceTypeLocked.set(false);
    if (!service) return;
    this.customWorkflow.listServiceTypes(service.id).subscribe({
      next: (types) => {
        const active = (types ?? []).filter((t) => t.active !== false);
        this.formServiceTypes.set(active);
        const current = this.session.formDocument()?.serviceType;
        if (active.length === 1) {
          this.session.setFormServiceType(active[0].typeCode);
          this.formServiceTypeLocked.set(true);
        } else if (current && active.some((t) => t.typeCode === current)) {
          this.formServiceTypeLocked.set(true);
        } else {
          this.formServiceTypeLocked.set(false);
        }
        // Suggest a form key from service name + type when empty.
        const form = this.session.formDocument();
        if (form && !form.formKey && service.name) {
          const type =
            active.length === 1
              ? active[0].typeCode
              : (form.serviceType ?? "");
          const suggested = `${service.name}-${type}`
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
          if (suggested) this.session.setFormKey(suggested);
        }
      },
      error: () => {
        this.formServiceTypes.set([]);
        this.formServiceTypeLocked.set(false);
      },
    });
  }

  onFormServiceTypeChange(serviceType: string): void {
    this.session.setFormServiceType(serviceType.trim());
  }

  onFormKeyChange(formKey: string): void {
    this.session.setFormKey(formKey);
  }

  // ------------------------------------------------------ forms stored on the server

  /**
   * Loads the list of stored forms for the "open from server" menu. Populated
   * when form mode is entered rather than on every open of the menu, so the
   * strip does not fire a request per render.
   */
  refreshServerForms(): void {
    this.session
      .listForms()
      .pipe(
        map((forms) =>
          [...forms].sort((a, b) => {
            if (a.status !== b.status) return a.status === "PUBLISHED" ? -1 : 1;
            return (b.version ?? 0) - (a.version ?? 0);
          }),
        ),
      )
      .subscribe({
        next: (forms) => this.serverForms.set(forms),
        error: (err: unknown) => this.notify(`Could not load forms: ${describeError(err)}`),
      });
  }

  /**
   * Opens a form stored on the server as a new tab.
   *
   * <p>`loadForm` replaces the live form document, so - exactly like opening a
   * file - the outgoing tab's content is captured first and the result is
   * registered as a tab of its own rather than overwriting whatever form was
   * already open.</p>
   */
  loadServerForm(id: number): void {
    void this.captureActiveTab().then(() => {
      this.session.loadForm(id).subscribe({
        next: (form) => {
          this.session.registerActiveTab();
          // The editor reads `formInput`; the schema has to be in place before
          // the deferred block can instantiate it, as when opening a .form file.
          this.formInput.set(form.schema);
          this.notify(`Opened "${form.name}" (v${form.version}, ${form.status}).`);
        },
        error: (err: unknown) => this.notify(`Could not open the form: ${describeError(err)}`),
      });
    });
  }

  // --------------------------------------------------------- form view toggles

  /**
   * The Form Preview only means something with a form open, so the View menu
   * item is inert (and says why) in BPMN/DMN mode instead of flipping a signal
   * nothing is reading.
   */
  togglePreview(): void {
    if (this.session.mode() !== "form") {
      return this.notify("The form preview is only available for form documents.");
    }
    this.previewVisible.set(!this.previewVisible());
  }

  /**
   * Click on the vertical "Preview Form" tab. The same element is the resize
   * grab strip, and a drag ends with a click, so a drag that actually moved is
   * swallowed here rather than collapsing the preview the user was resizing.
   */
  togglePreviewFromTab(): void {
    if (this.previewDragMoved) {
      this.previewDragMoved = false;
      return;
    }
    this.togglePreview();
  }

  toggleJson(): void {
    if (this.session.mode() !== "form") {
      return this.notify("The JSON Schema is only available for form documents.");
    }
    void this.switchToSource();
  }

  async toggleXml(): Promise<void> {
    if (this.session.mode() !== "bpmn" && this.session.mode() !== "dmn") {
      return this.notify("The XML view is only available for BPMN and DMN documents.");
    }
    void this.switchToSource();
  }

  /** Paste XML from clipboard, switch to source view, then to diagram. */
  async pasteXmlFromClipboard(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      // Set the XML content directly, bypassing CodeMirror valueChange sync issues
      if (this.session.mode() === "bpmn") {
        this.xmlContent.set(text);
      } else if (this.session.mode() === "dmn") {
        this.xmlContent.set(text);
      } else if (this.session.mode() === "form") {
        this.jsonContent.set(text);
      }
      // Switch to source view, then to diagram to create the new diagram.
      // Await the mode write so Angular has rendered the source pane before the
      // import runs; switchToDiagram() reads the content we just set, so the
      // clipboard text is what gets imported (not a stale serialisation).
      const id = this.session.activeTabId();
      if (id !== null) {
        this.tabViewModes.update((m) => ({ ...m, [id]: "source" }));
      }
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      await this.switchToDiagram();
    } catch (err) {
      this.notify("Could not read from clipboard: " + describeError(err));
    }
  }

  // --------------------------------------------------------- source view

  /** Title for the source view header, depends on mode. */
  sourceViewTitle(): string {
    const mode = this.session.mode();
    if (mode === "form") return "Form JSON";
    if (mode === "dmn") return "DMN 1.3 XML";
    return "BPMN 2.0 XML";
  }

  /** Document kind for the code panel. */
  sourceViewKind(): "bpmn" | "dmn" | "form" {
    return this.session.mode() as "bpmn" | "dmn" | "form";
  }

  /** Language for the code editor. */
  sourceViewLanguage(): "xml" | "json" {
    return this.session.mode() === "form" ? "json" : "xml";
  }

  /**
   * Switch the active tab to the source (XML/JSON) view. Generates the code
   * from the current in-memory diagram, including unsaved changes.
   */
  async switchToSource(): Promise<void> {
    const id = this.session.activeTabId();
    if (id === null) return;
    const mode = this.session.mode();
    if (mode !== "bpmn" && mode !== "dmn" && mode !== "form") {
      return this.notify("The source view is not available for this document type.");
    }

    // Remember this tab is in source view.
    this.tabViewModes.update((m) => ({ ...m, [id]: "source" }));

    // Generate code from the current in-memory diagram (includes unsaved changes).
    const content = await this.currentContent();
    const text = content ?? "";
    if (mode === "form") {
      this.jsonContent.set(text);
    } else {
      this.xmlContent.set(text);
    }
    this.codeBaseline.set(text);
    this.codeIssues.set([]);
  }

  /**
   * Switch the active tab back to the diagram view.
   *
   * Always imports the code-panel text into the live editor — no explicit
   * Apply click required. This matches Camunda Modeler's behaviour: toggling
   * to the diagram renders whatever is in the code panel.
   *
   * If the code text equals the baseline (no edits since opening the code
   * view), the import is still performed but bpmn-js/dmn-js produce the same
   * diagram, so zoom/scroll/selection are effectively preserved.
   *
   * On import failure the switch is cancelled and the user stays in the code
   * view with a visible error banner.
   */
  async switchToDiagram(): Promise<void> {
    const id = this.session.activeTabId();
    if (id === null) return;

    const mode = this.session.mode();
    if (mode !== "bpmn" && mode !== "dmn" && mode !== "form") {
      return this.notify("The diagram view is not available for this document type.");
    }

    const value = this.currentCodeValue();
    if (!value || !value.trim()) {
      return this.notify("Nothing to apply.");
    }
    if (this.isReadOnly()) {
      return this.notify("This artifact is published and read-only; edits cannot be applied.");
    }

    // Validate first - never touch the visual editor on invalid input.
    try {
      if (mode === "form") {
        const size = checkSize(value, "form.json");
        if (!size.ok) { this.codeIssues.set(size.issues); return; }
        const parsed = checkJson(value);
        if (!parsed.ok) { this.codeIssues.set(parsed.issues); return; }
        const form = checkFormSchema(parsed.value);
        if (!form.ok) { this.codeIssues.set(form.issues); return; }
      } else {
        const fileName = mode === "bpmn" ? "diagram.bpmn" : "decision.dmn";
        const size = checkSize(value, fileName);
        if (!size.ok) { this.codeIssues.set(size.issues); return; }
        const xml = checkXmlWellFormed(value);
        if (!xml.ok) { this.codeIssues.set(xml.issues); return; }
      }
    } catch (err) {
      this.codeIssues.set([{ line: 1, column: 1, message: describeError(err) }]);
      return;
    }
    this.codeIssues.set([]);

    // After successful import, set skipCanvasReload to prevent re-importing
    // stale session XML in reloadCanvasForActiveTab during tab switches.
    this.skipCanvasReload.set(true);

    // Remove the covering code panel so the canvas is visible.
    this.tabViewModes.update((m) => ({ ...m, [id]: "diagram" }));

    // First macrotask: Angular runs change detection → canvas becomes visible.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    // Second macrotask: DOM is updated, canvas.visible → resized() works.
    await new Promise<void>(resolve => setTimeout(resolve, 0));

    // Import into the now-visible canvas. canvas.resized() forces bpmn-js to
    // recalculate dimensions after the canvas was hidden (display:none).
    this.applyingCode.set(true);
    try {
      if (mode === "bpmn") {
        if (!this.modeler) return this.notify("The BPMN editor is not ready yet.");
        const canvas = this.modeler.get("canvas");
        // Force dimension recalculation after canvas was hidden (display:none).
        canvas.resized();
        let xmlToImport = value;
        if (!hasBpmnDi(value)) {
          try {
            const { layoutProcess } = await import("bpmn-auto-layout");
            xmlToImport = (await layoutProcess(value)) as string;
          } catch (err) {
            console.warn("BPMN auto-layout failed, importing raw XML:", err);
          }
        }
        const importResult = await this.modeler.importXML(xmlToImport);
        if (importResult?.warnings?.length) {
          console.warn("BPMN import warnings:", importResult.warnings);
        }
        canvas.zoom("fit-viewport");
        this.validation.revalidate();
        const serialized = await this.currentContent();
        const finalXml = serialized ?? value;
        this.xmlContent.set(finalXml);
        this.codeBaseline.set(finalXml);
        this.syncBpmnProcessId(value);
        await this.warnBpmnCrossReferences(value);
        this.session.markDirty();
        this.captureTabContent(finalXml);
        this.notify("BPMN XML applied.");
      } else if (mode === "dmn") {
        if (!this.dmnModeler) return this.notify("The DMN editor is not ready yet.");
        await this.dmnModeler.importXML(value);
        const serialized = await this.currentContent();
        const finalXml = serialized ?? value;
        this.xmlContent.set(finalXml);
        this.codeBaseline.set(finalXml);
        this.syncDmnDecisionKey(value);
        this.session.markDmnDirty();
        this.captureTabContent(finalXml);
        this.notify("DMN XML applied.");
      } else if (mode === "form") {
        if (!this.formEditor) return this.notify("The form editor is not ready yet.");
        const parsed = JSON.parse(value) as unknown;
        const schema = prepareFormSchema(parsed);
        if (!schema) {
          this.codeIssues.set([{ line: 1, column: 1, message: "Not a recognised form document (expected a form-js schema with \"components\" or a Malam JSON Schema with \"properties\")." }]);
          return;
        }
        try {
          this.formEditor.importSchema(schema);
        } catch (err) {
          throw err;
        }
        this.jsonContent.set(value);
        this.codeBaseline.set(value);
        this.syncFormKeyFromSchema(schema);
        this.session.markFormDirty();
        this.session.updateFormSchema(schema);
        this.captureTabContent(value);
        this.notify("Form JSON applied.");
      }
    } catch (err) {
      // Import failed: keep the visual editor untouched and keep the user's text.
      // Restore the source view so the user can fix the XML in place.
      this.tabViewModes.update((m) => ({ ...m, [id]: "source" }));
      const warnings = (err as { warnings?: unknown[] } | null)?.warnings;
      const warningText = Array.isArray(warnings) && warnings.length
        ? ` Warnings: ${warnings.map((w) => String(w)).join("; ")}`
        : "";
      this.codeIssues.set([{ line: 1, column: 1, message: `${describeError(err)}${warningText}`.trim() }]);
      return;
    } finally {
      this.applyingCode.set(false);
    }

    this.onReturnToDiagram();
  }

  /**
   * Shared import routine for all three editor types (BPMN, DMN, Form).
   * Validates first, then imports into the live editor.
   *
   * Returns true on success, false on failure (user stays in code view).
   */
  private async importCodeIntoEditor(): Promise<boolean> {
    const mode = this.session.mode();
    const value = this.currentCodeValue();
    if (!value || !value.trim()) {
      return this.notify("Nothing to apply.") as unknown as boolean;
    }

    if (this.isReadOnly()) {
      return this.notify("This artifact is published and read-only; edits cannot be applied.") as unknown as boolean;
    }

    // ------------------------------------------------------------------ validate
    try {
      if (mode === "form") {
        const size = checkSize(value, "form.json");
        if (!size.ok) { this.codeIssues.set(size.issues); return false; }
        const parsed = checkJson(value);
        if (!parsed.ok) { this.codeIssues.set(parsed.issues); return false; }
        const form = checkFormSchema(parsed.value);
        if (!form.ok) { this.codeIssues.set(form.issues); return false; }
      } else {
        const fileName = mode === "bpmn" ? "diagram.bpmn" : "decision.dmn";
        const size = checkSize(value, fileName);
        if (!size.ok) { this.codeIssues.set(size.issues); return false; }
        const xml = checkXmlWellFormed(value);
        if (!xml.ok) { this.codeIssues.set(xml.issues); return false; }
      }
    } catch (err) {
      this.codeIssues.set([{ line: 1, column: 1, message: describeError(err) }]);
      return false;
    }
    this.codeIssues.set([]);

    // ------------------------------------------------------------------ import
    this.applyingCode.set(true);
    try {
      if (mode === "bpmn") {
        if (!this.modeler) return this.notify("The BPMN editor is not ready yet.") as unknown as boolean;
        let xmlToImport = value;
        if (!hasBpmnDi(value)) {
          try {
            const { layoutProcess } = await import("bpmn-auto-layout");
            xmlToImport = (await layoutProcess(value)) as string;
          } catch (err) {
            console.warn("BPMN auto-layout failed, importing raw XML:", err);
          }
        }
        const applyImportResult = await this.modeler.importXML(xmlToImport);
        if (applyImportResult?.warnings?.length) {
          console.warn("BPMN import warnings:", applyImportResult.warnings);
        }
        const applyCanvas = this.modeler.get("canvas");
        // The canvas is hidden while the source view is on screen; force a
        // resize before rendering, or bpmn-js measures a 0x0 container.
        applyCanvas.resized();
        applyCanvas.zoom("fit-viewport");
        this.validation.revalidate();
        const serialized = await this.currentContent();
        const finalXml = serialized ?? value;
        this.xmlContent.set(finalXml);
        this.codeBaseline.set(finalXml);
        this.syncBpmnProcessId(value);
        await this.warnBpmnCrossReferences(value);
        this.session.markDirty();
        this.captureTabContent(finalXml);
        this.notify("BPMN XML applied.");
      } else if (mode === "dmn") {
        if (!this.dmnModeler) return this.notify("The DMN editor is not ready yet.") as unknown as boolean;
        await this.dmnModeler.importXML(value);
        const serialized = await this.currentContent();
        const finalXml = serialized ?? value;
        this.xmlContent.set(finalXml);
        this.codeBaseline.set(finalXml);
        this.syncDmnDecisionKey(value);
        this.session.markDmnDirty();
        this.captureTabContent(finalXml);
        this.notify("DMN XML applied.");
      } else if (mode === "form") {
        if (!this.formEditor) return this.notify("The form editor is not ready yet.") as unknown as boolean;
        const parsed = JSON.parse(value) as unknown;
        const schema = prepareFormSchema(parsed);
        if (!schema) {
          this.codeIssues.set([{ line: 1, column: 1, message: "Not a recognised form document (expected a form-js schema with \"components\" or a Malam JSON Schema with \"properties\")." }]);
          return false;
        }
        try {
          this.formEditor.importSchema(schema);
        } catch (err) {
          throw err;
        }
        this.jsonContent.set(value);
        this.codeBaseline.set(value);
        this.syncFormKeyFromSchema(schema);
        this.session.markFormDirty();
        this.session.updateFormSchema(schema);
        this.captureTabContent(value);
        this.notify("Form JSON applied.");
      }
    } catch (err) {
      // Import failed: keep the visual editor untouched and keep the user's text.
      const warnings = (err as { warnings?: unknown[] } | null)?.warnings;
      const warningText = Array.isArray(warnings) && warnings.length
        ? ` Warnings: ${warnings.map((w) => String(w)).join("; ")}`
        : "";
      this.codeIssues.set([{ line: 1, column: 1, message: `${describeError(err)}${warningText}`.trim() }]);
      return false;
    } finally {
      this.applyingCode.set(false);
    }

    // On success, hand control back to the visual editor so the applied
    // document is actually rendered: switch the tab to the diagram view and let
    // bpmn-js/dmn-js re-measure + fit the freshly imported diagram.
    const appliedId = this.session.activeTabId();
    if (appliedId !== null) {
      this.tabViewModes.update((m) => ({ ...m, [appliedId]: "diagram" }));
    }
    this.onReturnToDiagram();
    return true;
  }

  /**
   * Prompt the user with Apply / Discard / Cancel when leaving the source view
   * with unapplied edits. Returns the user's choice.
   */
  private async promptApplyDiscardCancel(): Promise<ApplyDiscardChoice | null | undefined> {
    const name = this.displayName() || "this document";
    const view = this.sourceTabLabel();
    const ref = this.dialog.open<ApplyDiscardDialogComponent, ApplyDiscardDialogData, ApplyDiscardChoice>(
      ApplyDiscardDialogComponent,
      { data: { name, view }, width: "460px", autoFocus: false },
    );
    return firstValueFrom(ref.afterClosed());
  }

  /**
   * Called when returning to the diagram view. Resizes the canvas so the
   * diagram renders correctly at its previous zoom and position. Canvas
   * dimensions are zeroed while hidden ([hidden] → display: none), so
   * resized() must be called before fit-viewport.
   */
  private onReturnToDiagram(): void {
    const mode = this.session.mode();
    if (mode === "bpmn" && this.modeler) {
      try {
        const canvas = this.modeler.get("canvas");
        canvas.resized();
        canvas.zoom("fit-viewport");
      } catch { /* ignore */ }
    } else if (mode === "dmn" && this.dmnModeler) {
      try {
        const viewer = this.dmnViewer();
        const canvas = viewer?.get("canvas");
        canvas?.resized?.();
        canvas?.zoom?.("fit-viewport");
      } catch { /* ignore */ }
    }
  }

  /**
   * Forwards a user edit that bubbled up from the code editor through the panel
   * into the page-level content handlers. Wired via the panel's
   * `onUserEdit` input so edits reach the page even when the emitter-based
   * output chain is not delivering (e.g. outside a user-event context).
   */
  onUserEdit = (value: string): void => {
    this.onCodeContentChange(value);
  };

  /** Handle code editor content changes in the source view. */
  onCodeContentChange(value: any): void {
    if (this.session.mode() === "form") {
      this.jsonContent.set(value as string);
    } else {
      this.xmlContent.set(value as string);
    }
    // A fresh edit supersedes any stale validation result, so Apply stays
    // usable after the user fixes a previously invalid document.
    this.codeIssues.set([]);
  }

  /**
   * Before saving or publishing, ensure there are no unapplied code edits that
   * would be silently lost. Prompts Apply / Discard / Cancel when needed.
   * Returns false if the user cancelled.
   */
  private async ensureCodeApplied(): Promise<boolean> {
    if (!this.sourceViewActive() || !this.codeModified()) return true;
    const choice = await this.promptApplyDiscardCancel();
    if (choice === "cancel" || choice === undefined) return false;
    if (choice === "apply") {
      await this.applyCodePanel();
      return !this.codeModified();
    }
    return true;
  }

  private resetFormViews(): void {
    this.previewVisible.set(true);
    this.jsonVisible.set(false);
    this.jsonContent.set("");
    this.codeBaseline.set("");
    this.codeIssues.set([]);
    this.previewWidth.set(PREVIEW_DEFAULT_WIDTH);
    this.jsonHeight.set(JSON_DEFAULT_HEIGHT);
    const id = this.session.activeTabId();
    if (id !== null) {
      this.tabViewModes.update((m) => ({ ...m, [id]: "diagram" }));
    }
  }

  private resetDiagramViews(): void {
    this.xmlVisible.set(false);
    this.xmlHeight.set(JSON_DEFAULT_HEIGHT);
    this.xmlContent.set("");
    this.codeBaseline.set("");
    this.codeIssues.set([]);
    const id = this.session.activeTabId();
    if (id !== null) {
      this.tabViewModes.update((m) => ({ ...m, [id]: "diagram" }));
    }
  }

  // --------------------------------------------------------- code panels

  onXmlContentChange(value: any): void {
    this.xmlContent.set(value as string);
  }

  onJsonContentChange(value: any): void {
    this.jsonContent.set(value as string);
  }

  /**
   * Refresh the visible panel's text from the live model, asking first if there
   * are unapplied edits. After a successful refresh the baseline is re-set so
   * "modified" only reflects edits made *after* the refresh.
   */
  private async refreshCodeContent(kind: "bpmn" | "dmn" | "form"): Promise<void> {
    if (this.codeModified()) {
      const ok = window.confirm(
        "The code panel has unapplied changes. Refresh from the diagram anyway? Your unapplied edits will be lost.",
      );
      if (!ok) return;
    }
    const content = await this.currentContent();
    const value = content ?? "";
    if (kind === "form") this.jsonContent.set(value);
    else this.xmlContent.set(value);
    this.codeBaseline.set(value);
    this.codeIssues.set([]);
  }

  /** Close the visible code panel, prompting when there are unapplied edits. */
  async closeCodePanel(): Promise<void> {
    if (!this.confirmCloseIfModified()) return;
    const id = this.session.activeTabId();
    if (id !== null) {
      this.tabViewModes.update((m) => ({ ...m, [id]: "diagram" }));
    }
    this.codeBaseline.set("");
    this.codeIssues.set([]);
  }

  private confirmCloseIfModified(): boolean {
    if (!this.codeModified()) return true;
    return window.confirm("You have unapplied changes in the code panel. Close anyway?");
  }

  /**
   * Apply the visible panel's document to the visual editor. Validates first;
   * on failure the visual editor is left untouched and the user's text is kept.
   */
  async applyCodePanel(): Promise<void> {
    await this.importCodeIntoEditor();
  }

  private captureTabContent(content: string): void {
    const tabId = this.session.activeTabId();
    if (tabId !== null) this.session.setTabContent(tabId, content);
  }

  revertCodePanel(): void {
    const baseline = this.codeBaseline();
    if (!baseline) {
      return this.notify("Nothing to revert to.");
    }
    if (this.session.mode() === "form") this.jsonContent.set(baseline);
    else this.xmlContent.set(baseline);
    this.codeIssues.set([]);
    this.notify("Reverted to the last applied document.");
  }

  formatCodePanel(): void {
    const mode = this.session.mode();
    let value: string;
    let setter: (v: string) => void;
    let formatter: (t: string) => { ok: boolean; value?: string; issues: CodeIssue[] };
    if (mode === "form") {
      value = this.jsonContent();
      setter = (v) => this.jsonContent.set(v);
      formatter = formatJson;
    } else if (mode === "bpmn" || mode === "dmn") {
      value = this.xmlContent();
      setter = (v) => this.xmlContent.set(v);
      formatter = formatXml;
    } else {
      return;
    }
    if (!value.trim()) return;
    const result = formatter(value);
    if (result.ok && result.value !== undefined) {
      setter(result.value);
    } else {
      this.codeIssues.set(result.issues);
    }
  }

  /**
   * Import a dropped/selected file into the visible code panel. Only the file
   * type matching the current mode is accepted; the text is validated before
   * it replaces the panel content.
   */
  async importCodeFiles(files: any): Promise<void> {
    const fileList = files as FileList;
    const file = fileList.item(0);
    if (!file) return;
    const name = file.name;
    const text = await this.readFileAsText(file);
    const size = checkSize(text, name);
    if (!size.ok) { this.codeIssues.set(size.issues); return; }
    const lower = name.toLowerCase();
    const isJson = lower.endsWith(".json");
    const isXml = lower.endsWith(".xml") || lower.endsWith(".bpmn") || lower.endsWith(".dmn");
    const mode = this.session.mode();
    if (isJson) {
      if (mode !== "form") return this.notify("Open a form document before importing a .json file.");
      const parsed = checkJson(text);
      if (!parsed.ok) { this.codeIssues.set(parsed.issues); return; }
      const form = checkFormSchema(parsed.value);
      if (!form.ok) { this.codeIssues.set(form.issues); return; }
      this.jsonContent.set(text);
      this.codeBaseline.set(text);
      this.codeIssues.set([]);
      this.notify(`Imported ${name}.`);
    } else if (isXml) {
      if (mode !== "bpmn" && mode !== "dmn") return this.notify("Open a BPMN or DMN document before importing XML.");
      const xml = checkXmlWellFormed(text);
      if (!xml.ok) { this.codeIssues.set(xml.issues); }
      this.xmlContent.set(text);
      this.codeBaseline.set(text);
      this.notify(`Imported ${name}.`);
    } else {
      this.notify("Unsupported file type (.bpmn, .dmn, .xml, .json).");
    }
  }

  private readFileAsText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error ?? new Error("Could not read file."));
      reader.readAsText(file);
    });
  }

  /** Metadata sync: keep the BPMN process id in step with `<bpmn:process @id>`. */
  private syncBpmnProcessId(value: string): void {
    const processId = extractProcessId(value);
    if (!processId) return;
    const def = this.bpmnDocument();
    if (def && def.processId !== processId) {
      this.session.setBpmnProcessId(processId);
    }
  }

  /** Metadata sync: keep the DMN decision key in step with `<definitions @id>`, confirming when published. */
  private syncDmnDecisionKey(value: string): void {
    const dmnKey = extractDmnDefinitionsId(value);
    if (!dmnKey) return;
    const def = this.dmnDocument();
    if (!def || def.dmnKey === dmnKey) return;
    const published = def.status === "PUBLISHED" || def.deployed;
    if (published && !window.confirm(`The decision table is published. Changing its decision key to "${dmnKey}" may break references. Continue?`)) {
      return;
    }
    this.session.setDmnDecisionKey(dmnKey);
  }

  /** Metadata sync: suggest the form key from the schema `id` only when empty. */
  private syncFormKeyFromSchema(schema: FormJsSchema): void {
    const form = this.session.formDocument();
    if (form && !form.formKey && schema.id) {
      this.session.setFormKey(String(schema.id));
    }
  }

  /**
   * Cross-reference warning (non-blocking): a BPMN user task may reference a
   * form (`ethio:formDefinition @formKey`) or call a decision
   * (`ethio:calledDecision @decisionRef`) that isn't deployed yet.
   */
  private async warnBpmnCrossReferences(value: string): Promise<void> {
    const formKeys = extractEthioFormKeys(value);
    const decisionRefs = extractEthioCalledDecisionRefs(value);
    if (!formKeys.length && !decisionRefs.length) return;
    const warnings: string[] = [];
    try {
      const forms = await firstValueFrom(this.customWorkflow.listForms()).catch(() => [] as unknown[]);
      const deployedFormKeys = new Set((forms ?? []).map((f: unknown) => (f as { formKey?: string }).formKey).filter(Boolean));
      for (const key of formKeys) {
        if (!deployedFormKeys.has(key)) warnings.push(`formKey "${key}" is not deployed`);
      }
    } catch { /* ignore - non-blocking */ }
    try {
      const decisions = await firstValueFrom(this.session.listCallableDecisions()).catch(() => ({ decisionIds: [] } as unknown));
      const deployedDecisionIds = new Set((decisions as { decisionIds?: string[] }).decisionIds ?? []);
      for (const ref of decisionRefs) {
        if (!deployedDecisionIds.has(ref)) warnings.push(`decisionRef "${ref}" is not callable`);
      }
    } catch { /* ignore - non-blocking */ }
    if (warnings.length) {
      this.notify("BPMN references (non-blocking): " + warnings.join("; ") + ".");
    }
  }

  // ------------------------------------------------------------------ splitters

  /**
   * Drag the vertical "Preview Form" tab. The preview sits to the *right* of the
   * Form Definition, so the boundary moves opposite to the pointer: pulling left
   * widens the preview.
   *
   * <p>The dock is anchored to the row's right edge minus the Form Settings pane,
   * so that - not the pane's own right edge - is what the pointer is measured
   * from; the width is whatever is left between the pointer and that anchor,
   * less the tab's own strip. The grab offset keeps the pane from jumping when
   * the strip is caught anywhere other than its edge.</p>
   */
  startPreviewResize(event: PointerEvent): void {
    const pane = this.canvasPane?.nativeElement;
    if (!pane) return;
    const anchorRight = pane.getBoundingClientRect().right - this.settingsWidth();
    const widthAt = (x: number) => anchorRight - x - PREVIEW_TAB_WIDTH;
    const grabOffset = this.previewWidth() - widthAt(event.clientX);
    const max = (pane.clientWidth - this.settingsWidth()) * PREVIEW_MAX_SHARE;
    this.drag(
      event,
      "x",
      (x) => clamp(widthAt(x) + grabOffset, PREVIEW_MIN_WIDTH, max),
      this.previewWidth,
    );
  }

  /** Drag the JSON panel's top edge; its height grows as the pointer moves up. */
  startJsonResize(event: PointerEvent): void {
    const host = this.host.nativeElement;
    const bottom = host.getBoundingClientRect().bottom;
    this.drag(event, "y", (y) => clamp(bottom - y, JSON_MIN_HEIGHT, host.clientHeight * JSON_MAX_SHARE), this.jsonHeight);
  }

  /** Drag the XML panel's top edge; its height grows as the pointer moves up. */
  startXmlResize(event: PointerEvent): void {
    const host = this.host.nativeElement;
    const bottom = host.getBoundingClientRect().bottom;
    this.drag(event, "y", (y) => clamp(bottom - y, JSON_MIN_HEIGHT, host.clientHeight * JSON_MAX_SHARE), this.xmlHeight);
  }

  /**
   * Shared pointer-drag plumbing for both splitters.
   *
   * <p>Listeners go on `window` rather than the handle so the drag survives the
   * pointer leaving the 6px strip, and run outside Angular because a drag emits
   * a `pointermove` per frame - routing each one through change detection would
   * re-check the whole modeler sixty times a second for nothing. Signal writes
   * still refresh the bindings, because they mark the view dirty themselves.</p>
   *
   * <p>`previewDragMoved` records whether the pointer travelled far enough to
   * count as a drag, so the click event a browser fires after pointerup can tell
   * a real drag from a plain click on the same element. A few pixels of jitter
   * under the threshold is deliberately still a click: nobody means to resize a
   * 400px pane by 2px.</p>
   */
  private drag(
    event: PointerEvent,
    axis: "x" | "y",
    measure: (client: number) => number,
    target: WritableSignal<number>,
  ): void {
    event.preventDefault();
    event.stopPropagation();
    const origin = axis === "x" ? event.clientX : event.clientY;
    this.zone.runOutsideAngular(() => {
      let moved = false;
      const move = (ev: PointerEvent) => {
        if (!moved && Math.abs((axis === "x" ? ev.clientX : ev.clientY) - origin) <= DRAG_SLOP) {
          return;
        }
        moved = true;
        target.set(Math.round(measure(axis === "x" ? ev.clientX : ev.clientY)));
      };
      const stop = () => {
        this.previewDragMoved = moved;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        document.body.style.removeProperty("cursor");
        document.body.style.removeProperty("user-select");
      };
      document.body.style.cursor = axis === "x" ? "col-resize" : "row-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    });
  }

  onImportError(message: string): void {
    this.notify(`Could not load the document: ${message}`);
  }

  focusIssue(elementId: string): void {
    try {
      this.modeler?.get("selection").select(elementId);
    } catch {
      // issue refers to something no longer in the diagram
    }
  }

  // ------------------------------------------------------------------ commands

  undo(): void {
    this.commandStack()?.undo();
  }

  redo(): void {
    this.commandStack()?.redo();
  }

  zoom(direction: 1 | -1): void {
    const canvas = this.zoomTarget();
    if (!canvas) return;
    const current = canvas.zoom();
    canvas.zoom(Math.max(0.2, current + direction * 0.1));
  }

  zoomReset(): void {
    this.zoomTarget()?.zoom("fit-viewport");
  }

  // -------------------------------------------------------------------- helpers

  private commandStack(): any | null {
    return this.modeler?.get?.("commandStack") ?? this.dmnViewer()?.get?.("commandStack") ?? null;
  }

  private zoomTarget(): any | null {
    const canvas = this.modeler?.get?.("canvas");
    if (canvas?.zoom) return canvas;
    const dmnCanvas = this.dmnViewer()?.get?.("canvas");
    return dmnCanvas?.zoom ? dmnCanvas : null;
  }

  /** The dmn-js Manager holds services on the active view, not on itself. */
  private dmnViewer(): any | null {
    return this.dmnModeler?.getActiveViewer?.() ?? null;
  }

  /**
   * The DMN manager's currently active view as a tab-storable value, or null
   * when the DMN editor is not on screen or has not finished importing. Only the
   * provider type and element id are kept; the view object itself is rebuilt on
   * every import and not safe to hold on to.
   */
  private currentDmnView(): DmnViewState | null {
    const view = this.dmnModeler?.getActiveView?.();
    if (!view?.type || !view?.id) return null;
    return { type: view.type, id: view.id };
  }

  /**
   * Reopens the view the active DMN tab was last on.
   *
   * <p>A tab can be on the DRD, on a decision table, or on an expression, and
   * that choice lives in the dmn-js manager rather than in the XML. The manager
   * remembers it only within one instance, so a recreated canvas (a cross-kind
   * tab switch) and an explicit re-import both fall back to the diagram unless
   * the saved view is reopened here.</p>
   *
   * <p>Matching is by element id first, then by type, so a view survives edits
   * that change the decision's name or logic; if neither matches, the manager's
   * own choice is left untouched rather than forced onto an unrelated view.</p>
   */
  private restoreDmnView(): void {
    if (this.session.mode() !== "dmn" || !this.dmnModeler) return;
    const tabId = this.session.activeTabId();
    const saved = tabId === null ? null : this.session.tabDmnView(tabId);
    if (!saved) return;
    const views: any[] = this.dmnModeler.getViews?.() ?? [];
    const view =
      views.find((candidate) => candidate.type === saved.type && candidate.id === saved.id) ??
      views.find((candidate) => candidate.type === saved.type);
    if (!view) return;
    void this.dmnModeler.open(view);
  }

  /**
   * The active document's file content, serialised by whichever editor owns it:
   * bpmn-js and dmn-js produce XML, and a form's `.form` file holds the form-js
   * document. Returns null (having said why) when nothing can be serialised.
   *
   * <p>The result is also written to the active tab, which is where it is kept:
   * once the editor is gone the content cannot be produced again, and both Save
   * All and the deploy bundle read an off-screen document from there.</p>
   */
  private async currentContent(): Promise<string | null> {
    const mode = this.session.mode();
    if (mode === null) return null;
    const content = await this.serialize(mode);
    const tabId = this.session.activeTabId();
    if (content !== null && tabId !== null) this.session.setTabContent(tabId, content);
    return content;
  }

  /**
   * Serialises one kind with whichever editor exists right now. Only the kind
   * on screen has an editor; for anything else this resolves null without
   * complaining, because "no editor" is expected rather than an error.
   */
  private async serialize(kind: WorkflowFileKind): Promise<string | null> {
    if (kind === "form") {
      const form = this.session.formDocument();
      return form ? serializeFormSchema(form.schema) : null;
    }
    if (kind === "dmn") {
      // The dmn-js *Manager*, not its active viewer: serialisation is a Manager
      // API (`saveXML`), the same split `editorService` exists for. Asking the
      // viewer for `saveXML` throws, and the caller only sees a null.
      if (!this.dmnModeler) {
        this.notify("The decision table editor is not ready yet - try again in a moment.");
        return null;
      }
      try {
        const { xml } = await this.dmnModeler.saveXML({ format: true });
        return xml ?? null;
      } catch (err) {
        this.notify(`Could not serialise the decision table: ${describeError(err)}`);
        return null;
      }
    }
    if (!this.modeler) return null;
    try {
      const { xml } = await this.modeler.saveXML({ format: true });
      return xml ?? null;
    } catch (err) {
      this.notify(`Could not serialise the diagram: ${describeError(err)}`);
      return null;
    }
  }

  private notify(message: string): void {
    this.snackBar.open(message, "Dismiss", { duration: 3000 });
  }
}

function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  const candidate = err as { error?: { message?: string; error?: string } | string; message?: string } | null;
  const body = candidate?.error;
  if (typeof body === "string" && body) return body;
  if (body && typeof body === "object") {
    if (typeof body.message === "string" && body.message) return body.message;
    if (typeof body.error === "string" && body.error) return body.error;
  }
  if (typeof candidate?.message === "string" && candidate.message) return candidate.message;
  return "unexpected error";
}

/**
 * Backend error bodies are `{error: "..."}` (CustomWorkflowException) or a
 * ProblemDetail with `message` - both one level deeper than `describeError`
 * reads, so a 400 would otherwise degrade to "unexpected error".
 */
function describePackageError(err: unknown): string {
  const body = (err as { error?: unknown } | null)?.error;
  if (typeof body === "string" && body) return body;
  if (body && typeof body === "object") {
    const { message, error } = body as { message?: string; error?: string };
    if (message) return message;
    if (typeof error === "string" && error) return error;
  }
  return describeError(err);
}