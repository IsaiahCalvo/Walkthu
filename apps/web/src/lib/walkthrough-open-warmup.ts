// Start the slow parts of opening a walkthrough as soon as the person shows
// intent (hovering or pressing a Home card), so the click finds them done:
// the viewer's code is fetched and evaluated, and the first details request
// is already in flight. The viewer takes the in-flight request instead of
// starting its own.

const DETAILS_PREFETCH_TTL_MS = 10_000;

type PrefetchEntry = { promise: Promise<Response>; startedAt: number };

const detailsPrefetches = new Map<string, PrefetchEntry>();
let viewerPreload: Promise<unknown> | null = null;

export function initialWalkthroughDetailsUrl(walkthroughId: string) {
  return `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/details?level=initial`;
}

export function preloadWalkthroughViewerCode() {
  viewerPreload ??= import("@/components/viewer/walkthrough-viewer").catch(
    () => {
      // A failed preload is retried by the real open, which shows its error.
      viewerPreload = null;
    },
  );
  return viewerPreload;
}

export function prefetchWalkthroughDetails(
  walkthroughId: string,
  now: () => number = Date.now,
  fetchImpl: typeof fetch = fetch,
) {
  const existing = detailsPrefetches.get(walkthroughId);
  if (existing && now() - existing.startedAt < DETAILS_PREFETCH_TTL_MS) return;
  const promise = fetchImpl(initialWalkthroughDetailsUrl(walkthroughId));
  promise.catch(() => {
    if (detailsPrefetches.get(walkthroughId)?.promise === promise) {
      detailsPrefetches.delete(walkthroughId);
    }
  });
  detailsPrefetches.set(walkthroughId, { promise, startedAt: now() });
}

/** Hands over a recent prefetch once; the viewer fetches itself otherwise. */
export function takePrefetchedWalkthroughDetails(
  walkthroughId: string,
  now: () => number = Date.now,
): Promise<Response> | null {
  const entry = detailsPrefetches.get(walkthroughId);
  detailsPrefetches.delete(walkthroughId);
  if (!entry || now() - entry.startedAt >= DETAILS_PREFETCH_TTL_MS) return null;
  return entry.promise;
}

export function warmWalkthroughOpen(walkthroughId: string) {
  void preloadWalkthroughViewerCode();
  prefetchWalkthroughDetails(walkthroughId);
}
