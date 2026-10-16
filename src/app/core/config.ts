/**
 * Backend connection settings for the EthiopiaOne integration service.
 *
 * The modeler keeps BPMN documents as local files; the only server calls are
 * Deploy, the read-only deployed-definitions list, and package save/publish,
 * all served by the custom workflow engine REST API (/api/v1/custom-workflows/**).
 */
export const BACKEND_BASE_URL = "http://localhost:8084";
export const API_BASE_URL = `${BACKEND_BASE_URL}/api/v1`;

/** Unauthenticated actuator probe used by the status bar's connection dot. */
export const BACKEND_HEALTH_URL = `${BACKEND_BASE_URL}/actuator/health`;

/**
 * Engine identity shown in the status bar. The backend exposes no engine
 * label/version endpoint (decided in §74), so this is stated client-side.
 */
export const ENGINE_LABEL = "Malam Engine";

/**
 * Modeler build version shown beside {@link ENGINE_LABEL}. Nothing on the wire
 * reports it either, so it must be kept in step with package.json's "version".
 */
export const MODELER_VERSION = "1.0.0";
