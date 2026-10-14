# PLAN: Multi-Document Tabs — Malam Workflow Modeler

> Design proposed Oct 9, 2026. **No decisions confirmed yet** — D1/D2 below need a
> call before P1. Motivation: §50 of the master log established that the modeler
> shows **one document at a time** with no document tab strip (`_mode` is a single
> signal; each canvas is `*ngIf` on it), while Camunda Modeler is expected to open
> and switch between many files. This plan adds that.
> Canonical session log: `E:\projects\AGENTS.md`.
>
> **Estimates are man-effort units for one experienced dev** (the familiar
> sprint-day unit), *not* agent wall-clock. For agent wall-clock see the end.

## Plain-language summary (revised Oct 13, 2026)

**The ask:** every **New File → BPMN / DMN / Form** and every **Open File / Open
Recent / Open Example** puts its document in **its own tab** at the top; clicking
a tab switches to it.

**What is hard, and what is not.** The tab bar itself is easy. The hard part is
the three embedded editors. Today each canvas is created when its *type* becomes
active and destroyed when you leave that type, so switching **between types**
already works. It breaks when switching between two tabs of the **same type** —
the canvas is still alive but only ever imported the first document, so it will
not show the second. That is the one real engine-room fix. (Verified: the canvases
read `initialXml` once in `ngAfterViewInit`; `bpmn-canvas.component.ts:59`,
`dmn-canvas.component.ts:67`.)

**Approach chosen (A, "reload on switch"):** on every tab activation, tear the
active canvas down and rebuild it from the activated tab's document. Simple and
robust; the cost is that undo/redo and selection reset when you switch tabs.
Approach B ("keep every editor alive") would preserve undo/selection but costs
8–14 dev-days and one heavy live editor per open tab, on a host that is already
memory-tight (master log §11). The requirement is a tab per model and click-to-
switch, which A satisfies.

**Effort:** ~3–5 dev-days (≈ one focused session plus a verification pass).

## Why this is a real refactor, not a UI add-on

Ground truth from the current code (all in the modeler repo):

| Fact | Location |
|---|---|
| State is **per kind, singular**: `_bpmnDocument`, `_dmnDocument`, `_formDocument` + one `_mode`, one `_fileName`, one `_dirtyKinds`, one `handles.{bpmn,dmn,form}` | `workflow-session.service.ts:65-83` |
| ~**99 references** to those internals inside the session alone | `workflow-session.service.ts` |
| Every canvas is destroyed on mode change — *"Each canvas is destroyed when the mode changes and recreated on the way back"* | `bpmn-modeler-page.component.ts:130`, `:236/:246/:259` |
| Page has ~**72 `mode`** and ~**69 `session.`** references; editors serialize into a per-kind `serialized` Map | `bpmn-modeler-page.component.ts` |
| A mode-tracking `effect` hands the document to the editor and captures the outgoing one; it deliberately avoids re-import loops (only `mode` is tracked) | `bpmn-modeler-page.component.ts:1158-1177` |
| Menu/toolbar bind to the session's singleton `mode`/`fileName`/`dirty`/`deploying` | `app-shell.service.ts:87-98`, `modeler-toolbar.component.ts` |
| `deployProcessModel` bundles **the** BPMN + **the** DMN + **the** Form held in memory, and **only runs when `mode === 'bpmn'`** | `workflow-session.service.ts:631`, `bpmn-modeler-page.component.ts:1448` |
| Only `clear()` drops all three; each `new*`/`adopt*` writes just its own kind | `workflow-session.service.ts:305-318` |

Consequence: tabs require introducing a **document collection** and rewiring almost
every command, not just painting a tab bar.

## Decisions (need confirmation)

| # | Question | Decision | Status |
|---|----------|----------|--------|
| D1 | Cheap vs proper tabs | **Cheap ("reload on switch")** — the committed scaffold already models this | **RESOLVED** |
| D2 | Deploy rule when several same-kind tabs are open | **Active BPMN + most-recently-active DMN + most-recently-active Form**; the Deploy Process Model dialog names the set | **RESOLVED** |
| D3 | Undo/selection on tab switch | **Reset** (re-import the activated document; undo history and selection are not carried across) | **RESOLVED** |
| D4 | Do tabs survive reload / reopen on start | **No** for v1 (like Camunda's default; recents already cover reopen) | resolved |
| D5 | Dirty/close behavior | Per-tab dirty dot; closing a dirty tab prompts; app-level beforeunload unchanged; **Save All** writes every dirty tab | resolved |
| D6 | Tab scope | One tab per open artifact (no grouping BPMN+DMN+Form into one "process model" tab in v1) | resolved |

## The design

### Data model (session)
Replace the three singleton signals with a collection; keep derived accessors so
callers stay readable:

```
OpenDocument = {
  id: string;                 // stable tab id
  kind: 'bpmn'|'dmn'|'form';
  document: BpmnDefinition|DmnDefinition|FormDocument;
  fileName: string;
  handle: any|null;
  dirty: boolean;
}
documents = signal<OpenDocument[]>([...]);
activeId  = signal<string|null>(null);
```

- `bpmnDocument()/dmnDocument()/formDocument()` become **active-doc-of-that-kind**
  (or last-active per kind) so existing reads keep working.
- `mode()` = `activeDoc?.kind`.
- `new*`/`adopt*`/`open*` become **appendDocument** (they no longer replace).
- `clear()`/close-tab remove one document and activate a neighbour.
- Deploy reads the D2 set explicitly.

### Tab strip UI (page)
- A horizontal strip above the toolbar canvas area: one chip per document
  (kind icon + name + dirty dot + close ×), active highlighted; overflow scroll.
- Replaces the current implicit "one canvas" assumption. `#newFileMenu` stays the
  add path; **Open File…** appends instead of replacing.
- Keep the existing Details panel tabs (Properties/Run/Problems) untouched — they
  are unrelated.

### Editor reload on activate (the one real fix)
- Keep the single-canvas arrangement (`*ngIf="mode === '…'"`); on a tab
  activation, ensure the canvas imports the **activated** document even when the
  type did not change. The canvases read `initialXml` once, so either
  force-recreate the canvas keyed on the tab id, or call `importXML` on the live
  modeler instance.
- Form-js already reacts to a new schema (`form-canvas` `ngOnChanges` + the
  effect's `formDocumentId` guard), so Form→Form already works.
- Consequence (D3): undo/redo and selection reset on switch — accepted for v1.

### Command routing
- The `commands` object and toolbar act on `activeId`; `undo/redo/zoom/save/saveAs/
  export*` resolve the active document.
- `deploy*` uses the D2 set (BPMN always required; DMN/Form optional).
- Menu enablement (`formMode()/bpmnMode()/diagramMode()`) derives from
  `activeDoc.kind`.

### Persistence
- Per-tab `handle`/`fileName`/`dirty` move into `OpenDocument`.
- Recents, beforeunload, `saveAll` iterate the collection (D5).
- Unsaved-changes guard covers all dirty tabs, not just the active one.

## Phases

| Phase | Work | Done when |
|---|---|---|
| **P0** | Spike: confirm reload-on-switch for same-kind tabs (build a 2-tab BPMN prototype that swaps without errors) | Both BPMN tabs render their own document on switch |
| **P1** | Session multi-document model (`OpenDocument[]`, `activeId`, accessors, append/close) — **partly committed in `85eff31`**; wire `registerActiveTab()` into every open/new/adopt path | Every New / Open / Example adds a tab and activates it; single-doc flows behave identically |
| **P2** | Tab strip UI (open/activate/close, dirty dot, kind icon, overflow, close-active picks neighbour) | Multiple mixed-kind docs open at once, switchable; close works; last close returns to the start screen |
| **P3** | Reload-on-switch for bpmn-js/dmn-js (form already reactive); re-fit on show | Switching between same-kind tabs renders the activated document; no re-import loop |
| **P4** | Command/toolbar/menu routing to active doc; per-tab Save/Save As/Export; Save All; dirty prompts; unsaved guard over all tabs | Menu + toolbar act on the visible tab; Save All writes every dirty tab |
| **P5** | Deploy rule (D2) + Deploy dialog names the BPMN/DMN/Form that will ship; guard when no BPMN active | `Deploy Process Model` uses a defined, visible set regardless of tab layout |
| **P6** | Verification via CDP/headless-Edge harness (§47/§48 pattern): open many tabs (incl. mixed kinds), switch, edit, close, save-all, deploy; re-check bundle/chunks | Harness green; no regression to §44/§49 E2E; bundle not regressed |

**Chosen scope = the cheap slice:** P1 + P2 + reload-on-switch P3 + P4 (+ P5/D2).
It ships the requested behaviour (a tab per model, click to switch) at ~3–5
dev-days; the trade is that undo/selection reset on switch (D3). The "proper"
keep-alive path (P3 as written above in the original plan) is deferred.

### Status (Oct 13, 2026) — implemented

All of P1–P6 are built. Proven by a 28/28 headless-Edge CDP harness: tabs append
for New BPMN/DMN/Form and every Open path; the canvas re-imports on a **same-kind**
switch (verified by bpmn-js element ids, since the toolbar name is session
metadata that never reaches the XML); renames survive opening another tab;
mixed-kind round trip; per-tab dirty dots and close prompts; last close returns to
the start screen; no console exceptions. Dev and prod builds both pass.

Honest gaps: `Save All`/`Save Tab` are not exercised end-to-end (they open OS file
pickers), the ambiguous-deploy confirm text is not asserted, and the harness
auto-accepts close prompts so the **Cancel** path is unverified. Recorded in
master log §66.

## Effort

| Scope | Man-effort (1 dev) | Agent wall-clock (rough) |
|---|---|---|
| Cheap tabs | **3–5 dev-days** | ~1 focused session + verification passes |
| Proper tabs | **8–14 dev-days (≈1.5–3 wks)** | several sessions over a day or two of back-and-forth |

Phases roughly: P1 2–4d · P2 1–2d · P3 2–3d · P4 1–2d · P5 1d · P6 1–2d.

**Agent wall-clock is gated by:** no automated test suite (verification is the
CDP harness), `ng build` runs on the host (slow, memory-tight — §11), and the
**D1/D2 decisions plus your review** between phases.

## Risks / open items

- **Deploy ambiguity** is the top risk: with two BPMN tabs open, which one ships?
  D2 (active BPMN + MRU DMN + MRU Form) must be visible in the Deploy dialog.
- **Reload-on-switch re-parses** the document and resets undo/selection (D3);
  accepted for v1. If that proves disruptive, the deferred keep-alive path fixes
  it later without changing the tab model.
- **Serialised-content bookkeeping** — Save All already captures each kind's
  content when its editor is torn down; with same-kind tabs the capture must key
  per **tab**, not per kind, or an off-screen tab's latest edits are lost.
- **No test suite** — every phase is manually/harness verified; bake time in.
- v1 excludes: tab persistence across reload (D4), grouping a process model's three
  artifacts into one tab (D6), and drag-to-reorder tabs (nice-to-have).
