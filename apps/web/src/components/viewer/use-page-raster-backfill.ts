"use client";

import { fetchFile } from "@/lib/fetch-file";
import { useEffect, useMemo } from "react";
import type { SheetEntry } from "./floor-rail-model";

// Walks uploaded before every page got a picture (KAL-659), and walk copies
// (which copy only page 1), have no pictures of later pages, so the phone
// app shows only page 1. When someone who can edit opens such a walk here,
// the browser saves the missing pictures once, after the plan is on screen.

const WAIT_MS = 8_000;
const tried = new Set<string>();

export type PageRasterBackfillTarget = {
  floorId: string;
  assetId: string;
  storagePath: string | null;
  signedUrl: string;
  pageCount: number;
};

/** One target per PDF drawing that has more than one page. */
export function pageRasterBackfillTargets(entries: readonly SheetEntry[]): PageRasterBackfillTarget[] {
  const byAsset = new Map<string, PageRasterBackfillTarget>();
  for (const entry of entries) {
    if (entry.blank || entry.assetFormat !== "pdf" || !entry.assetId || !entry.signedUrl) continue;
    const pageCount = (entry.sourcePageIndex ?? entry.pageIndex) + 1;
    const known = byAsset.get(entry.assetId);
    if (known) known.pageCount = Math.max(known.pageCount, pageCount);
    else
      byAsset.set(entry.assetId, {
        floorId: entry.floorId,
        assetId: entry.assetId,
        storagePath: entry.assetStoragePath ?? null,
        signedUrl: entry.signedUrl,
        pageCount,
      });
  }
  return [...byAsset.values()].filter((target) => target.pageCount >= 2);
}

export function usePageRasterBackfill({
  enabled,
  walkthroughId,
  entries,
}: {
  enabled: boolean;
  walkthroughId: string;
  entries: readonly SheetEntry[];
}) {
  const targets = useMemo(() => pageRasterBackfillTargets(entries), [entries]);
  // Signed links change on every load; only the drawings themselves matter.
  const targetKey = targets.map((t) => `${t.assetId}:${t.pageCount}`).join(",");

  useEffect(() => {
    if (!enabled) return;
    const todo = targets.filter((target) => !tried.has(target.assetId));
    if (todo.length === 0) return;
    let live = true;
    const timer = setTimeout(() => {
      void (async () => {
        const [{ savePdfPageRasters }, { loadCachedPdfBytes }] = await Promise.all([
          import("@/lib/pdf-page-rasters"),
          import("@/lib/device-cache/pdf-byte-cache"),
        ]);
        for (const target of todo) {
          if (!live) return;
          if (tried.has(target.assetId)) continue;
          tried.add(target.assetId);
          const source = async (): Promise<Blob | null> => {
            const cached = target.storagePath
              ? await loadCachedPdfBytes({ assetId: target.assetId, storagePath: target.storagePath }).catch(
                  () => null,
                )
              : null;
            if (cached) return new Blob([cached as BlobPart]);
            const response = await fetchFile(target.signedUrl).catch(() => null);
            return response?.ok ? response.blob() : null;
          };
          await savePdfPageRasters(
            source,
            { walkthroughId, floorId: target.floorId, sourceAssetId: target.assetId },
            { pageCountHint: target.pageCount },
          ).catch(() => 0);
        }
        // With no connection the code for this can't load; the next open tries again.
      })().catch(() => undefined);
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // targetKey stands for targets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, walkthroughId, targetKey]);
}
