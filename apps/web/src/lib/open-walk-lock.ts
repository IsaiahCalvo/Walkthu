import { useEffect } from "react";

// Which walks are open in this browser, across its tabs. An open walk shows
// its waiting work under stand-in ids and sends it itself, so Home of another
// tab (send-from-home.ts) must leave that walk alone.

const PREFIX = "walkthru-open:";

const locksHere = () => (typeof navigator === "undefined" ? undefined : navigator.locks);

/** Says this tab has the walk open, until the returned function runs. */
export function holdOpenWalk(walkthroughId: string): () => void {
  const locks = locksHere();
  if (typeof locks?.request !== "function") return () => {};
  let release: () => void = () => {};
  const held = new Promise<void>((done) => { release = done; });
  // Shared: two tabs may have one walk open.
  void Promise.resolve(locks.request(PREFIX + walkthroughId, { mode: "shared" }, () => held)).catch(() => {});
  return release;
}

export function useHoldOpenWalk(walkthroughId: string) {
  useEffect(() => holdOpenWalk(walkthroughId), [walkthroughId]);
}

/** The walks open in any tab of this browser. Empty when it can't tell. */
export async function openWalks(): Promise<Set<string>> {
  try {
    const { held = [] } = (await locksHere()?.query?.()) ?? {};
    return new Set(held.flatMap(({ name }) => (name?.startsWith(PREFIX) ? [name.slice(PREFIX.length)] : [])));
  } catch {
    return new Set();
  }
}
