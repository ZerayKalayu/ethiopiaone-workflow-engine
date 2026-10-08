# PLAN: Process Model (BPMN + DMN + Form) — Atlas Workflow Modeler

> Design agreed Oct 6, 2026. Supersedes nothing; **extends** `PLAN-forms-dmn-integration.md`
> (whose P1–P6 landed as §37–§44 of the master log). This plan covers the *unified*
> deployment unit: one process model, one publish, one service binding.
> Canonical session log: `E:\projects\AGENTS.md` (§45).

## Decisions (all confirmed with the user, Oct 6 2026)

| # | Question | Decision |
|---|----------|----------|
| D1 | Deploy unit | **Extend `/api/v1/packages`** — one multipart POST carries `bpmn` + `dmn[]` + `form[]`; validate → publish is the single button |
| D2 | Service connection | **Bind package to service** — map the V40 `service_workflow_binding.package_id` / `service_type` columns (already applied, all 21 rows NULL) |
| D3 | Citizen intake form | **`/apply` renders the package's PUBLISHED `form_definition`** with the form-js viewer (catalog `form-schema` stays as fallback) |
| D4 | Form reference in BPMN | **Stable `formKey` + resolver** — not the numeric row id (free-typed `formId` today; not portable across environments) |
| D5 | Bind timing | **Prompt in the deploy dialog** after a successful publish ("Bind to service?" + catalog dropdown); skippable, bindable later |
| D6 | `/apply` renderer | **form-js viewer** (the same renderer as tasklist + modeler preview), not the Material FieldType renderer |

## Verified ground truth (why these are the gaps)

- `POST /api/v1/packages` exists: multipart `bpmn` + `dmn[]` → `WfPackageService.createDraft`
  (deploys BPMN via `engine.deploy`, DMNs via `dmnService.deploy`, links in `wf_package_dmn`)
  → `/validate` (`PackageValidator`, 7 checks) → `/publish` (`requirePublishableReferences`:
  DMNs active + bound services have a PUBLISHED form). **No form part.**
- `ServiceWorkflowBinding.packageId` IS mapped and `FormSchemaService.resolveFromDb`
  (FormSchemaService.java:82) already routes binding → published package →
  `findPublishedForService` → form_definition, with YAML `type-form-schemas` as fallback —
  but **every binding row has `package_id = NULL`** and `ServiceWorkflowBindingRequest`
  has no `packageId`, so the path can never fire.
- `FormSchemaService.toFormSchema` flattens the stored JSON Schema into TEXT-only
  `FormFieldDefinition`s (enum/number/date/required lost) — unusable by the `/apply`
  renderer as-is; D6 routes the raw schema to form-js instead.
- `form_definition` (V40) has **no key column**; identity is `(service_id, service_type)` +
  `uq_form_definition_published (service_id, service_type) WHERE status='PUBLISHED'`.
- `BpmnXmlParser.formId()` reads only the `formId` attribute of `<ethio:formDefinition>`;
  the modeler moddle already declares `formKey` but **nothing reads it**.
- The modeler session already holds BPMN + DMN + Form documents simultaneously (per-kind
  documents, §41) — the UI has the artifacts, just no unit that binds them.

## The design

### Artifact set (one package = one version)
| Artifact | Identity | Store |
|---|---|---|
| BPMN (`ethio:` extensions) | `definitionKey` | `custom_wf_definition` |
| N × DMN | `decisionId`s | `custom_wf_dmn` + `wf_package_dmn` |
| M × Form | **`formKey`** (new, stable) | `form_definition` (+ V45 `form_key`) + `wf_package_form` |

`formKey` convention: authored in the modeler's form strip (defaults to a slug of the
title, or `{serviceId}-{serviceType}`); unique among PUBLISHED rows (partial unique index,
mirroring `uq_form_definition_published`).

### Reference graph (validated at publish)
- `businessRuleTask` → `<ethio:calledDecision decisionId>` ∈ package DMNs — check exists
  (`DECISION_NOT_ATTACHED`)
- `userTask` → `<ethio:formDefinition formKey>` ∈ package forms → resolves to a PUBLISHED
  row — **new check** (`FORM_KEY_UNRESOLVED` / `FORM_NOT_PUBLISHED`)
- DMN input binding `formFieldKey` ∈ target form — check exists
  (`FORM_FIELD_NOT_IN_TARGET_FORM`)
- Gateway condition variables produced somewhere, roles, topics — checks exist

### One-button deploy flow (modeler)
1. `POST /api/v1/packages` multipart (`bpmn`, `dmn[]`, `form[]` JSON docs) → **DRAFT**:
   deploys definition + DMNs, writes each form as a DRAFT `form_definition` row, links all
   in `wf_package_form` / `wf_package_dmn`.
2. `POST /{id}/validate` → report rendered in the modeler's **Problems tab**; errors block.
3. `POST /{id}/publish` → one transaction: package forms **DRAFT → PUBLISHED** (incumbents
   of the same key retired per unique index), DMNs must be active, package → PUBLISHED.
   422 + full report if anything is wrong.
4. Deploy dialog: **"Bind to service?"** → catalog dropdown →
   `POST /{id}/service-binding {serviceId}` → sets `service_workflow_binding.package_id`
   (+ `bpmn_process_id` = package definition key). Skippable (D5).

### Runtime consumption (all three paths already half-built)
- **Citizen `/apply`:** `resolveFor` precedence is already DB-first (binding.package_id →
  PUBLISHED package → `findPublishedForService`); only rendering changes — raw JSON Schema
  into the existing `<ethio-form>` form-js viewer (D6); catalog schema renderer is the
  fallback when no package form resolves.
- **Tasklist user tasks:** `takeToken` snapshots the task's `formKey` alongside the existing
  `form_id` (V44); tasklist resolves `formKey` → latest PUBLISHED row → `<ethio-form>`.
  `formId` attribute stays supported for backward compatibility with deployed definitions.
- **DMN inputs:** arrive through the form's `variableMapping` expansion in
  `FormSchemaService.expandToProcessVariables` — unchanged (works, §33/§34).

## Phases

| Phase | Repo | Work | Done when |
|---|---|---|---|
| **P1** | backend | V45 `form_key` column (+ partial unique published index); `FormDefinition` record/entity/mapper/DTO gain `formKey`; `POST /api/v1/forms` accepts it; `GET /api/v1/forms/by-key/{key}`; `BpmnXmlParser` reads `formKey`; `wf_package_form` table + persistence; package `form[]` part; publish promotes package forms; PackageValidator form-ref check | **DONE Oct 6 2026** — 177 tests green (12 new); multipart round-trip creates DRAFT forms and publish promotes them. Detail in master log §45 |
| **P2** | modeler | Process Model pane (artifacts + status chips); cross-reference validation into Problems tab; single **Deploy Process Model** button (create → validate → publish) | **DONE Oct 6 2026** — one click ships BPMN+DMN+Form; Problems blocks on unresolved formKey/decisionId. Detail in master log §45 |
| **P3** | backend | `POST /api/v1/packages/{id}/service-binding` (+ `WorkflowBindingService` accept packageId) | **DONE Oct 6 2026** — binding row gets `package_id`; `resolveFromDb` fires; 183 tests green (6 new). Detail in master log §45 |
| **P4** | ServiceFlow UI + backend | `/apply` renders package form via form-js viewer (raw `formSchema` on the catalog response + JSON-Schema branch in `<ethio-form>`); tasklist resolves by `formKey` with formId fallback; modeler post-publish "Bind to service?" dialog (+ anonymous `GET /catalog/services`) | **DONE Oct 6 2026** — citizen sees the designed form; task form still renders; backend 190 tests green (7 new), serviceflow-ui 38 vitest green, both Angular builds green. Detail in master log §45 |
| **P5** | all | E2E passport demo: author in modeler → deploy+bind → citizen `/apply` → tasklist → DMN fee → Operate | §44 demo re-run as a single-button flow |

## Open items (deliberately deferred)
- Design's `FORM_NOT_PUBLISHED` validator check was dropped during P1: package forms are
  auto-promoted inside the publish transaction, and the bound-service "has a PUBLISHED form"
  gate already lives in `requirePublishableReferences`. Only `FORM_KEY_UNRESOLVED` (error 6)
  was needed.
- `createDraft` creates the package's forms **before** `engine.deploy` so an unknown
  `serviceId` rejects the upload before anything is written (A1 as pre-write check).
- `wf_package_dmn` has no port (§35) — needed if package-scoped decision resolution (A3) lands.
- `service_workflow_binding.service_type` stays NULL for service-wide bindings; per-type
  bindings are the follow-up once a process model targets one service type.
- Camunda/Zeebe processes are out of scope: the modeler is `ethio:`-only (§26 decision).
- Existing free-typed `formId` numeric references in deployed definitions keep working
  (`BpmnXmlParser.formId()` untouched); only new authoring moves to `formKey`.
