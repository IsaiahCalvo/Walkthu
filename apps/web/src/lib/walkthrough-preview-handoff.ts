// Home already shows each walkthrough's page-1 picture from an immutable,
// browser-cached URL. Handing that URL to the viewer lets an opening
// walkthrough paint its first page from the browser cache instead of waiting
// on another server trip.
const KEY_PREFIX = "walkthrough:preview-handoff:v1:";
const memory = new Map<string, string>();

function isCachedPreviewUrl(url: string) {
  return /^\/api\/floor-assets\/[^/]+\/preview$/.test(url);
}

export function rememberWalkthroughPreviewUrl(
  walkthroughId: string,
  url: string | null | undefined,
) {
  if (!url || !isCachedPreviewUrl(url)) return;
  memory.set(walkthroughId, url);
  try {
    window.sessionStorage.setItem(KEY_PREFIX + walkthroughId, url);
  } catch {
    // Storage can be unavailable; the memory copy still covers this tab.
  }
}

export function readWalkthroughPreviewUrl(walkthroughId: string): string | null {
  const fromMemory = memory.get(walkthroughId);
  if (fromMemory) return fromMemory;
  try {
    const stored = window.sessionStorage.getItem(KEY_PREFIX + walkthroughId);
    return stored && isCachedPreviewUrl(stored) ? stored : null;
  } catch {
    return null;
  }
}
