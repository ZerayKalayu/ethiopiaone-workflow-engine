/**
 * Backend connection settings for the EthiopiaOne integration service.
 *
 * The modeler keeps BPMN documents as local files; the only server calls are
 * Deploy and the read-only deployed-definitions list, both served by the
 * custom workflow engine REST API (/api/v1/custom-workflows/**).
 */
export const API_BASE_URL = "http://localhost:8084/api/v1";
