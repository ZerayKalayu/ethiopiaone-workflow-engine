/**
 * The two shapes a citizen form takes, and why both exist.
 *
 * `FormJsSchema` is what the form-js editor imports and exports: a tree of
 * `components`, each identified by an `id`, arranged in `rows`. It is a
 * *presentation* document - it encodes layout.
 *
 * `FormJsonSchema` is what `form_definition.fields` stores: plain JSON Schema,
 * where each field is a key under `properties`. It is a *data* document - it
 * says what the form collects, not how it is arranged.
 *
 * The backend is the authority on which shape is persisted: `FormResponse.of`
 * reads field keys out of `fields.properties`, and the `WfPackageService`
 * validation fixtures bind DMN inputs against `properties` too. So a form
 * authored in the modeler is converted on the way out, and a form fetched for
 * rendering is converted on the way in. {@link ../modeler/form-schema-codec}
 * owns both directions so no component has to know the difference.
 */

/** A form-js editor document (`@bpmn-io/form-js`). */
export interface FormJsSchema {
  type?: string;
  keyed?: boolean;
  id?: string;
  executable?: boolean;
  components?: unknown[];
  executionPlatform?: string;
  executionPlatformVersion?: string;
  [key: string]: unknown;
}

/** Plain JSON Schema as persisted in `form_definition.fields`. */
export interface FormJsonSchema {
  type?: string;
  properties?: Record<string, unknown>;
  required?: string[];
  [key: string]: unknown;
}

/** A form being authored in the modeler. */
export interface FormDocument {
  id: string;
  name: string;
  /** The form-js document the editor holds. Source of truth while authoring. */
  schema: FormJsSchema;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** true once this form has been created as a DRAFT on the server. */
  deployed: boolean;
  /** The server-side lifecycle state of the last deployed version. */
  status?: "DRAFT" | "PUBLISHED" | "RETIRED";
  lastDeployedVersion?: number;
  /** `form_definition.id` once created. */
  serverId?: number;
  /**
   * The `public_service` row this form is anchored to. The backend rejects a
   * form with an unknown service id, and the id has no sensible default, so it
   * must be supplied before the first deploy.
   */
  serviceId?: string;
  serviceType?: string;
  /**
   * The stable key (V45) a BPMN user task names in
   * `<ethio:formDefinition formKey="..."/>` and the tasklist resolves through
   * `GET /api/v1/forms/by-key/{key}`. Defaults to a slug of the title and is
   * normalised to upper case on every write, mirroring the backend's
   * `FormDefinitionService.normaliseKey` — matching is case-sensitive, so a
   * key stored differently here than in the diagram would never resolve.
   * Server identity, not file content: it is not saved into the `.form` file.
   */
  formKey?: string;
}