"use client";

import { useEffect } from "react";
import type { SheetEntry } from "./floor-rail-model";
import { loadRailPdfPage, type PdfDocumentLike } from "./floor-rail-pdf";

/**
 * The open walk's pages and the one on screen, for Export PDF's dialog. The
 * viewer owns both; the dialog reads them once, as it opens.
 */
export type ExportPages = { entries: readonly SheetEntry[]; activePageKey: string | null };

const pagesByWalkthrough = new Map<string, ExportPages>();

export function usePublishExportPages(walkthroughId: string, entries: readonly SheetEntry[], activePageKey: string | null) {
  useEffect(() => {
    const pages = { entries, activePageKey };
    pagesByWalkthrough.set(walkthroughId, pages);
    return () => {
      if (pagesByWalkthrough.get(walkthroughId) === pages) pagesByWalkthrough.delete(walkthroughId);
    };
  }, [activePageKey, entries, walkthroughId]);
}

/** One plan's pages, in the order the export writes them. */
export function readExportPages(walkthroughId: string, floorId: string | null): ExportPages {
  const pages = pagesByWalkthrough.get(walkthroughId);
  return {
    entries: pages?.entries.filter((entry) => entry.floorId === floorId) ?? [],
    activePageKey: pages?.activePageKey ?? null,
  };
}

// Links and form fields are part of the drawing, and a note's popup is part of
// its note: none of them is a mark (Survey's rule for Plain).
const NOT_MARKS = new Set(["Link", "Widget", "Popup"]);

/** The pages whose PDF came with marks of its own. */
export async function pagesWithSourceMarks(entries: readonly SheetEntry[], isCancelled: () => boolean): Promise<Set<string>> {
  const found = new Set<string>();
  const cache = new Map<string, Promise<PdfDocumentLike>>();
  try {
    for (const entry of entries) {
      if (isCancelled()) break;
      if (entry.blank) continue;
      // A copied page has the marks of the page it was copied from.
      const source = entry.sourcePageIndex === undefined ? entry : { ...entry, pageIndex: entry.sourcePageIndex };
      const page = (await loadRailPdfPage(source, cache)) as unknown as {
        getAnnotations?: () => Promise<Array<{ subtype?: string }>>;
      } | null;
      const marks = (await page?.getAnnotations?.()) ?? [];
      if (marks.some(({ subtype }) => subtype && !NOT_MARKS.has(subtype))) found.add(entry.key);
    }
  } finally {
    for (const doc of cache.values()) void doc.then((pdf) => pdf.destroy?.()).catch(() => undefined);
  }
  return found;
}
