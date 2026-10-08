# EthiopiaOne Workflow Modeler

An Angular 17 BPMN modeling app in the spirit of Camunda Modeler (Desktop), built on
top of [bpmn-js](https://github.com/bpmn-io/bpmn-js). Same architectural style as the
`dynamic-form-builder` project this was modeled after: standalone components, Angular
Material, signal-based services, no NgModules.

## What's included

- **Process dashboard** (`/`) — a repository of process definitions (create, import
  `.bpmn`/`.xml`, duplicate, delete, deploy), similar to Camunda's Cockpit process list.
  Persisted to `localStorage` so it survives page refreshes.
- **BPMN Modeler** (`/modeler/:id`) — a full drag-and-drop diagram editor powered by
  `bpmn-js`'s `Modeler`, with:
  - The stock bpmn-js palette + context pad (place tasks, gateways, events, pools, etc.)
  - Toolbar: back, rename, undo/redo, zoom in/out/reset, import `.bpmn`, export
    `.bpmn`/`.svg`, "Save Draft" and "Deploy" (bumps the version and marks the
    definition as deployed).
  - **Custom properties panel** — a hand-rolled panel (no `bpmn-js-properties-panel`
    dependency) that edits id/name/documentation plus     EthiopiaOne-modeler-specific
    attributes contributed via a custom `ethio:` BPMN moddle extension
    (`src/app/modeler/ethio-moddle-extension.ts`): `assignee`, `candidateGroups`,
    `formKey`, `dueDate`, `priority` on tasks, and `versionTag`/`owner` on the process.
    This is the same extensibility mechanism Camunda uses for its own `camunda:`
    namespace, so the resulting XML round-trips cleanly through any BPMN 2.0 tool.
  - **Instance simulation panel** — a lightweight, in-browser "Run" tab that walks the
    sequence-flow graph (start → step → step → …) and highlights the currently active
    node(s) directly on the canvas, similar to Cockpit's token view. This is **not** a
    full BPMN execution engine: gateway conditions aren't evaluated against real data,
    there are no timers/message events, and nothing survives a page reload. It exists so
    you can sanity-check a diagram's flow right after modeling it.

## Project layout

```
src/app/
  models/workflow.model.ts            Domain types (WorkflowDefinition, simulation state)
  services/workflow-modeler.service.ts Signal-based process-definition repository (localStorage)
  services/bpmn-simulation.service.ts Token-walk simulation over the bpmn-js element registry
  dashboard/                          Process list screen
  modeler/
    bpmn-canvas.component.ts          Thin wrapper that owns the bpmn-js Modeler lifecycle
    ethio-moddle-extension.ts         Custom BPMN attribute schema (the "modeler" bit)
    default-bpmn-template.ts          Starter XML for brand-new diagrams
    bpmn-modeler-page.component.ts    Route container wiring canvas + toolbar + panels
    toolbar/                          Modeler toolbar (dumb component, emits actions)
    properties-panel/                 Element property editor
    simulation-panel/                 "Run" tab / token simulation UI
```

## Running it

```bash
npm install
npm start        # ng serve -o
npm run build    # production build to dist/
```

## Notes / next steps if you want to go further

- Swap the custom properties panel for `@bpmn-io/properties-panel` +
  `bpmn-js-properties-panel` if you want the full Camunda-Modeler-grade panel UI
  (grouped sections, extension-element editors, etc.) — the `ethio:` moddle extension
  already defined here is compatible with that library's provider API.
- The dashboard/repository currently lives in `localStorage`. Swap
  `WorkflowModelerService` for an `HttpClient`-backed implementation to talk to a real
  backend (e.g. a Camunda 8/Zeebe REST gateway, or your own engine) without touching any
  other component.
- The simulation panel is intentionally simple. A real "run" feature would need gateway
  condition evaluation against a process variable context, timer scheduling, and
  persistence of instance state — i.e., an actual backend process engine.
