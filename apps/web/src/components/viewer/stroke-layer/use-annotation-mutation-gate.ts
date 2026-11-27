"use client";

import { useMemo, useRef } from "react";

export type AnnotationMutationGate = {
  isBusy: () => boolean;
  tryAcquire: () => boolean;
  release: () => void;
  onRelease?: (listener: () => void) => () => void;
};

export function useAnnotationMutationGate(): AnnotationMutationGate {
  const busyRef = useRef(false);
  const releaseListenersRef = useRef(new Set<() => void>());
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
      },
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
