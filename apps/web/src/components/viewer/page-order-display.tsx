"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PageOrderReference } from "@/lib/page-order";

/**
 * How the canvas lays pages out when the salesperson has moved or deleted
 * pages. Null positions mean the natural layout: each floor's pages in file
 * order. Otherwise every page wrapper joins one column and takes its CSS
 * `order` from its spot in the list, and deleted pages are not drawn. Pins
 * and marks live inside the page wrappers, so they move with their pages.
 */
type PageOrderDisplay = {
  positions: ReadonlyMap<string, number> | null;
  hidden: ReadonlySet<string>;
  /** The saved order itself, for exports. */
  order: readonly PageOrderReference[];
};

const EMPTY_HIDDEN: ReadonlySet<string> = new Set();
const NATURAL: PageOrderDisplay = { positions: null, hidden: EMPTY_HIDDEN, order: [] };
const PageOrderDisplayContext = createContext<PageOrderDisplay>(NATURAL);

export function PageOrderDisplayProvider({
  visibleKeys,
  hiddenKeys,
  enabled,
  order,
  children,
}: {
  visibleKeys: readonly string[];
  hiddenKeys: ReadonlySet<string>;
  enabled: boolean;
  order: readonly PageOrderReference[];
  children: ReactNode;
}) {
  const value = useMemo<PageOrderDisplay>(
    () =>
      enabled
        ? {
            positions: new Map(visibleKeys.map((key, index) => [key, index])),
            hidden: hiddenKeys,
            order,
          }
        : { ...NATURAL, order },
    [enabled, hiddenKeys, order, visibleKeys],
  );
  return (
    <PageOrderDisplayContext.Provider value={value}>
      {children}
    </PageOrderDisplayContext.Provider>
  );
}

export function usePageOrderDisplay(): PageOrderDisplay {
  return useContext(PageOrderDisplayContext);
}

/** Inline style for one page wrapper under the current layout. */
export function pageOrderStyle(
  display: PageOrderDisplay,
  pageKey: string,
): { order?: number; display?: "none" } {
  if (!display.positions) return {};
  if (display.hidden.has(pageKey)) return { display: "none" };
  return { order: display.positions.get(pageKey) };
}
