# Malam Workflow Modeler — AGENTS.md (pointer)

This is the **Malam Workflow Modeler** (`E:\projects\malam-workflow-engine\ethiopiaone-workflow-modeler`) — Angular 17 + bpmn-js BPMN modeling app in the spirit of Camunda Modeler (dashboard, drag-and-drop modeler, custom `ethio:` properties panel, in-browser token simulation, localStorage persistence).

## CRITICAL: read the master session log
**IMMEDIATELY, at the start of every session, read the canonical session notes with the Read tool:**
- `E:\projects\AGENTS.md`

That master file contains ALL session history, architecture, API contracts, open bugs, and design decisions across the three EthiopiaOne projects. Treat its contents as the source of truth. Edit it whenever session work changes; never maintain a divergent copy here.

## Project-specific commands (modeler)
- Dev server: `npm start` (ng serve, port 4300)
- Build: `npm run build` (production to `dist/`)
- Backend: `E:\projects\malam-workflow-engine\ethiopiaone-integration-service` (Spring Boot, port 8084)
- Frontend: `E:\projects\malam-workflow-engine\ethiopiaone-serviceflow-ui` (Angular 21)