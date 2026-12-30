// The browser cache the kept walks live in. desktop/worker-data.js answers
// from the same one: its name and its keys are the same there.

export const KEPT_WALKS = "walkthru-desktop-walks";

export const answerKey = (path: string) => `/__kept/answer${path}`;
/** Under the walk's own answers, so it goes when the walk does. */
export const commentsKey = (walkthroughId: string) => answerKey(`/api/walkthroughs/${walkthroughId}/kept-comments`);
/** What other apps know the walk's things by (walk-names.ts). */
export const namesPath = (walkthroughId: string) => `/api/walkthroughs/${walkthroughId}/names`;
export const fileKey = (at: string) => `/__kept/file/${encodeURIComponent(at)}`;
export const walkKey = (walkthroughId: string) => `/__kept/walk/${walkthroughId}`;
/** Here while the server doesn't have the walk yet (new-walks.ts). */
export const newWalkKey = (walkthroughId: string) => `/__kept/new/${walkthroughId}`;
export const actionKey = (name: string, args: unknown[]) =>
  `/__kept/action/${name}?${encodeURIComponent(JSON.stringify(args))}`;

export function openKept(): Promise<Cache> {
  return window.caches.open(KEPT_WALKS);
}

export async function readKeptJson<T>(cache: Cache, key: string): Promise<T | null> {
  try {
    return ((await (await cache.match(key))?.json()) as T | undefined) ?? null;
  } catch {
    return null;
  }
}

export function keepJson(cache: Cache, key: string, value: unknown): Promise<void> {
  return cache.put(
    key,
    new Response(JSON.stringify(value), {
      headers: { "content-type": "application/json", "x-kept-at": String(Date.now()) },
    }),
  );
}

export const keptAt = (answer: Response | undefined) => Number(answer?.headers.get("x-kept-at") ?? 0);

export function tellWorker(type: "walkthru:forget" | "walkthru:server-back") {
  window.navigator.serviceWorker?.controller?.postMessage({ type });
}
