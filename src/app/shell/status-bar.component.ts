import { CommonModule } from "@angular/common";
import { HttpClient } from "@angular/common/http";
import { Component, OnDestroy, OnInit, inject, signal } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { Observable, Subject, catchError, map, of, switchMap, takeUntil, timer } from "rxjs";
import { BACKEND_HEALTH_URL, ENGINE_LABEL, MODELER_VERSION } from "../core/config";
import {
  AppShellService,
  EMPTY_COMMANDS,
  ModelerMenuCommands,
} from "../core/services/app-shell.service";

/** How often the bar re-probes the backend's actuator health endpoint. */
const HEALTH_POLL_MS = 15_000;

/**
 * The persistent bottom status bar, laid out in the Camunda Modeler arrangement:
 * identity and reachability on the left, work-in-progress on the right.
 *
 * <ul>
 *   <li><b>Engine + connection</b> — the static engine label and a dot driven by
 *       `GET /actuator/health`, which is one of the anonymous actuator routes, so
 *       no session is needed to ask whether the backend is there.</li>
 *   <li><b>Problems</b> — the live error/warning tallies; clicking jumps to the
 *       tab that carries the findings behind them.</li>
 *   <li><b>Release</b> — mirrors the toolbar lifecycle: Publish for a bound
 *       workflow, Deploy (test) for a standalone document. One control, so there
 *       is no second place to agree about.</li>
 *   <li><b>Start Instance</b> — `POST /api/v1/custom-workflows/instances`, which
 *       the backend has always offered but no client surface used before this
 *       bar. It stays disabled until a definition has actually reached the engine.</li>
 * </ul>
 *
 * <p>The bar is global chrome (mounted once under the router), so every command
 * goes through {@link AppShellService} to whatever editor is mounted; with no
 * editor, {@link EMPTY_COMMANDS} keeps it inert rather than throwing.</p>
 */
@Component({
  selector: "app-status-bar",
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="bar">
      <!-- Identity + reachability -->
      <span class="group">
        <span class="engine">
          <mat-icon class="engine__icon">hub</mat-icon>
          {{ engineLabel }}
          <span class="engine__version">{{ engineVersion }}</span>
        </span>

        <span
          class="connection"
          [class.connection--offline]="connection() === 'offline'"
          [class.connection--checking]="connection() === 'checking'"
          [attr.aria-label]="connectionText"
          [matTooltip]="connectionTooltip"
        >
          <span class="connection__dot"></span>
          <span class="connection__label">{{ connectionText }}</span>
        </span>
      </span>

      <span class="spacer"></span>

      <!-- Problems: the count is a shortcut to the tab holding the findings. -->
      <span [matTooltip]="problemTooltip">
        <button
          class="problems"
          type="button"
          [class.problems--error]="problems().errors > 0"
          [class.problems--warning]="problems().errors === 0 && problems().warnings > 0"
          [class.problems--clean]="problems().errors === 0 && problems().warnings === 0"
          [disabled]="!hasDocument()"
          [attr.aria-label]="problemTooltip"
          (click)="cmd().openProblems()"
        >
          <mat-icon>{{ problems().errors > 0 ? "error" : "report_problem" }}</mat-icon>
          <span *ngIf="problems().errors > 0">{{ problems().errors }} error(s)</span>
          <span *ngIf="problems().warnings > 0">
            {{ problems().warnings }} warning(s)
          </span>
          <span *ngIf="problems().errors === 0 && problems().warnings === 0">No problems</span>
        </button>
      </span>

      <!-- Release: bound → Publish, unbound → Deploy (test). -->
      <span
        [matTooltip]="hasDocument() ? releaseTooltip : 'Open a diagram first'"
      >
        <button
          class="action"
          type="button"
          [disabled]="!hasDocument()"
          (click)="release()"
        >
          <mat-icon>{{ releaseIcon }}</mat-icon>
          {{ releaseLabel }}
        </button>
      </span>

      <!-- Start Instance: only meaningful once a definition exists server-side. -->
      <span
        [matTooltip]="
          definitionId() !== null
            ? 'Start one instance of the deployed definition'
            : 'Deploy the process model first — there is no definition to start'
        "
      >
        <button
          class="action"
          type="button"
          [disabled]="definitionId() === null"
          (click)="cmd().startInstance()"
        >
          <mat-icon>play_arrow</mat-icon>
          Start Instance
        </button>
      </span>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        flex: 0 0 auto;
        background: #1e2632;
        border-top: 1px solid rgba(0, 0, 0, 0.25);
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 28px;
        padding: 0 10px;
        color: rgba(255, 255, 255, 0.85);
        font-size: 12px;
        line-height: 1;
      }
      .group {
        display: inline-flex;
        align-items: center;
        gap: 14px;
        min-width: 0;
      }
      .spacer {
        flex: 1;
      }
      .engine {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
        font-weight: 600;
        letter-spacing: 0.02em;
      }
      .engine__icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
        color: #ffb74d;
      }
      .engine__version {
        font-weight: 400;
        font-size: 11px;
        opacity: 0.7;
      }
      .connection {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        opacity: 0.9;
        white-space: nowrap;
      }
      .connection__dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #66bb6a;
      }
      .connection--offline .connection__dot {
        background: #ef5350;
      }
      .connection--checking .connection__dot {
        background: #ffb74d;
      }
      .problems,
      .action {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 20px;
        padding: 0 8px;
        border: 0;
        border-radius: 3px;
        background: transparent;
        color: rgba(255, 255, 255, 0.85);
        font: inherit;
        cursor: pointer;
        white-space: nowrap;
      }
      .problems mat-icon,
      .action mat-icon {
        font-size: 15px;
        width: 15px;
        height: 15px;
      }
      .problems:not([disabled]):hover,
      .action:not([disabled]):hover {
        background: rgba(255, 255, 255, 0.14);
      }
      .problems[disabled],
      .action[disabled] {
        opacity: 0.4;
        cursor: not-allowed;
      }
      .problems--error {
        color: #ff8a80;
      }
      .problems--warning {
        color: #ffd54f;
      }
      .problems--clean {
        opacity: 0.75;
      }
      .action {
        background: rgba(255, 255, 255, 0.1);
      }
      .action[disabled] {
        background: rgba(255, 255, 255, 0.04);
      }
      /* The tooltip lives on a wrapper, because a disabled <button> swallows
         pointer events and would never show the reason it is disabled. */
      span[matTooltip] {
        display: inline-flex;
      }
    `,
  ],
})
export class StatusBarComponent implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  readonly shell = inject(AppShellService);

  readonly engineLabel = ENGINE_LABEL;
  readonly engineVersion = `v${MODELER_VERSION}`;

  /** Re-probed every {@link HEALTH_POLL_MS}; drives the dot and its label. */
  readonly connection = signal<"checking" | "online" | "offline">("checking");

  readonly problems = this.shell.problems;
  readonly definitionId = this.shell.definitionId;
  readonly hasDocument = () => this.shell.hasDocument() !== null;

  private readonly destroy$ = new Subject<void>();

  get connectionText(): string {
    switch (this.connection()) {
      case "online":
        return "Connected";
      case "offline":
        return "Offline";
      default:
        return "Connecting…";
    }
  }

  get connectionTooltip(): string {
    return this.connection() === "offline"
      ? `${BACKEND_HEALTH_URL} is unreachable — the backend may be stopped`
      : `Backend at ${BACKEND_HEALTH_URL}`;
  }

  get releaseLabel(): string {
    return this.shell.bound() ? "Publish" : "Deploy (test)";
  }

  get releaseIcon(): string {
    return this.shell.bound() ? "publish" : "rocket_launch";
  }

  get releaseTooltip(): string {
    return this.shell.bound()
      ? "Validate and make this package live"
      : "Deploy the open document straight to the engine";
  }

  get problemTooltip(): string {
    if (!this.hasDocument()) return "Open a diagram to run validation";
    const { errors, warnings } = this.problems();
    if (errors === 0 && warnings === 0) return "No problems";
    const parts: string[] = [];
    if (errors > 0) parts.push(`${errors} error${errors === 1 ? "" : "s"}`);
    if (warnings > 0) parts.push(`${warnings} warning${warnings === 1 ? "" : "s"}`);
    return `${parts.join(", ")} — show the Problems tab`;
  }

  cmd(): ModelerMenuCommands {
    return this.shell.commands() ?? EMPTY_COMMANDS;
  }

  /** One control, two sessions: Publish when bound, Deploy (test) when not. */
  release(): void {
    if (!this.hasDocument()) return;
    if (this.shell.bound()) this.cmd().publishWorkflow();
    else this.cmd().deployTest();
  }

  ngOnInit(): void {
    this.pollHealth().pipe(takeUntil(this.destroy$)).subscribe((state) => this.connection.set(state));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * `GET /actuator/health` on a fixed cadence. A non-2xx (the actuator replies
   * 503 when the app is unhealthy or unreachable) and a thrown transport error
   * both read as Offline, so a stopped backend is never mistaken for a
   * connected one. `switchMap` rather than `exhaustMap`: a probe that comes
   * round while the previous is still in flight should abandon it, not queue.
   */
  private pollHealth(): Observable<"online" | "offline"> {
    return timer(0, HEALTH_POLL_MS).pipe(
      switchMap(() =>
        this.http.get<{ status: string }>(BACKEND_HEALTH_URL, { observe: "response" }).pipe(
          map((res) => (res.body?.status === "UP" ? ("online" as const) : ("offline" as const))),
          catchError(() => of<"online" | "offline">("offline")),
        ),
      ),
    );
  }
}
