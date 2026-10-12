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

| # | Question | Recommendation | Status |
|---|----------|----------------|--------|
| D1 | Cheap vs proper tabs | **Proper**, phased (cheap is P1–P2 + a reduced P3 as the first shippable slice) | **OPEN** |
| D2 | Deploy rule when several same-kind tabs are open | **Active BPMN + most-recently-active DMN + most-recently-active Form**; surface the chosen set in the Deploy dialog | **OPEN** |
| D3 | Undo/selection on tab switch | **Preserve** (keep editors mounted). Cheap fallback: re-import XML, undo lost | **OPEN** |
| D4 | Do tabs survive reload / reopen on start | **No** for v1 (like Camunda's default; recents already cover reopen) | proposed |
| D5 | Dirty/close behavior | Per-tab dirty dot; closing a dirty tab prompts; app-level beforeunload unchanged; **Save All** writes every dirty tab | proposed |
| D6 | Tab scope | One tab per open artifact (no grouping BPMN+DMN+Form into one "process model" tab in v1) | proposed |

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

### Editor keep-alive (the hard part)
- Render `@for (doc of documents())` with **one canvas instance per tab**, toggled
  by CSS visibility/offset rather than `*ngIf`, so bpmn-js/dmn-js/form-js keep
  their undo stacks and selection (D3).
- On activate: call each canvas's `resize`/`fit` (bpmn-js and dmn-js measure their
  container; a hidden container sizes to 0 — must re-fit on show).
- form-js: the current single-document `formInput` split must become **per-tab**
  schema state; the mode-tracking `effect` is replaced by per-tab wiring.
- Memory: each mounted editor is heavy; cap or warn on many open tabs (host is
  memory-tight — AGENTS §11).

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
| **P0** | Decisions D1–D3; spike: confirm keep-alive feasibility + measure per-editor memory (bpmn/dmn/form mounted together) | D1–D3 answered; a 2-tab prototype switches without teardown and without console errors |
| **P1** | Session multi-document model (`OpenDocument[]`, `activeId`, accessors, append/close); migrate all ~99 internal refs + session callers | Existing single-doc flows behave **identically**; all three kinds still deploy |
| **P2** | Tab strip UI (open/activate/close, dirty dot, overflow, close-active picks neighbour) | Multiple docs open at once, switchable; close works; `clear` semantics preserved |
| **P3** | Editor keep-alive for bpmn-js/dmn-js/form-js; re-fit on activate; per-tab form schema state; per-tab undo preserved | Switching tabs preserves undo/selection; no re-import loop; memory acceptable |
| **P4** | Command/toolbar/menu routing to active doc; per-tab Save/Save As/Export; Save All; dirty prompts; unsaved guard over all tabs | Menu + toolbar always act on the visible tab; Save All writes every dirty tab |
| **P5** | Deploy rule (D2) + Deploy dialog shows which BPMN/DMN/Form will ship; guards when no BPMN active | `Deploy Process Model` uses a defined, visible set regardless of tab layout |
| **P6** | Verification via CDP/headless-Edge harness (§47/§48 pattern): open many tabs (incl. mixed kinds), switch, edit, close, save-all, deploy; re-check bundle/chunks and memory | Harness green; no regression to §44/§49 E2E; bundle not regressed |

**Cheap slice (if D1 = cheap):** P1 + P2 + a reduced P3 (store each tab's XML/
schema, tear down and re-import on switch — no per-tab undo) + P4. Ships faster,
but tab switches reset undo/selection and re-parse documents.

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
  D2 must be unambiguous and visible in the Deploy dialog.
- **form-js multi-mount** may fight change detection/preview; P0 spike should test
  two form tabs before committing to keep-alive.
- **Memory** — many live bpmn-js/dmn-js/form-js instances are expensive; consider a
  soft cap, or unload inactive tabs back to serialized state on low memory.
- **Hidden canvas sizing** — bpmn-js/dmn-js need a re-fit when shown; easy to miss.
- **No test suite** — every phase is manually/harness verified; bake time in.
- v1 excludes: tab persistence across reload (D4), grouping a process model's three
  artifacts into one tab (D6), and drag-to-reorder tabs (nice-to-have).
