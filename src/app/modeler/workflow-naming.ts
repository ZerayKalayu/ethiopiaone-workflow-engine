import { slugify } from "./example-dmn";

/**
 * The default artifact names for a workflow package, all derived from the
 * service-catalog *name* (never its id — the name is what a business analyst
 * recognises, and renames read better than opaque keys).
 *
 * <p>For "Birth Certificate" this yields `birth-certificate-process`,
 * `birth-certificate-dmn` and `birth-certificate-form`. The display name carried
 * by every artifact is the service name verbatim.</p>
 */
export interface WorkflowArtifactNames {
  /** The shared slug, e.g. `birth-certificate`. */
  base: string;
  /** The human-readable name shown on all three artifacts. */
  displayName: string;
  /** BPMN process id, e.g. `birth-certificate-process`. */
  processId: string;
  /** DMN decision id, e.g. `birth-certificate-dmn`. */
  decisionId: string;
  /**
   * Form key, canonicalised the way the backend stores keys (upper-cased, per
   * {@link normaliseFormKey}), e.g. `BIRTH-CERTIFICATE-FORM`.
   */
  formKey: string;
}

/**
 * Derives the three default artifact names for a service. The slug is the same
 * one used for XML ids and form keys (lowercase, dash-separated); a service whose
 * name has no usable characters falls back to `workflow` so an id is never empty.
 */
export function workflowArtifactNames(serviceName: string): WorkflowArtifactNames {
  const displayName = (serviceName ?? "").trim() || "Workflow";
  const base = slugify(displayName) || "workflow";
  return {
    base,
    displayName,
    processId: `${base}-process`,
    decisionId: `${base}-dmn`,
    formKey: `${base}-form`.toUpperCase(),
  };
}
