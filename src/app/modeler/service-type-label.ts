/**
 * Derives a human-readable label from a service-type code when no display name
 * is available from the backend (fallback only).
 *
 *   PAGE_RUNOUT -> "Page Runout"
 *   NEW         -> "New"
 */
export function serviceTypeLabel(code: string | null | undefined): string {
  if (!code) return "";
  return code
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}
