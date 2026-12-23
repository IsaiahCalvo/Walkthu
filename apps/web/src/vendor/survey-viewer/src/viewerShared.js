// Walkthru shim for Survey's src/viewerShared.js (KAL-953). The engine's
// bookmark reader needs coercePageNumber, copied from Survey's
// src/utils/bookmarkPageIds.js; the pinned tools dock names
// getCategoryGlyphLabel for Survey mode's pins, which Walkthru never shows.
// Walkthru's own file, never synced.
export const coercePageNumber = (value, maxPages = Number.POSITIVE_INFINITY) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(numeric)) return null;
  const page = Math.trunc(numeric);
  if (page < 1) return null;
  if (Number.isFinite(maxPages) && maxPages > 0 && page > maxPages) return null;
  return page;
};
export const getCategoryGlyphLabel = (name) => String(name || '?').trim().charAt(0).toUpperCase();

const normalizeName = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

/**
 * Survey's own rule: two items of one kind never share a name, ignoring case.
 * @param {any[]} items
 * @param {string} candidateName
 * @param {{ getName?: (item: any) => string, getId?: (item: any) => string, ignoreId?: string, predicate?: (item: any) => boolean }} [options]
 */
export const hasNameConflict = (
  items,
  candidateName,
  {
    getName = (item) => item?.name,
    getId = (item) => item?.id,
    ignoreId,
    predicate
  } = {}
) => {
  if (!Array.isArray(items)) return false;
  const normalizedCandidate = normalizeName(candidateName);
  if (!normalizedCandidate) return false;

  const shouldIgnore = typeof ignoreId !== 'undefined';

  return items.some((item) => {
    if (!item) return false;
    if (predicate && !predicate(item)) return false;
    if (shouldIgnore && getId(item) === ignoreId) return false;
    const existingName = normalizeName(getName(item));
    return existingName && existingName === normalizedCandidate;
  });
};
