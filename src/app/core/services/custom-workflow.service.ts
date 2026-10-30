import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config";

export interface DeployDefinitionRequest {
  definitionKey: string;
  name: string;
  bpmnXml: string;
}

/**
 * Result of deploying a definition to the custom engine
 * (POST /api/v1/custom-workflows/definitions).
 */
export interface DeployedDefinition {
  id: number;
  definitionKey: string;
  name: string;
  version: number;
  active?: boolean;
  hasXml?: boolean;
  deployedAt?: string;
}

/**
 * Body for creating a form definition.
 *
 * `schema` is plain JSON Schema (`{type:'object', properties:{...}}`), not the
 * form-js editor document: the backend persists it verbatim in
 * `form_definition.fields` and reads field keys back out of `properties`. The
 * modeler converts.
 *
 * `variableMapping` maps a form field key to the process variable it feeds.
 * It is a map, not a list: the backend's `Map<String,String> variableMapping`
 * is what `FormSchemaService` resolves a field's variable name through, and an
 * empty map means "the field key is the variable name".
 */
export interface SaveFormRequest {
  serviceId: string;
  /** Optional type code the form is scoped to; omit for a service-wide form. */
  serviceType?: string;
  title: string;
  /**
   * Optional stable key (V45) a BPMN user task names in
   * `<ethio:formDefinition formKey="..."/>`; the backend upper-cases it on the
   * way in, and the modeler already sends it canonical.
   */
  formKey?: string;
  schema: Record<string, unknown>;
  variableMapping: Record<string, string>;
}

/**
 * A form definition as returned by /api/v1/forms. `status` is `DRAFT` until
 * `POST /api/v1/forms/{id}/publish` is called - and until then the package
 * publication gate in `WfPackageService` refuses to reference it.
 *
 * `schema` and `variableMapping` are only present on the detail read
 * (`GET /api/v1/forms/{id}`); the list endpoint is metadata-only.
 */
export interface DeployedForm {
  id: number;
  serviceId: string;
  serviceType?: string;
  /** The stored key (V45); null on rows created before V45. */
  formKey?: string;
  title?: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "RETIRED";
  fieldKeys: string[];
  schema?: Record<string, unknown>;
  variableMapping?: Record<string, string>;
  updatedAt?: string;
}

/** Body for deploying a DMN graph (POST /api/v1/custom-workflows/dmn/create). */
export interface DeployDmnRequest {
  dmnXml: string;
  /** Omit to take the key from the document's `<definitions id>`. */
  dmnKey?: string;
  name?: string;
}

/** A deployed DMN graph, as /custom-workflows/dmn returns it. */
export interface DeployedDmn {
  id: number;
  dmnKey: string;
  name?: string;
  namespace?: string;
  version: number;
  active: boolean;
  status?: string;
  /** The decision ids a `<businessRuleTask>` may call in this graph. */
  decisionIds: string[];
  deployedAt?: string;
}

/** Which decision ids are callable right now, across every active graph. */
export interface CallableDecisions {
  decisionIds: string[];
  count: number;
}

/**
 * Body for starting one instance (POST /api/v1/custom-workflows/instances).
 *
 * `definitionId` is the numeric `custom_wf_definition` row: a bound workflow
 * reads it off its package (`ProcessModelPackage.definitionId`), a standalone
 * document off the BPMN's `serverId`.
 */
export interface StartInstanceRequest {
  definitionId: number;
  /** Optional human/audit correlation id the engine stores on the instance. */
  businessKey?: string;
  /** Optional starting variables. An omitted object is sent as `{}` server-side. */
  variables?: Record<string, unknown>;
}

/** What the engine answers when a run starts (CustomWorkflowController.startInstance). */
export interface StartedInstance {
  instanceKey: string;
  definitionKey: string;
  status: string;
  businessKey: string;
  variables: Record<string, unknown>;
}

/**
 * The package row as POST /api/v1/packages returns it: the versioned
 * BPMN + DMN + Form bundle ("Process Model", V45). `status` walks
 * DRAFT → PUBLISHED; only PUBLISHED packages can be routed to.
 */
export interface ProcessModelPackage {
  id: number;
  packageKey: string;
  name: string | null;
  version: number;
  status: string;
  definitionId: number | null;
  /**
   * The catalog service this package is the one live workflow for (V47). Null
   * on legacy, unbound packages created before the service was recorded.
   */
  serviceCatalogId: string | null;
  publishedAt: string | null;
  /**
   * The optimistic-lock counter (V47). The editor sends it back on the next
   * save; a mismatch means someone else saved first and the write is refused
   * with a 409 rather than clobbering their work.
   */
  lockVersion: number;
}

/**
 * One catalog service that already owns a live (DRAFT or PUBLISHED) workflow
 * (GET /packages/active-services, V47). The New → Workflow dialog reads this to
 * exclude services that already have one.
 */
export interface ActiveService {
  serviceId: string;
  packageId: number;
  packageKey: string;
  status: string;
}

/**
 * One attached DMN graph as `GET /packages/{id}/artifacts` returns it — the XML
 * an editor reopens, not the runtime projection `GET /custom-workflows/dmn`
 * gives (which omits `dmnXml`).
 */
export interface PackageArtifactsDmn {
  id: number;
  dmnKey: string;
  name?: string;
  version: number;
  dmnXml: string;
  decisionIds: string[];
}

/**
 * One attached form as `GET /packages/{id}/artifacts` returns it. `schema` is
 * plain JSON Schema (same shape as `SaveFormRequest.schema`), so the caller
 * converts it to a form-js document with `fromJsonSchema` before opening an
 * editor on it — exactly what `loadServerForm` does for a standalone form.
 */
export interface PackageArtifactsForm {
  id: number;
  serviceId?: string | null;
  serviceType?: string | null;
  formKey?: string | null;
  title?: string | null;
  version: number;
  status: string;
  schema: Record<string, unknown>;
  variableMapping: Record<string, string>;
}

/**
 * A package plus everything needed to reopen it in the editor
 * (GET /api/v1/packages/{id}/artifacts): the BPMN XML, the attached DMN graphs
 * and the attached forms with their payloads.
 *
 * This is the authoring round-trip, deliberately not the `PackageDescriptor`
 * from `POST /{id}/validate` — a reopened package must hand back the exact
 * documents the modeler last saved, not a runtime summary of them.
 */
export interface PackageArtifacts {
  id: number;
  packageKey: string;
  name: string | null;
  version: number;
  status: string;
  definitionId: number | null;
  serviceCatalogId: string | null;
  lockVersion: number;
  bpmnXml: string;
  dmns: PackageArtifactsDmn[];
  forms: PackageArtifactsForm[];
}

/**
 * One finding in a package validation report. `subject` names what it is
 * about: a BPMN element id, a decision id, a formKey or a service id —
 * the modeler matches it against the element registry to offer
 * click-to-select.
 */
export interface PackageFinding {
  code: string;
  subject: string;
  message: string;
}

/** The answer to "may this package publish?" (POST /packages/{id}/validate). */
export interface PackageValidationReport {
  errors: PackageFinding[];
  warnings: PackageFinding[];
}

/**
 * A citizen-facing catalog service as GET /api/v1/catalog/services lists it
 * (P4c) — just what the bind prompt needs to name the choices.
 */
export interface CatalogServiceOption {
  id: string;
  code: string;
  name: string;
  bpmnProcessId?: string | null;
  orgId?: string | null;
}

/** A service type (sub-product) of a catalog service, as GET /api/v1/catalog/service-types returns it. */
export interface ServiceTypeOption {
  id?: string;
  serviceId?: string;
  typeCode: string;
  displayName: string;
  active?: boolean;
}

/** A service→package binding as POST /packages/{id}/service-binding returns it. */
export interface ServicePackageBinding {
  id: string;
  serviceId: string;
  serviceName: string | null;
  bpmnProcessId: string;
  packageId: number | null;
  active: boolean;
}

/**
 * Thin client for the backend's custom workflow engine REST API
 * (/api/v1/custom-workflows/**). Definitions live in PostgreSQL
 * (custom_wf_definition); deploying parses the BPMN and bumps the version
 * server-side. The modeler itself keeps documents as local files — this
 * service is only used for Deploy and the welcome screen's read-only list.
 */
@Injectable({ providedIn: "root" })
export class CustomWorkflowService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_BASE_URL}/custom-workflows`;
  /** Forms live under their own resource, not under custom-workflows. */
  private readonly formsBase = `${API_BASE_URL}/forms`;
  /** DMN graphs live under the custom-workflows resource. */
  private readonly dmnBase = `${API_BASE_URL}/custom-workflows/dmn`;
  /** The package (Process Model) resource: BPMN + DMN + Form as one bundle. */
  private readonly packagesBase = `${API_BASE_URL}/packages`;

  /** Deploys a new definition version to the engine (persisted to PostgreSQL). */
  deployDefinition(req: DeployDefinitionRequest): Observable<DeployedDefinition> {
    return this.http.post<DeployedDefinition>(`${this.base}/definitions`, req);
  }

  /** All deployed definitions (latest row per version). */
  listDefinitions(): Observable<DeployedDefinition[]> {
    return this.http.get<DeployedDefinition[]>(`${this.base}/definitions`);
  }

  /**
   * Starts one instance of a deployed definition
   * (POST /custom-workflows/instances). The engine rejects an unknown
   * `definitionId` outright, so this can only be offered once the document or
   * package has been deployed - which is exactly when the status bar enables it.
   */
  startInstance(req: StartInstanceRequest): Observable<StartedInstance> {
    return this.http.post<StartedInstance>(`${this.base}/instances`, req);
  }

  /**
   * Creates a form definition as a DRAFT (POST /api/v1/forms).
   *
   * Every save is a POST: the backend versions a form by appending a new DRAFT
   * row for the same `(serviceId, serviceType)` and never edits a live one, so
   * there is no update endpoint to call - and no way to mutate a version a
   * running instance may already be rendering.
   */
  createForm(req: SaveFormRequest): Observable<DeployedForm> {
    return this.http.post<DeployedForm>(`${this.formsBase}`, req);
  }

  /** Promotes a form to PUBLISHED (POST /api/v1/forms/{id}/publish). */
  publishForm(id: number): Observable<DeployedForm> {
    return this.http.post<DeployedForm>(`${this.formsBase}/${id}/publish`, {});
  }

  /** All form definitions (metadata only), newest first as the server returns them. */
  listForms(): Observable<DeployedForm[]> {
    return this.http.get<DeployedForm[]>(`${this.formsBase}`);
  }

  /** A single form definition, including its stored schema. */
  getForm(id: number): Observable<DeployedForm> {
    return this.http.get<DeployedForm>(`${this.formsBase}/${id}`);
  }

  /**
   * Deploys a DMN graph as a new version (POST /custom-workflows/dmn/create).
   *
   * The server parses the document on the way in, so a malformed or unsupported
   * decision table is rejected here as a 400 rather than surfacing later as an
   * incident on a live token. `dmnKey` defaults to the document's
   * `<definitions id>` when omitted.
   */
  deployDmn(req: DeployDmnRequest): Observable<DeployedDmn> {
    return this.http.post<DeployedDmn>(`${this.dmnBase}/create`, req);
  }

  /** Marks a deployed graph as the active one for its key (POST /dmn/{id}/publish). */
  publishDmn(id: number): Observable<DeployedDmn> {
    return this.http.post<DeployedDmn>(`${this.dmnBase}/${id}/publish`, {});
  }

  /** Deployed graphs, newest first, without their XML. */
  listDmns(): Observable<DeployedDmn[]> {
    return this.http.get<DeployedDmn[]>(`${this.dmnBase}`);
  }

  /**
   * Every decision id a `<businessRuleTask>` can call right now. The engine
   * resolves a decision by id across all active graphs, so this is exactly the
   * set that will evaluate rather than raise an incident.
   */
  listCallableDecisions(): Observable<CallableDecisions> {
    return this.http.get<CallableDecisions>(`${this.dmnBase}/decisions`);
  }

  /**
   * Creates a DRAFT package from a multipart body (POST /api/v1/packages):
   * one `bpmn` part, repeated `dmn` parts, optional repeated `form` parts
   * (each a JSON `PackageFormDraft` document), plus the `packageKey`/`name`
   * request params. Nothing is live yet — only publish does that.
   *
   * The FormData body is posted as-is: the browser sets the multipart
   * boundary itself, so no Content-Type header may be forced here.
   */
  createPackage(body: FormData): Observable<ProcessModelPackage> {
    return this.http.post<ProcessModelPackage>(this.packagesBase, body);
  }

  /**
   * Saves an existing DRAFT in place (PUT /api/v1/packages/{id}, V47): the same
   * multipart shape as {@link createPackage} plus an `expectedLockVersion`
   * param. A stale version is a 409, surfaced by the caller rather than
   * overwriting another author's save.
   */
  updatePackage(id: number, body: FormData): Observable<ProcessModelPackage> {
    return this.http.put<ProcessModelPackage>(`${this.packagesBase}/${id}`, body);
  }

  /** The package row itself (metadata only), for reloading a draft (GET /packages/{id}). */
  getPackage(id: number): Observable<ProcessModelPackage> {
    return this.http.get<ProcessModelPackage>(`${this.packagesBase}/${id}`);
  }

  /**
   * Every package on the server, newest version first within a key
   * (GET /api/v1/packages) — the list behind File → Open Package from Server….
   */
  listPackages(): Observable<ProcessModelPackage[]> {
    return this.http.get<ProcessModelPackage[]>(this.packagesBase);
  }

  /**
   * The BPMN XML, DMN graphs and forms a package was authored from
   * (GET /api/v1/packages/{id}/artifacts). The read behind reopening a package
   * for editing; a DRAFT and a PUBLISHED package are read identically.
   */
  getPackageArtifacts(id: number): Observable<PackageArtifacts> {
    return this.http.get<PackageArtifacts>(`${this.packagesBase}/${id}/artifacts`);
  }

  /**
   * Forks a new DRAFT version of an existing package
   * (POST /api/v1/packages/{id}/new-version): the same multipart shape as
   * {@link createPackage}, minus `packageKey`/`serviceCatalogId` — both are
   * inherited from the source, and the new row takes the next version for its
   * key. This is what "save" becomes once a package is no longer a DRAFT, since
   * {@link updatePackage} refuses a non-DRAFT and a live workflow must never be
   * edited in place under a running instance.
   */
  createPackageVersion(id: number, body: FormData): Observable<ProcessModelPackage> {
    return this.http.post<ProcessModelPackage>(`${this.packagesBase}/${id}/new-version`, body);
  }

  /** Every catalog service that already owns a live workflow (GET /packages/active-services). */
  listActiveServices(): Observable<ActiveService[]> {
    return this.http.get<ActiveService[]>(`${this.packagesBase}/active-services`);
  }

  /** Runs the checks (POST /packages/{id}/validate). Always 200 when the package exists. */
  validatePackage(id: number): Observable<PackageValidationReport> {
    return this.http.post<PackageValidationReport>(`${this.packagesBase}/${id}/validate`, {});
  }

  /** Publishes the package (POST /packages/{id}/publish). 422 with a report on errors. */
  publishPackage(id: number): Observable<ProcessModelPackage> {
    return this.http.post<ProcessModelPackage>(`${this.packagesBase}/${id}/publish`, {});
  }

  /**
   * Catalog services for the post-publish bind prompt (P4c). The list read is
   * the one anonymous catalog GET — the modeler has no login, and only names
   * and codes ride on this wire.
   */
  listCatalogServices(): Observable<CatalogServiceOption[]> {
    return this.http.get<CatalogServiceOption[]>(`${API_BASE_URL}/catalog/services`);
  }

  /** Service types (with display names) for one catalog service (GET /api/v1/catalog/service-types?serviceId=…). */
  listServiceTypes(serviceId: string): Observable<ServiceTypeOption[]> {
    return this.http.get<ServiceTypeOption[]>(
      `${API_BASE_URL}/catalog/service-types`,
      { params: { serviceId } },
    );
  }

  /**
   * Points a catalog service at this PUBLISHED package
   * (POST /packages/{id}/service-binding). Repoints an existing binding for
   * the same service rather than adding a second row, so re-binding after a
   * re-publish is idempotent in effect.
   */
  bindServiceToPackage(packageId: number, serviceId: string): Observable<ServicePackageBinding> {
    return this.http.post<ServicePackageBinding>(`${this.packagesBase}/${packageId}/service-binding`, {
      serviceId,
    });
  }
}
