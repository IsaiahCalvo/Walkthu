"use client";

import { useEffect } from "react";
import type { SheetEntry } from "./floor-rail-model";
import { loadRailPdfPage, type PdfDocumentLike } from "./floor-rail-pdf";

/**
 * The open walk's pages and the one on screen, for Export PDF's dialog. The
 * viewer owns both; the dialog reads them once, as it opens.
 */
export type ExportPages = {
  entries: readonly SheetEntry[];
  activePageKey: string | null;
  /** Every plan has opened, so no page is missing from the list. */
  ready: boolean;
};

const pagesByWalkthrough = new Map<string, ExportPages>();

const READ_EVERY_MS = 100;
const READY_WITHIN_MS = 20_000;

export function usePublishExportPages(
  walkthroughId: string,
  entries: readonly SheetEntry[],
  activePageKey: string | null,
  ready: boolean,
) {
  useEffect(() => {
    const pages = { entries, activePageKey, ready };
    pagesByWalkthrough.set(walkthroughId, pages);
    return () => {
      if (pagesByWalkthrough.get(walkthroughId) === pages) pagesByWalkthrough.delete(walkthroughId);
    };
  }, [activePageKey, entries, ready, walkthroughId]);
}

/** Every page of the walk, in the order it shows them and the export writes them. */
export function readExportPages(walkthroughId: string): ExportPages {
  return pagesByWalkthrough.get(walkthroughId) ?? { entries: [], activePageKey: null, ready: false };
}

/** The same, once every plan has opened. A plan that never opens fails its own export. */
export async function whenExportPagesReady(walkthroughId: string, signal: AbortSignal): Promise<ExportPages> {
  for (let waited = 0; waited < READY_WITHIN_MS && !signal.aborted; waited += READ_EVERY_MS) {
    if (readExportPages(walkthroughId).ready) break;
    await new Promise((resolve) => setTimeout(resolve, READ_EVERY_MS));
  }
  return readExportPages(walkthroughId);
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
