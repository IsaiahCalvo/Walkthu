// Waits between tries when the session check hits a sign-in service stall
// (about 30 s in all, longer than the stalls seen so far).
export const BOOTSTRAP_RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000];

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Asks the server who is signed in. A 503 means the sign-in service stalled,
 * not that the person signed out, so it asks again before the app draws the
 * signed-out page (KAL-957). Resolves null when no account answer came.
 */
export async function loadBootstrap<T>({
  fetchImpl = fetch,
  sleep = wait,
  isCancelled = () => false,
}: {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  isCancelled?: () => boolean;
} = {}): Promise<T | null> {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetchImpl("/api/_page-data/bootstrap", { credentials: "same-origin" });
    if (res.status === 503 && attempt < BOOTSTRAP_RETRY_MS.length) {
      await sleep(BOOTSTRAP_RETRY_MS[attempt]);
      if (isCancelled()) return null;
      continue;
    }
    return res.ok ? ((await res.json()) as T) : null;
  }
}
