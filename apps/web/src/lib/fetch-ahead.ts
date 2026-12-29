/**
 * Fetches parts of the app that load on first use while the browser is idle
 * (KAL-1048). Without it, a part first asked for with no internet could not
 * open: Notes in a walk opened a minute earlier said "Couldn’t load".
 *
 * One at a time, so it never holds up what the person is doing. A part that
 * fails here is simply asked for again when it is opened. Returns a stop
 * function.
 */
export function fetchAhead(parts: ReadonlyArray<() => Promise<unknown>>): () => void {
  let stopped = false;
  let idle: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const rest = [...parts];
  const next = () => {
    const part = rest.shift();
    if (stopped || !part) return;
    void part().catch(() => undefined).then(wait);
  };
  const wait = () => {
    if (stopped || rest.length === 0) return;
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(next, { timeout: 3000 });
    else timer = setTimeout(next, 1500);
  };
  wait();
  return () => {
    stopped = true;
    if (idle !== null) window.cancelIdleCallback(idle);
    if (timer !== null) clearTimeout(timer);
  };
}
