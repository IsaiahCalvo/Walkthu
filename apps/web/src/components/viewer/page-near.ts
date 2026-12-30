"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

/** The page an overlay is drawn on (its `[data-page-key]` box). */
export const PageElement = createContext<Element | null>(null);

const nearness = new WeakMap<Element, boolean>();
const waiting = new WeakMap<Element, Set<() => void>>();

/** The page's layer of marks measures this; the other layers go by it. */
export function tellPageNear(page: Element, near: boolean) {
  if (nearness.get(page) === near) return;
  nearness.set(page, near);
  page.toggleAttribute("data-page-far", !near);
  waiting.get(page)?.forEach((tell) => tell());
}

/** Whether the page is on screen or close to it. Yes until somebody measures. */
export function usePageNear(): boolean {
  const page = useContext(PageElement);
  const subscribe = useCallback((tell: () => void) => {
    if (!page) return () => {};
    const listeners = waiting.get(page) ?? new Set();
    waiting.set(page, listeners);
    listeners.add(tell);
    return () => { listeners.delete(tell); };
  }, [page]);
  return useSyncExternalStore(subscribe, () => (page && nearness.get(page)) ?? true, () => true);
}
