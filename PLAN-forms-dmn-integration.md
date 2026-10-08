# PLAN: forms-js and dmn-js Integration for EthiopiaOne BPMN Workflow Engine

## PART 1 — Current-state audit

### 1a. ethiopiaone-workflow-modeler (E:\projects\ethiopiaone-workflow-modeler)

| Library | Status | Version | Location |
|---------|--------|---------|----------|
| **bpmn-js** | Embedded as core modeler | `^17.0.0` | `package.json:22`; imported in `src/app/modeler/bpmn-canvas.component.ts:12` |
| **dmn-js** | Embedded as DMN canvas | `^17.11.1` | `package.json:23`; imported in `src/app/modeler/dmn-canvas.component.ts:12` |
| **forms-js** | **NOT present** — greenfield | — | 0 matches across entire repo (grep) |
| **Angular version** | — | `17.3.0` | `package.json:12-21` |

**Key findings:**
- Both `bpmn-js` and `dmn-js` are already embedded and wired into Angular components (`bpmn-canvas.component.ts`, `dmn-canvas.component.ts`, `bpmn-modeler-page.component.ts`).
- No `forms-js` dependency exists; form UX currently uses Angular `FormsModule` + Material `MatFormFieldModule` ( Angular‑level forms, not forms-js).
- Custom moddle extensions exist: `ethio-moddle-extension.ts` and `ethio-dmn-moddle-extension.ts` provide process‑specific extensions.

### 1b. ethiopiaone-integration-service (E:\projects\ethiopiaone-integration-service)

| Persistence target | Table (entity) | Key columns |
|--------------------|----------------|-------------|
| **BPMN process definitions** | `process_definition_metadata` (`ProcessDefinitionMetadataJpaEntity`) | `id`, `bpmn_process_id`, `version`, `process_definition_key`, `element_id`, `form_id` (VARCHAR 255, optional), `deployment_status`, `deployed_at` |
| **Full BPMN XML** | `custom_wf_definition` (`CustomWfDefinitionJpaEntity`) | `id`, `definition_key`, `bpmn_xml` (TEXT), `version`, `active`, `deployed_at` |
| **DMN decisions** | `custom_wf_dmn` (`CustomWfDmnJpaEntity`) | `id`, `dmn_key`, `dmn_xml` (TEXT), `version`, `decision_ids` (TEXT[]), `active`, `deployed_at` |
| **Form definitions** | `form_definition` (`FormDefinitionJpaEntity`) | `id`, `service_id` (UUID), `version`, `title`, `status` (DRAFT/PUBLISHED), `fields` (JSONB), `variable_mapping` (JSONB), `created_at`, `updated_at` |

**Key findings:**
- **BPMN + DMN persistence** is already established via JPA entities and Flyway‑managed PostgreSQL tables.
- **Form definitions** already have a dedicated table (`form_definition`) with `status` enum (`DRAFT`/`PUBLISHED`), JSON‑B `fields`, and `variable_mapping`. No new table is needed for forms.
- REST endpoints under `/api/v1/custom-workflows/...` and `/api/v1/forms/...` handle CRUD + publish lifecycle.

### 1c. ethiopiaone-serviceflow-ui (E:\projects\ethiopiaone-serviceflow\ethiopiaone-serviceflow-ui)

| Feature | How it works |
|---------|--------------|
| **Form rendering** | **Schema‑driven**: `ServiceCatalogService.getFormSchema()` fetches `ServiceFormSchema` from `GET /catalog/services/{id}/form-schema`. UI iterates `schema.fields` and dynamically creates `<mat-form-field>` for `TEXT`, `DATE`, `NUMBER`, `ENUM` types. JSON fallback shown when `schema.configured` is false. |
| **Static fields** | Hard‑coded applicant info (full name, father’s name, phone, email, etc.) always present regardless of service type. |
| **BPMN runtime viewer** | `BpmnViewerComponent` fetches `GET /citizen-applications/{ref}/workflow/diagram` → `WorkflowDiagramResponse` (bpmnXml + task list) and renders with `bpmn-js NavigatedViewer` + overlays. |
| **Angular version** | `^21.2.19` (entire stack Angular 21). |
| **bpmn-js version** | `^18.25.1` (different from modeler’s `^17.0.0`). |
| **dmn-js** | Not listed as a dependency in `package.json`. |

**Key finding:** The UI already has schema‑driven form rendering but uses Angular‑level `FormsModule`, not the `forms-js` library. No DMN authoring/evaluation UI exists in this repo.

### 1d. Frontend stack confirmation & version compatibility

| Repository | Frontend stack | bpmn-js | dmn-js | forms-js |
|------------|----------------|---------|--------|----------|
| **workflow-modeler** | Angular 17.3.0 | `^17.0.0` | `^17.11.1` | **Absent** (greenfield) |
| **integration-service** | Java / Spring Boot 3.3.4 | — (server‑side) | — | Already has `form_definition` table |
| **serviceflow-ui** | Angular 21.2.19 | `^18.25.1` | **Absent** | Angular `FormsModule` only (not forms-js) |

**Compatibility note:** The modeler uses `bpmn-js 17.x` while `serviceflow-ui` uses `bpmn-js 18.25.1`. Any `forms-js` or `dmn-js` library selection must be compatible with the respective bpmn-js major version each repo targets.

---

## PART 2 — Proposed architecture

### 2a. Form authorship, storage, and rendering

| Aspect | Proposal |
|--------|----------|
| **Authoring** | Process designer attaches a form in the modeler using **forms-js** JSON Schema authoring UI (to be added alongside the existing bpmn-js/dmn-js canvases). |
| **Storage shape** | Leverage existing `form_definition` table. The forms-js schema (JSON) is stored in the `fields` JSONB column. A new column `forms_js_schema` (JSONB) can be added if the full forms-js document needs separate from the simplified field list. Alternatively, the existing `fields` column can be populated with the full forms-js JSON output. |
| **Rendering** | In `serviceflow-ui`, replace the current `ServiceFormSchema`-driven rendering with **forms-js** `Form` component. The form definition (loaded from `form_definition` where `status = PUBLISHED`) is passed to `<Form schema={schema} />`. |
| **Verification criterion** | A forms-js schema authored in the modeler is saved, persists to `form_definition.fields`, and is rendered identically in serviceflow-ui without custom Angular template code per field. |

### 2b. DMN decision table authorship, storage, and evaluation

| Aspect | Proposal |
|--------|----------|
| **Authoring** | Process designer builds a decision table in the modeler’s **DMN canvas** (dmn-js). The resulting DMN XML is the source of truth. |
| **Storage shape** | Store the full DMN XML in the existing `custom_wf_dmn.dmn_xml` column. The `decision_ids` array column already captures the list of decision IDs; this can be populated from the dmn-js model on deploy. |
| **Runtime evaluation** | At process execution, the integration-service uses the existing **FEEL engine** (version `1.22.1` declared in `pom.xml`) to evaluate the decision. The `dmn_xml` is passed to the FEEL engine along with runtime variables. |
| **Verification criterion** | A DMN decision table authored in the modeler’s DMN canvas is deployed, stored in `custom_wf_dmn`, and evaluated correctly at runtime producing the expected output given test input variables. |

### 2c. BPMN extension elements for form and DMN references

| Reference type | Proposed BPMN extension | Location / usage |
|----------------|------------------------|------------------|
| **Form reference** | Custom attribute `formId` on the `<userTask>` element (or on the `<process>` root). Value = `formKey` matching the `form_definition.dmn_key` (or a new `forms_js_key`). | `<userTask id="task1" formId="form-passport-application" />` <br>or at process level: `<process id="proc1" formId="form-passport-application" />` |
| **DMN decision reference** | BPMN `decisionRef` attribute on `<serviceTask>` or `<businessRuleTask>`, pointing to the `dmn_key` of the deployed DMN decision. | `<serviceTask id="task2" decisionRef="dmn-passport-eligibility" />` |

**Convention rationale:** The `formId` attribute reuses the conceptual pattern already present in `process_definition_metadata.form_id` (VARCHAR 255). The `decisionRef` uses the standard BPMN `decisionRef` attribute, ensuring tooling support from bpmn-js and consistency with DMN decision linking. Both attributes are simple strings that map to the stored keys in the integration-service tables.

### 2d. Deployment unit: self‑contained process package

When a process designer clicks **Deploy**, the following are published together as a single unit:

1. **BPMN XML** (the complete process definition) — stored in `custom_wf_definition.bpmn_xml` (or `process_definition_metadata` for Zeebe‑deployed processes).
2. **Forms‑js schema** — the forms-js JSON Schema is serialized and stored alongside the BPMN; the deployment handler packages it as part of the process archive.
3. **DMN decision XML** — the dmn-js generated XML is packaged with the deployment.

**Mechanism:** The modeler’s deploy action emits a deployment unit (ZIP or JSON) containing `bpmn.xml`, `form.json`, and `decision.dmn`. The integration-service validates that referenced `formId` and `decisionRef` values have a `PUBLISHED` status before finalizing the deployment. If any reference is in `DRAFT` state, deployment is rejected or a warning is shown.

### 2e. Versioning: draft vs published guarantee

| Artifact | Versioning strategy |
|----------|---------------------|
| **BPMN process** | Major/minor version integer in `process_definition_metadata.version` and `custom_wf_definition.version`. A running instance is bound to the version at start; new deployments create a new version without affecting running instances. |
| **Form definition** | `form_definition.status` enum (`DRAFT`/`PUBLISHED`) + `form_definition.version` integer. A running instance references the `version` that was published at the time of process start. New submissions use the latest `PUBLISHED` version. |
| **DMN decision** | `custom_wf_dmn.version` integer + `custom_wf_dmn.active` boolean. Deployed decisions are immutable; a new version is created on re‑deploy. Running instances reference the decision version active at start time. |

**Guarantee:** A deployed process version, its published form version, and its published DMN decision version form a **triple** that is immutable for the lifetime of any running instance. Changing any of the three requires a new process version.

### 2f. API contract: endpoints needed across the three repos

#### Modeler → Integration-service (saving / publishing)

| Method | Endpoint | Request body | Response | Purpose |
|--------|----------|--------------|----------|---------|
| `POST` | `/api/v1/forms` | `{ title, schema: forms-js JSON, serviceId, serviceType }` | `{ id, version, status, title }` | Create/save a form definition (DRAFT by default). |
| `POST` | `/api/v1/forms/{id}/publish` | — | `{ id, version, status: PUBLISHED }` | Publish a form definition, locking its version. |
| `POST` | `/api/v1/dmn` | `{ name, namespace, dmnXml, decisionIds }` | `{ id, dmnKey, version, status }` | Create/save a DMN decision definition (DRAFT by default). |
| `POST` | `/api/v1/dmn/{id}/publish` | — | `{ id, dmnKey, version, status: PUBLISHED }` | Publish a DMN decision definition. |
| `POST` | `/api/v1/definitions` (or `/deployments`) | `{ bpmnXml, definitionKey, name, formId, decisionRef }` | `{ id, definitionKey, version, formId, decisionRef }` | Deploy a process together with its form and DMN references. |
| `GET` | `/api/v1/forms/{id}` | — | `{ id, schema, status, version }` | Fetch a published form definition for UI rendering. |
| `GET` | `/api/v1/dmn/{id}` | — | `{ id, dmnXml, decisionIds, status, version }` | Fetch a published DMN decision for runtime evaluation. |

#### Serviceflow‑UI → Integration-service (fetching forms & driving runtime)

| Method | Endpoint | Purpose |
|--------|----------|---------|
| `GET` | `/api/v1/forms/published?definitionKey={key}` | Fetch the latest `PUBLISHED` form schema for a given service definition key. |
| `GET` | `/api/v1/definitions/{id}` | Fetch a deployed process definition including its `formId` and `decisionRef`. |
| `POST` | `/citizen-applications` | Start a new process instance, passing form field values as variables. The backend stores the form values and associates them with the process instance. |
| `GET` | `/citizen-applications/{ref}/workflow/diagram` | Fetch runtime diagram (BPMN XML + task list) for a running instance — same as existing workflow. |
| `POST` | `/tasklist/{taskId}/complete` | Complete a user task, submitting form data as task variables. |

**Verification criterion:** All listed endpoints return the expected payloads without error when called with valid inputs from the respective repo contexts.

---

## PART 3 — Phased rollout plan

The plan is broken into small, independently verifiable steps. Order matters — each step must exist before the next can be built.

| Phase | Action | Must‑exist‑before | Verification criterion |
|-------|--------|-------------------|------------------------|
| **P1** | Add `forms-js` dependency to **workflow-modeler** `package.json` and ensure it is importable alongside `bpmn-js 17.x`. | Clean `package.json`; Angular 17 build succeeds. | `ng build` completes; `import { Form } from 'forms-js'` compiles without error. |
| **P2** | Add `dmn-js` (confirm version compatibility) or verify existing `dmn-js ^17.11.1` is sufficient for the modeler's DMN canvas. | Existing `dmn-js` integration in `dmn-canvas.component.ts`. | DMN canvas can import and render a basic decision table without errors. |
| **P3** | Add `formId` attribute support to the modeler's BPMN canvas: extend `ethio-moddle-extension.ts` to read/write `formId` on user tasks and process elements. | `bpmn-js` modeler running; `ethio-moddle-extension.ts` exists. | Modeler can save a BPMN XML that includes `<userTask formId="…"/>` or `<process formId="…"/>`. |
| **P4** | Add `decisionRef` attribute support to the modeler's DMN canvas: extend `ethio-dmn-moddle-extension.ts` to embed `decisionRef` on service tasks. | `dmn-js` canvas running; `ethio-dmn-moddle-extension.ts` exists. | Modeler can save a DMN XML that includes `decisionRef="…"` on appropriate elements. |
| **P5** | Persist forms‑js schema from modeler to integration‑service: extend `POST /api/v1/forms` to accept the full forms-js JSON schema, and store it in `form_definition.fields` (JSONB). | `form_definition` table exists; `POST /api/v1/forms` endpoint exists. | Creating a form via the modeler results in a row in `form_definition` with the schema JSON in `fields`. |
| **P6** | Persist DMN decision from modeler to integration‑service: extend `POST /api/v1/dmn` to accept DMN XML and decision IDs, store in `custom_wf_dmn`. | `custom_wf_dmn` table exists; `POST /api/v1/dmn` endpoint exists. | Creating a DMN decision via the modeler results in a row in `custom_wf_dmn` with `dmn_xml` populated. |
| **P7** | Add `POST /api/v1/definitions` (deploy) that validates `formId` → `form_definition.status = PUBLISHED` and `decisionRef` → `custom_wf_dmn.status = PUBLISHED`, then packages the deployment unit. | Endpoints from P5 and P6 exist; form and DMN publishing logic exists. | Deploying a process with both a published form and published DMN decision succeeds; deploying with a DRAFT form or DMN is rejected with a clear error. |
| **P8** | Update **serviceflow-ui** to consume forms-js: replace the current `ServiceFormSchema`-driven dynamic form with a forms-js `<Form>` component that reads the schema from `GET /api/v1/forms/{id}`. | Forms are persisted and published (P5); integration-service serves them. | The citizen-facing form renders identically to the designed schema, using forms-js controls instead of hand‑coded `mat-form-field`s. |
| **P9** | Update **serviceflow-ui** to evaluate DMN decisions at runtime: add a service method that calls `GET /api/v1/dmn/{id}` and uses the FEEL engine (or existing `feel-engine` dependency) to evaluate the decision with process variables. | DMN decisions are persisted and published (P6); integration-service serves them. | Given a running instance with form variables, the task outcome computed by the FEEL engine matches the expected decision table output. |
| **P10** | End‑to‑end verification: a process designer authors a BPMN process with a user task (with `formId`) and a service task (with `decisionRef`), deploys it, and a citizen can start the process, fill the form, and the decision table evaluates correctly. | All previous phases completed. | Full flow works: deploy → start instance → fill form → task completes with correct decision output. No developer code was written for this specific process. |

**Cross‑repo dependency order:**
1. P1–P4 must be completed in the **workflow-modeler** before the integration‑service endpoints (P5–P7) can be meaningfully tested.
2. P5–P7 require the integration-service API changes; these can be worked on in parallel with P8–P9 in the **serviceflow-ui**, but the UI cannot fully verify until the backend endpoints return correct data.
3. P10 is the final gate that ties all three repos together.

---

## PART 4 — Risks and open questions

| Risk / Open Question | Description | Impact | Decision needed from |
|----------------------|-------------|--------|----------------------|
| **bpmn-js version mismatch** | The modeler uses `bpmn-js ^17.0.0` while `serviceflow-ui` uses `bpmn-js ^18.25.1`. `forms-js` and `dmn-js` must be compatible with their respective bpmn-js major versions. | May require separate `forms-js`/`dmn-js` versions per repo, or a unified upgrade. | Platform team to decide whether to align bpmn-js versions across repos or ship library variants. |
| **forms-js Angular compatibility** | `forms-js` distributions may have specific Angular peer‑dependency requirements (e.g., Angular 17 vs 21). | Could cause compilation errors or runtime failures in one repo but not the other. | Test `forms-js` with Angular 17 (modeler) and Angular 21 (serviceflow-ui) to confirm compatibility. |
| **dmn-js + FEEL engine version alignment** | Integration-service declares `feel-engine.version=1.22.1`. dmn-js may ship its own FEEL implementation; version mismatch could cause evaluation errors. | DMN decisions may fail at runtime. | Confirm that dmn-js `^17.11.1` (modeler) or any version added to serviceflow-ui is compatible with FEEL 1.22.1. |
| **Storage schema extension for forms-js** | Decision: store the full forms-js JSON Schema in the existing `form_definition.fields` JSONB column, or add a new column. | Affects migration script and future schema evolution. | Product/architect to decide on storage shape; if new column, create migration plan (out of scope for this plan). |
| **Deployment unit packaging format** | Need to agree on whether the deployment unit is a ZIP, a JSON map, or something else shipped from modeler to integration-service. | Affects API design (P7) and UI integration. | Technical lead to specify deployment unit format. |
| **Versioning interaction across three artifacts** | How `form` version, `dmn` version, and `BPMN` version inter‑lock when a process is redeployed. | unclear version bump strategy could lead to inconsistent instances. | Define policy: e.g., "process version increment => forms and DMNs must also be published at same version" or "independent versioning with explicit linking". |
| **Existing `form_id` column usage** | `process_definition_metadata` already has a `form_id` column. Need to determine if this should be reused or if the new `formId` on user tasks is the primary convention. | Risk of duplicate/conflicting form references. | Decide whether `form_id` at process-metadata level and `formId` at task level serve different purposes, or consolidate. |

**No risks are resolved in this plan** — all items are flagged for human review and decision.

---
*End of PLAN*