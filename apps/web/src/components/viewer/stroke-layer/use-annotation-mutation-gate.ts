"use client";

import { useMemo, useRef } from "react";

export type AnnotationMutationGate = {
  isBusy: () => boolean;
  tryAcquire: () => boolean;
  release: () => void;
  whenIdle?: () => Promise<void>;
};

export function useAnnotationMutationGate(): AnnotationMutationGate {
  const busyRef = useRef(false);
  const waitersRef = useRef<Array<() => void>>([]);
  return useMemo(
    () => ({
      isBusy: () => busyRef.current,
      tryAcquire: () => {
        if (busyRef.current) return false;
        busyRef.current = true;
        return true;
      },
      release: () => {
        busyRef.current = false;
        waitersRef.current.splice(0).forEach(resolve => resolve());
      },
      whenIdle: () => busyRef.current ? new Promise<void>(resolve => waitersRef.current.push(resolve)) : Promise.resolve(),
    }),
    [],
  );
}
