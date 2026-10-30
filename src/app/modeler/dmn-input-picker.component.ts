import { CommonModule } from "@angular/common";
import { Component, Input, Output, EventEmitter, OnChanges, SimpleChanges, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatCheckboxModule } from "@angular/material/checkbox";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatSelectModule } from "@angular/material/select";
import { MatTooltipModule } from "@angular/material/tooltip";
import { DmnVariableCatalogEntry } from "../core/dmn/dmn-variable-catalog";
import { applyFieldToInputClause, isLinkedToField, syncInputValues, inputValuesText, inputExpressionText } from "../core/dmn/dmn-input-binding";
import { feelStringLiteralList } from "../core/dmn/dmn-variable-catalog";

@Component({
  selector: "app-dmn-input-picker",
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatTooltipModule],
  template: `
    <button
      *ngIf="!visible()"
      mat-icon-button
      class="picker-edge-tab"
      [matTooltip]="visible() ? 'Hide properties panel' : 'Show properties panel'"
      aria-label="Toggle properties panel"
      (click)="toggle()"
    >
      <mat-icon>settings</mat-icon>
    </button>
    <div class="picker" *ngIf="visible()">
      <div class="picker-header">
        <div class="title">{{ isOutputClause ? 'DMN output column' : 'DMN input column' }}</div>
        <button
          mat-icon-button
          class="toggle"
          [class.active]="visible()"
          [matTooltip]="visible() ? 'Hide properties panel' : 'Show properties panel'"
          aria-label="Toggle properties panel"
          (click)="toggle()"
        >
          <mat-icon>settings</mat-icon>
        </button>
      </div>
      <div class="source">{{ formSourceLabel }}</div>
      <div class="source">Form fields: {{ catalog.length }} available</div>
      <div class="empty" *ngIf="!selectedClause">Select an input column in the table.</div>
      <div class="empty" *ngIf="selectedClause && isOutputClause">Output column — read-only for now.</div>
      <div class="empty" *ngIf="!isOutputClause && catalog.length === 0">This form has no fields usable as DMN inputs.</div>
      <div class="empty" *ngIf="!hasForm">No form is linked to this decision. Choose a form below.</div>
      <mat-form-field appearance="outline" class="full" *ngIf="!isOutputClause && catalog.length > 0 && selectedClause">
        <mat-label>Field</mat-label>
        <mat-select [ngModel]="selectedName" (ngModelChange)="onPick($event)">
          <mat-option *ngFor="let e of catalog" [value]="e.name">
            {{ e.label }} <span class="secondary">{{ e.formKey }}</span>
            <span class="badge">{{ e.dmnType }}</span>
          </mat-option>
        </mat-select>
      </mat-form-field>
      <div class="status" *ngIf="!isOutputClause && linked">Linked: {{ linked.label }}</div>
      <div class="status muted" *ngIf="!isOutputClause && !linked">Not linked to a form field.</div>
      <div class="actions" *ngIf="!isOutputClause">
        <button mat-stroked-button (click)="sync()" [disabled]="!linked">Sync options</button>
      </div>
      <div class="advanced" *ngIf="!isOutputClause">
        <mat-checkbox [(ngModel)]="advanced">Advanced: custom FEEL expression</mat-checkbox>
        <div class="warn" *ngIf="advanced && unknownVariable">Warning: references an unknown variable.</div>
      </div>
    </div>
  `,
  styles: [`
    .picker { padding: 12px; font-size: 13px; }
    .title { font-weight: 600; margin-bottom: 4px; }
    .source { font-size: 11px; color: #666; margin-bottom: 8px; }
    .full { width: 100%; }
    .secondary { color: #888; font-size: 11px; margin-left: 6px; }
    .badge { background: #eee; border-radius: 4px; padding: 0 4px; font-size: 10px; margin-left: 4px; }
    .status { margin: 4px 0; }
    .muted { color: #888; }
    .actions { margin: 8px 0; }
    .warn { color: #b00; font-size: 11px; }
    .picker-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
    .toggle { width: 32px; height: 32px; }
    .picker-edge-tab { position: fixed; right: 12px; top: 48px; z-index: 1000; background: #fff; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,.15); }
  `],
})
export class DmnInputPickerComponent implements OnChanges {
  @Input() selectedClause: any = null;
  @Input() catalog: DmnVariableCatalogEntry[] = [];
  @Input() formSourceLabel = "";
  @Input() hasForm = true;
  @Input() modeler: any = null;
  @Output() picked = new EventEmitter<DmnVariableCatalogEntry>();

  selectedName = "";
  advanced = false;
  unknownVariable = false;
  private lastAutoLabels = new WeakMap<object, string>();
  private registeredStacks = new Set<any>();

  private getCommandStack(): any {
    try {
      const viewer = this.modeler?.getActiveViewer?.() ?? this.modeler;
      return viewer?.get?.("commandStack") ?? null;
    } catch { return null; }
  }

  private getModdle(): any {
    try {
      const viewer = this.modeler?.getActiveViewer?.() ?? this.modeler;
      return viewer?.get?.("moddle") ?? null;
    } catch { return null; }
  }
  visible = signal(true);

  constructor() {
    try {
      const raw = localStorage.getItem("dmn-input-picker-visible");
      if (raw !== null) this.visible.set(raw === "true");
    } catch { /* ignore */ }
  }

  toggle() {
    this.visible.set(!this.visible());
    try { localStorage.setItem("dmn-input-picker-visible", String(this.visible())); } catch { /* ignore */ }
  }



  get isOutputClause() { return String(this.selectedClause?.$type ?? "").includes("OutputClause"); }

  get linked() { return isLinkedToField(this.selectedClause, this.catalog); }

  ngOnChanges() {
    const l = isLinkedToField(this.selectedClause, this.catalog);
    this.selectedName = l ? l.name : "";
  }

  onPick(name: string) {
    const entry = this.catalog.find((e) => e.name === name);
    if (!entry || !this.selectedClause) return;
    const clause = this.selectedClause;
    const typeRef = entry.dmnType === "date and time" ? "date and time" : entry.dmnType;
    const expression = entry.name;
    let inputValues: string | null = null;
    if (entry.allowedValues && entry.allowedValues.length > 0) {
      inputValues = feelStringLiteralList(entry.allowedValues);
    }
    const currentLabel = String(clause.label ?? "");
    const lastAuto = this.lastAutoLabels.get(clause as object);
    const sameField = inputExpressionText(clause).trim() === entry.name;
    let label: string;
    if (sameField && lastAuto !== undefined && currentLabel !== lastAuto && currentLabel.trim() !== "") {
      label = currentLabel;
    } else {
      label = entry.label;
    }

    const commandStack = this.getCommandStack();
    const moddle = this.getModdle();
    if (commandStack && moddle) {
      if (!this.registeredStacks.has(commandStack)) {
        const handler = new UpdateDmnInputClauseHandler(moddle);
        commandStack.register("ethio.updateDmnInput", handler);
        this.registeredStacks.add(commandStack);
      }
      try {
        commandStack.execute("ethio.updateDmnInput", {
          element: clause,
          label,
          text: expression,
          typeRef,
          inputValues,
        });
      } catch { /* ignore */ }
    } else {
      clause.label = label;
      if (!clause.inputExpression || typeof clause.inputExpression === "string") {
        clause.inputExpression = { text: expression, typeRef };
      } else {
        clause.inputExpression.text = expression;
        clause.inputExpression.typeRef = typeRef;
      }
      if (inputValues !== null) {
        if (!clause.inputValues || typeof clause.inputValues === "string") {
          clause.inputValues = { text: inputValues };
        } else {
          clause.inputValues.text = inputValues;
        }
      }
    }
    if (label === entry.label) {
      this.lastAutoLabels.set(clause as object, entry.label);
    }
    this.picked.emit(entry);
  }

  sync() {
    const entry = isLinkedToField(this.selectedClause, this.catalog);
    if (!entry) return;
    syncInputValues(this.selectedClause, entry);
    const modeling = this.getModeling();
    if (modeling) {
      try { modeling.updateProperties(this.selectedClause, { inputValues: this.selectedClause.inputValues }); } catch { /* ignore */ }
    }
  }

  private getModeling(): any {
    try {
      const viewer = this.modeler?.getActiveViewer?.() ?? this.modeler;
      return viewer?.get?.("modeling") ?? null;
    } catch { return null; }
  }
}


class UpdateDmnInputClauseHandler {
  _moddle: any;
  constructor(moddle: any) { this._moddle = moddle; }

  execute(context: any) {
    const { element, label, text, typeRef, inputValues } = context;
    const old = {
      label: element.label,
      text: element.inputExpression ? element.inputExpression.text : undefined,
      typeRef: element.inputExpression ? element.inputExpression.typeRef : undefined,
      inputValuesText: element.inputValues ? element.inputValues.text : undefined,
      hadInputValues: !!element.inputValues,
    };
    element.label = label;
    if (!element.inputExpression || typeof element.inputExpression === "string") {
      element.inputExpression = this._moddle.create("dmn:LiteralExpression", { text: text, typeRef: typeRef });
    } else {
      element.inputExpression.text = text;
      element.inputExpression.typeRef = typeRef;
    }
    if (inputValues !== null && inputValues !== undefined) {
      if (!element.inputValues || typeof element.inputValues === "string") {
        element.inputValues = this._moddle.create("dmn:UnaryTests", { text: inputValues });
      } else {
        element.inputValues.text = inputValues;
      }
    }
    context.old = old;
    const dirty: any[] = [element];
    if (element.inputExpression && typeof element.inputExpression !== "string") dirty.push(element.inputExpression);
    if (element.inputValues && typeof element.inputValues !== "string") dirty.push(element.inputValues);
    return dirty;
  }

  revert(context: any) {
    const { element, old } = context;
    element.label = old.label;
    if (element.inputExpression && typeof element.inputExpression !== "string") {
      element.inputExpression.text = old.text;
      element.inputExpression.typeRef = old.typeRef;
    }
    if (old.hadInputValues) {
      if (!element.inputValues || typeof element.inputValues === "string") {
        element.inputValues = this._moddle.create("dmn:UnaryTests", { text: old.inputValuesText ?? "" });
      } else {
        element.inputValues.text = old.inputValuesText;
      }
    } else {
      delete element.inputValues;
    }
    const dirty: any[] = [element];
    if (element.inputExpression && typeof element.inputExpression !== "string") dirty.push(element.inputExpression);
    if (element.inputValues && typeof element.inputValues !== "string") dirty.push(element.inputValues);
    return dirty;
  }
}
