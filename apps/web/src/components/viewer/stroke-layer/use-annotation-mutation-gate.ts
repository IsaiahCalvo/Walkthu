"use client";

import { useMemo, useRef } from "react";

export type AnnotationMutationGate = {
  isBusy: () => boolean;
  tryAcquire: () => boolean;
  release: () => void;
};

export function useAnnotationMutationGate(): AnnotationMutationGate {
  const busyRef = useRef(false);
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
      },
    }),
    [],
  );
}
