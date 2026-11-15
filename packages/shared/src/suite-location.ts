// Suite location fields (KAL-587). The same limits live in the database
// migration 20261115180000_kal_586_587_suite_node_fields.sql.

export const PAGE_LOCATION_FIELD_MAX = 120;
export const NODE_LOCATION_MAX = 200;

export type SuiteTextResult =
  | { ok: true; value: string | null }
  | { ok: false; reason: string };

/**
 * Trims a Building, Wing, Floor or Location value. Blank means "not set"
 * (null). Anything that is not a string or null is rejected.
 */
export function normalizeSuiteText(
  value: unknown,
  label: string,
  max: number,
): SuiteTextResult {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, reason: `${label} must be text.` };
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > max) {
    return { ok: false, reason: `${label} is too long (max ${max}).` };
  }
  return { ok: true, value: trimmed };
}

/** "HP 20 · East · Level 2 · Kitchen", skipping parts that are not set. */
export function formatSuiteLocation(parts: {
  building?: string | null;
  wing?: string | null;
  floorLabel?: string | null;
  location?: string | null;
}): string {
  return [parts.building, parts.wing, parts.floorLabel, parts.location]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}
