import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, computed, inject, signal } from "@angular/core";
import { FormsModule, ReactiveFormsModule, FormControl } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from "@angular/material/autocomplete";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { MatTooltipModule } from "@angular/material/tooltip";
import { debounceTime, distinctUntilChanged, startWith } from "rxjs/operators";
import { CustomWorkflowService, ServiceTypeOption } from "../../core/services/custom-workflow.service";
import type { DeployedForm } from "../../core/services/custom-workflow.service";
import { serviceTypeLabel } from "../service-type-label";

@Component({
  selector: "app-service-type-picker",
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, MatButtonModule, MatAutocompleteModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, MatTooltipModule],
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic" class="type-picker">
      <mat-label>Service type</mat-label>
      <input matInput [formControl]="searchControl" [matAutocomplete]="auto" (input)="onInput()"
        [disabled]="disabled || !serviceId || loading()" placeholder="Search service types…" />
      <mat-spinner *ngIf="loading()" diameter="18" matSuffix></mat-spinner>
      <mat-autocomplete #auto [displayWith]="displayWith" (optionSelected)="onSelected($event)">
        <mat-option *ngIf="loading()" disabled>Loading types…</mat-option>
        <mat-option *ngIf="!loading() && filtered().length === 0" disabled>No service types found</mat-option>
        <mat-option *ngFor="let t of filtered()" [value]="t.typeCode">
          <span class="primary">{{ displayName(t) }}</span>
          <span class="secondary">
            {{ t.typeCode }}
            <span *ngIf="formFor(t.typeCode) as f" class="badge">{{ f.status }} v{{ f.version }}</span>
          </span>
        </mat-option>
      </mat-autocomplete>
      <mat-hint *ngIf="!serviceId">Select a service first</mat-hint>
      <mat-hint *ngIf="serviceId && !loading() && options().length === 0">This service has no service types defined</mat-hint>
      <mat-hint *ngIf="clearedNotice()">Service type cleared</mat-hint>
    </mat-form-field>
    <div class="existing" *ngIf="selectedExistingForm() as f">
      This type already has a form ({{ f.status }} v{{ f.version }}{{ f.formKey ? ' · ' + f.formKey : '' }}).
      <button mat-stroked-button type="button" (click)="openExisting.emit(f)">Open existing form</button>
    </div>
  `,
  styles: [`.type-picker{min-width:180px}.primary{display:block}.secondary{display:block;font-size:11px;opacity:.7}.badge{margin-left:6px;padding:1px 6px;border-radius:8px;background:rgba(63,81,181,.12);font-size:10px}.existing{font-size:11px;padding:4px 0;display:flex;gap:8px;align-items:center}`],
})
export class ServiceTypePickerComponent implements OnChanges, OnInit {
  private readonly api = inject(CustomWorkflowService);
  @Input() serviceId: string | null = null;
  @Input() value: string | null = null;
  @Input() existingForms: DeployedForm[] = [];
  @Input() currentFormKey: string | null = null;
  @Input() disabled = false;
  @Output() valueChange = new EventEmitter<string | null>();
  @Output() openExisting = new EventEmitter<DeployedForm>();

  readonly loading = signal(false);
  readonly options = signal<ServiceTypeOption[]>([]);
  readonly clearedNotice = signal(false);
  readonly selectedExistingForm = signal<DeployedForm | null>(null);
  readonly searchControl = new FormControl("", { nonNullable: true });
  readonly searchText = signal(this.searchControl.value);

  readonly filtered = computed(() => {
    const q = this.searchText().toLocaleLowerCase().trim();
    const list = this.options();
    if (!q) return list;
    return list.filter((t) => (t.displayName + " " + t.typeCode).toLocaleLowerCase().includes(q));
  });

  ngOnInit(): void {
    this.searchControl.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe((v) => this.searchText.set(v));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["serviceId"]) {
      const previous = changes["serviceId"].previousValue as string | null;
      const hadValue = !!this.value;
      if (previous && hadValue) {
        this.clearedNotice.set(true);
        window.setTimeout(() => this.clearedNotice.set(false), 2500);
        this.valueChange.emit(null);
      }
      this.selectedExistingForm.set(null);
      this.loadTypes(this.serviceId);
    }
    if (changes["value"] && !changes["serviceId"]) {
      this.syncFromValue();
      this.updateExisting();
    }
    if (changes["existingForms"]) {
      this.updateExisting();
    }
  }

  private loadTypes(serviceId: string | null): void {
    this.options.set([]);
    if (!serviceId) { this.syncFromValue(); return; }
    this.loading.set(true);
    this.api.listServiceTypes(serviceId).subscribe({
      next: (list) => {
        const active = (list ?? []).filter((t) => t.active !== false);
        this.options.set(active);
        this.loading.set(false);
        if (active.length === 1 && !this.value) {
          this.valueChange.emit(active[0].typeCode);
        }
        this.syncFromValue();
        this.updateExisting();
      },
      error: () => { this.loading.set(false); this.syncFromValue(); this.updateExisting(); },
    });
  }

  private syncFromValue(): void {
    const v = this.value ?? null;
    if (!v) { this.searchControl.setValue("", { emitEvent: false }); this.searchText.set(""); this.selectedExistingForm.set(null); return; }
    const opt = this.options().find((t) => t.typeCode.toLowerCase() === v.toLowerCase());
    if (opt) {
      const label = opt.displayName || serviceTypeLabel(opt.typeCode);
      this.searchControl.setValue(label, { emitEvent: false });
      this.searchText.set(label);
    } else {
      const label = `${v} (not in current list)`;
      this.searchControl.setValue(label, { emitEvent: false });
      this.searchText.set("");
    }
    this.updateExisting();
  }

  private updateExisting(): void {
    const v = this.value ?? null;
    if (!v) { this.selectedExistingForm.set(null); return; }
    const match = (this.existingForms ?? []).find(
      (f) => (f.serviceType ?? "").toLowerCase() === v.toLowerCase(),
    );
    if (match && this.currentFormKey && match.formKey === this.currentFormKey) {
      this.selectedExistingForm.set(null);
      return;
    }
    this.selectedExistingForm.set(match ?? null);
  }

  displayName(t: ServiceTypeOption): string {
    return t.displayName || serviceTypeLabel(t.typeCode);
  }

  formFor(code: string): DeployedForm | null {
    return (this.existingForms ?? []).find(
      (f) => (f.serviceType ?? "").toLowerCase() === code.toLowerCase(),
    ) ?? null;
  }

  displayWith = (value: unknown): string => {
    if (value && typeof value === "object") {
      const t = value as ServiceTypeOption;
      return t.displayName || serviceTypeLabel(t.typeCode);
    }
    const code = value as string;
    const opt = this.options().find((t) => t.typeCode.toLowerCase() === (code ?? "").toLowerCase());
    if (opt) return opt.displayName || serviceTypeLabel(opt.typeCode);
    if (code) return `${code} (not in current list)`;
    return "";
  };

  onInput(): void {
    if (this.searchControl.value === "") this.valueChange.emit(null);
  }

  onSelected(ev: MatAutocompleteSelectedEvent): void {
    const code = ev.option.value as string;
    const opt = this.options().find((t) => t.typeCode === code);
    const label = opt ? (opt.displayName || serviceTypeLabel(opt.typeCode)) : `${code} (not in current list)`;
    this.searchControl.setValue(label, { emitEvent: false });
    this.searchText.set(label);
    this.valueChange.emit(code);
    this.updateExisting();
  }
}
