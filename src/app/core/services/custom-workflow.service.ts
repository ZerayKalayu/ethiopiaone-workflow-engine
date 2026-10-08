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
  publishedAt: string | null;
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
