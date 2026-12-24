"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PageOrderReference, PageRotationDegrees } from "@/lib/page-order";
import { spreadIndex, usePageScroll, usePageSpread, type PageScroll, type PageSpread } from "./page-spread";

/**
 * How the canvas lays pages out when the salesperson has moved or deleted
 * pages. Null positions mean the natural layout: each floor's pages in file
 * order. Otherwise every page wrapper joins one column and takes its CSS
 * `order` from its spot in the list, and deleted pages are not drawn. Pins
 * and marks live inside the page wrappers, so they move with their pages.
 * A Double or Cover page view (Nightly) uses the same one-list layout, laid
 * out two pages to a row.
 */
type PageOrderDisplay = {
  positions: ReadonlyMap<string, number> | null;
  hidden: ReadonlySet<string>;
  /** The saved order itself, for exports. */
  order: readonly PageOrderReference[];
  /** Turned pages by key (Rotate page); missing means upright. */
  rotations: Readonly<Record<string, PageRotationDegrees>>;
  /** Pages added to the floors' files (blank pages and copies), deleted ones included. */
  addedPages: readonly AddedPage[];
  /** Single, Double, Cover or (Nightly suite-match) Grid page view. */
  spread: PageSpread;
  /** Nightly suite-match: Down (top to bottom) or Across (one row). */
  scroll: PageScroll;
  activeIndex?: number;
};

export type AddedPage = {
  floorId: string;
  assetId: string;
  pageIndex: number;
  /** The file page a copy shows, or a blank page takes its size from. */
  sourcePageIndex: number;
  blank: boolean;
  /** A blank page's picked size in PDF points (else its source's size). */
  widthPt?: number;
  heightPt?: number;
  /** A blank page's printed lines (Survey's Template page). */
  paper?: string;
};

const EMPTY_HIDDEN: ReadonlySet<string> = new Set();
const NO_ROTATIONS: Readonly<Record<string, PageRotationDegrees>> = {};
const NO_ADDED_PAGES: readonly AddedPage[] = [];
const NATURAL: PageOrderDisplay = {
  positions: null,
  hidden: EMPTY_HIDDEN,
  order: [],
  rotations: NO_ROTATIONS,
  addedPages: NO_ADDED_PAGES,
  spread: "single",
  scroll: "down",
};
const PageOrderDisplayContext = createContext<PageOrderDisplay>(NATURAL);

export function PageOrderDisplayProvider({
  activePageKey,
  visibleKeys,
  hiddenKeys,
  enabled,
  order,
  rotations = NO_ROTATIONS,
  addedPages = NO_ADDED_PAGES,
  children,
}: {
  activePageKey?: string | null;
  visibleKeys: readonly string[];
  hiddenKeys: ReadonlySet<string>;
  enabled: boolean;
  order: readonly PageOrderReference[];
  rotations?: Readonly<Record<string, PageRotationDegrees>>;
  addedPages?: readonly AddedPage[];
  children: ReactNode;
}) {
  const spread = usePageSpread();
  const scroll = usePageScroll();
  const value = useMemo<PageOrderDisplay>(
    () =>
      enabled || spread !== "single" || scroll !== "down"
        ? {
            positions: new Map(visibleKeys.map((key, index) => [key, index])),
            hidden: hiddenKeys,
            order,
            rotations,
            addedPages,
            spread,
            scroll,
            activeIndex: activePageKey ? Math.max(0, visibleKeys.indexOf(activePageKey)) : 0,
          }
        : { ...NATURAL, order },
    [activePageKey, addedPages, enabled, hiddenKeys, order, rotations, scroll, spread, visibleKeys],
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
): { order?: number; display?: "none"; gridColumnStart?: number; gridRowStart?: number } {
  if (!display.positions) return {};
  if (display.hidden.has(pageKey)) return { display: "none" };
  const order = display.positions.get(pageKey);
  if (order === undefined) return {};
  if (display.scroll === "paged" && spreadIndex(display.spread, order) !== spreadIndex(display.spread, display.activeIndex ?? 0)) {
    return { display: "none" };
  }
  if (display.scroll === "across" && (display.spread === "double" || display.spread === "cover")) {
    const slot = order + (display.spread === "cover" ? 1 : 0);
    return { order, gridRowStart: (slot % 2) + 1, gridColumnStart: spreadIndex(display.spread, order) + 1 };
  }
  // Cover view: the first page sits alone on the right, like a book's cover.
  if (display.spread === "cover" && order === 0) return { order, gridColumnStart: 2 };
  return { order };
}

/** The page's view turn under the current layout. */
export function pageViewRotation(display: PageOrderDisplay, pageKey: string): 0 | PageRotationDegrees {
  return display.rotations[pageKey] ?? 0;
}
