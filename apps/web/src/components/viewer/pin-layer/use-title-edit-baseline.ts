"use client";

import { useCallback, useRef } from "react";

/**
 * Typing a title updates the node's title on screen at every keystroke, so
 * by blur time the node's current title already equals what was typed. This
 * remembers the title from when editing started, which is what a blur must
 * compare against (and what undo puts back).
 */
export function useTitleEditBaseline(currentTitle: string) {
  const baselineRef = useRef<string | null>(null);
  const begin = useCallback(() => {
    if (baselineRef.current === null) baselineRef.current = currentTitle;
  }, [currentTitle]);
  const peek = useCallback(() => baselineRef.current, []);
  const take = useCallback(() => {
    const baseline = baselineRef.current ?? currentTitle;
    baselineRef.current = null;
    return baseline;
  }, [currentTitle]);
  return { begin, peek, take };
}
