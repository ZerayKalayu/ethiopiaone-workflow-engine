import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { FormsModule, ReactiveFormsModule, FormControl } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from "@angular/material/autocomplete";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { MatTooltipModule } from "@angular/material/tooltip";
import { debounceTime, distinctUntilChanged, startWith } from "rxjs/operators";
import { CustomWorkflowService, CatalogServiceOption } from "../../core/services/custom-workflow.service";

@Component({
  selector: "app-service-picker",
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, MatButtonModule, MatAutocompleteModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, MatTooltipModule],
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic" class="service-picker">
      <mat-label>Service</mat-label>
      <input matInput [formControl]="searchControl" [matAutocomplete]="auto" (input)="onInput()" [disabled]="disabled" placeholder="Search services…" />
      <mat-spinner *ngIf="loading()" diameter="18" matSuffix></mat-spinner>
      <button *ngIf="selectedId() && !loading()" mat-icon-button matSuffix type="button" (click)="clear()"><mat-icon>close</mat-icon></button>
      <mat-autocomplete #auto [displayWith]="displayWith" (optionSelected)="onSelected($event)">
        <mat-option *ngIf="loading()" disabled>Loading services…</mat-option>
        <mat-option *ngIf="!loading() && filtered().length === 0" disabled>No services found</mat-option>
        <mat-option *ngFor="let svc of filtered()" [value]="svc.id">
          <span class="primary">{{ svc.name }}</span>
          <span class="secondary">{{ secondaryLine(svc) }}</span>
        </mat-option>
      </mat-autocomplete>
      <mat-hint *ngIf="selectedId() && !resolvedService()">Unknown service — id kept in technical details</mat-hint>
    </mat-form-field>
    <details class="tech" *ngIf="selectedId()">
      <summary>Technical details</summary>
      <div class="tech__row">
        <span class="tech__label">Service id (UUID)</span>
        <code>{{ selectedId() }}</code>
        <button mat-icon-button type="button" (click)="copy()"><mat-icon>content_copy</mat-icon></button>
      </div>
    </details>
  `,
  styles: [`.service-picker{min-width:220px}.primary{display:block}.secondary{display:block;font-size:11px;opacity:.7}.tech{font-size:11px;margin-top:2px}.tech__row{display:flex;align-items:center;gap:6px}.tech__label{opacity:.7}code{font-family:monospace;user-select:all}`],
})
export class ServicePickerComponent implements OnInit {
  private readonly api = inject(CustomWorkflowService);
  @Input() value: string | null = null;
  @Input() disabled = false;
  @Output() valueChange = new EventEmitter<string | null>();
  @Output() serviceChange = new EventEmitter<CatalogServiceOption | null>();

  readonly loading = signal(false);
  readonly services = signal<CatalogServiceOption[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly searchControl = new FormControl("", { nonNullable: true });

  readonly searchText = signal(this.searchControl.value);

  readonly resolvedService = computed(() => {
    const id = this.selectedId();
    if (!id) return null;
    return this.services().find((s) => s.id === id) ?? null;
  });

  readonly filtered = computed(() => {
    const q = (this.searchText() ?? "").toLocaleLowerCase().trim();
    const list = this.services();
    if (!q) return list.slice(0, 60);
    return list.filter((s) => (s.name + " " + (s.code ?? "")).toLocaleLowerCase().includes(q));
  });

  ngOnInit(): void {
    this.searchControl.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe((v) => this.searchText.set(v));
    this.loading.set(true);
    this.api.listCatalogServices().subscribe({
      next: (list) => { this.services.set(list ?? []); this.loading.set(false); this.syncFromValue(); },
      error: () => { this.loading.set(false); },
    });
  }

  ngOnChanges(): void {
    if (!this.loading()) this.syncFromValue();
  }

  private syncFromValue(): void {
    const v = this.value ?? null;
    this.selectedId.set(v);
    if (!v) { this.searchControl.setValue("", { emitEvent: false }); this.searchText.set(""); return; }
    const svc = this.services().find((s) => s.id === v);
    if (svc) { this.searchControl.setValue(svc.name, { emitEvent: false }); this.searchText.set(svc.name); this.serviceChange.emit(svc); }
    else { this.searchControl.setValue("Unknown service", { emitEvent: false }); this.searchText.set(""); this.serviceChange.emit(null); }
  }

  displayWith = (value: unknown): string => {
    if (value && typeof value === "object") return (value as CatalogServiceOption).name ?? "";
    const id = value as string;
    if (this.selectedId() && id === this.selectedId()) {
      const svc = this.resolvedService();
      if (svc) return svc.name;
      if (this.selectedId()) return "Unknown service";
    }
    return id ?? "";
  };

  onInput(): void {
    if (this.searchControl.value === "") this.clear();
  }

  onSelected(ev: MatAutocompleteSelectedEvent): void {
    const id = ev.option.value as string;
    const svc = this.services().find((s) => s.id === id) ?? null;
    this.selectedId.set(id);
    this.searchControl.setValue(svc?.name ?? "", { emitEvent: false });
    this.searchText.set(svc?.name ?? "");
    this.valueChange.emit(id);
    this.serviceChange.emit(svc);
  }

  clear(): void {
    this.selectedId.set(null);
    this.searchControl.setValue("", { emitEvent: false });
    this.searchText.set("");
    this.valueChange.emit(null);
    this.serviceChange.emit(null);
  }

  secondaryLine(svc: CatalogServiceOption): string {
    const parts: string[] = [];
    if (svc.code) parts.push(svc.code);
    if (svc.orgId) parts.push(svc.orgId);
    return parts.join(" · ");
  }

  async copy(): Promise<void> {
    const id = this.selectedId();
    if (!id) return;
    try { await navigator.clipboard.writeText(id); } catch { /* ignore */ }
  }
}


