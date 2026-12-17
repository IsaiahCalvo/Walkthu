// Walkthru shim for Survey's src/viewerShared.js (KAL-953). The engine's
// bookmark reader needs only coercePageNumber, copied from Survey's
// src/utils/bookmarkPageIds.js. Walkthru's own file, never synced.
export const coercePageNumber = (value, maxPages = Number.POSITIVE_INFINITY) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(numeric)) return null;
  const page = Math.trunc(numeric);
  if (page < 1) return null;
  if (Number.isFinite(maxPages) && maxPages > 0 && page > maxPages) return null;
  return page;
};
