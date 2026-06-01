"use client";

import { useCallback, useState } from "react";

export function usePinElementRegistry() {
  const [pinElements, setPinElements] = useState<ReadonlyMap<string, HTMLElement>>(
    () => new Map(),
  );

  const onPinMount = useCallback((pinId: string, el: HTMLElement | null) => {
    setPinElements((current) => {
      const currentEl = current.get(pinId) ?? null;
      if (el && currentEl === el) return current;
      if (!el && !current.has(pinId)) return current;
      const next = new Map(current);
      if (el) next.set(pinId, el);
      else next.delete(pinId);
      return next;
    });
  }, []);

  return { pinElements, onPinMount };
}
