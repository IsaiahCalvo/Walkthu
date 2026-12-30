"use client";

import { useMemo, useRef } from "react";

export type AnnotationMutationGate = {
  isBusy: () => boolean;
  tryAcquire: () => boolean;
  release: () => void;
  /**
   * Takes the gate in the order asked: null when it is free now (and already
   * taken), else a promise that resolves once this caller holds it.
   */
  takeTurn: () => Promise<void> | null;
  /** True while a caller is in line. The gate is not free for an undo then. */
  hasWaiting: () => boolean;
  /** How many have asked for a turn so far: the same number means nobody got in line since. */
  asked: () => number;
  onRelease?: (listener: () => void) => () => void;
};

export function useAnnotationMutationGate(): AnnotationMutationGate {
  const busyRef = useRef(false);
  const releaseListenersRef = useRef(new Set<() => void>());
  const lineRef = useRef<Array<() => void>>([]);
  const askedRef = useRef(0);
  return useMemo(
    () => ({
      isBusy: () => busyRef.current,
      tryAcquire: () => {
        if (busyRef.current) return false;
        busyRef.current = true;
        return true;
      },
      release: () => {
        if (!busyRef.current) return;
        busyRef.current = false;
        for (const listener of Array.from(releaseListenersRef.current)) {
          listener();
        }
        // The next in line starts after the caller that let go has recorded
        // its own undo step, which it does in this same task.
        queueMicrotask(() => {
          if (busyRef.current) return;
          const next = lineRef.current.shift();
          if (!next) return;
          busyRef.current = true;
          next();
        });
      },
      takeTurn: () => {
        askedRef.current += 1;
        if (!busyRef.current && lineRef.current.length === 0) {
          busyRef.current = true;
          return null;
        }
        return new Promise<void>((resolve) => {
          lineRef.current.push(resolve);
        });
      },
      hasWaiting: () => lineRef.current.length > 0,
      asked: () => askedRef.current,
      onRelease: (listener: () => void) => {
        releaseListenersRef.current.add(listener);
        return () => {
          releaseListenersRef.current.delete(listener);
        };
      },
    }),
    [],
  );
}
