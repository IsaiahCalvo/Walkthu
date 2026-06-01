type RenderCacheEntry = {
  blob: Blob;
  lastUsed: number;
};

const RENDER_CACHE_MAX = 80;
const renderCache = new Map<string, RenderCacheEntry>();

export function getPrototypeRenderCacheEntry(cacheKey: string) {
  const cached = renderCache.get(cacheKey);
  if (cached) {
    cached.lastUsed = performance.now();
  }
  return cached ?? null;
}

export function setPrototypeRenderCacheEntry(cacheKey: string, blob: Blob) {
  renderCache.set(cacheKey, {
    blob,
    lastUsed: performance.now(),
  });
  prunePrototypeRenderCache();
}

export function getPrototypeRenderCacheSize() {
  return renderCache.size;
}

function prunePrototypeRenderCache() {
  if (renderCache.size <= RENDER_CACHE_MAX) return;
  const entries = Array.from(renderCache.entries()).sort(
    (a, b) => a[1].lastUsed - b[1].lastUsed,
  );
  for (const [key] of entries.slice(0, Math.max(0, renderCache.size - RENDER_CACHE_MAX))) {
    renderCache.delete(key);
  }
}

export function resetPrototypeRenderCacheForTest() {
  renderCache.clear();
}

export function getPrototypeRenderCacheSnapshotForTest() {
  return Array.from(renderCache.entries()).map(([key, entry]) => ({
    key,
    lastUsed: entry.lastUsed,
    blobSize: entry.blob.size,
  }));
}
