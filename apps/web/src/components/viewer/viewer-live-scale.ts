import { useSyncExternalStore } from "react";

// The plan's React transform syncs 800 ms after a wheel or pinch settles, so
// the heavy viewer doesn't re-render every frame. The zoom percent chip reads
// this small store instead, so it follows the live scale at once (#849).
// Updates land at most once a frame.
export type LiveScale = {
  get: () => number;
  set: (scale: number) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createLiveScale(initial: number): LiveScale {
  let value = initial;
  let pending = initial;
  let frame: number | null = null;
  const listeners = new Set<() => void>();
  const flush = () => {
    frame = null;
    if (pending === value) return;
    value = pending;
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => value,
    set: (scale) => {
      pending = scale;
      if (frame !== null) return;
      frame = requestAnimationFrame(flush);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useLiveScale(store: LiveScale | undefined, fallback: number): number {
  return useSyncExternalStore(
    store?.subscribe ?? noopSubscribe,
    store ? store.get : () => fallback,
    () => fallback,
  );
}

const noopSubscribe = () => () => {};
