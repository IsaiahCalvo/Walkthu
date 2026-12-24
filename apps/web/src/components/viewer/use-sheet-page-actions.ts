"use client";

import { useMemo, useState } from "react";
import {
  blankPageSizePt,
  buildPageOrder,
  hiddenPageKeys,
  isAddedPageIndex,
  isNaturalPageOrder,
  movePageKeys,
  nextAddedPageIndex,
  orderPages,
  pageOrderKey,
  pageRotations,
  turnPageRotation,
  type PageOrderReference,
} from "@/lib/page-order";
import type { FloorRecord } from "@/lib/walkthroughs";
import { deriveAllPageEntries, resolveActiveFloorAsset } from "./floor-rail-model";
import type { SheetPageActions } from "./floor-rail-sheets-panel";
import { useSavePageOrderWithHistory } from "./page-order-history";
import type { PageCopyRequest, PageOrderSaveResult } from "./use-viewer-page-order";

/** True once every PDF floor has reported its page count. */
export function pageCountsReady(
  floors: readonly FloorRecord[],
  pdfPageCounts: Record<string, number>,
) {
  return floors.every((floor) => {
    const asset = resolveActiveFloorAsset(floor);
    return !asset || asset.format !== "pdf" || Boolean(pdfPageCounts[floor.id]);
  });
}

/** Which pages show, in what order, and whether the canvas must re-lay them. */
export function usePageOrderLayout(
  floors: FloorRecord[],
  pdfPageCounts: Record<string, number>,
  order: readonly PageOrderReference[],
) {
  return useMemo(() => {
    const ready = pageCountsReady(floors, pdfPageCounts);
    const pages = deriveAllPageEntries(floors, pdfPageCounts, order);
    const visibleKeys = orderPages(pages, order).map(pageOrderKey);
    const hiddenKeys = hiddenPageKeys(pages, order);
    const rotations = pageRotations(pages, order);
    const addedPages = pages.flatMap((page) =>
      isAddedPageIndex(page.pageIndex) && page.assetId && page.sourcePageIndex !== undefined
        ? [
            {
              floorId: page.floorId,
              assetId: page.assetId,
              pageIndex: page.pageIndex,
              sourcePageIndex: page.sourcePageIndex,
              blank: Boolean(page.blank),
              ...(blankPageSizePt(page) ?? {}),
            },
          ]
        : [],
    );
    return {
      addedPages,
      ready,
      pages,
      visibleKeys,
      hiddenKeys,
      rotations,
      changed: ready && !isNaturalPageOrder(pages, order),
    };
  }, [floors, order, pdfPageCounts]);
}

export function useSheetPageActions({
  walkthroughId,
  layout,
  enabled,
  pending,
  error,
  clearError,
  saveOrder,
  onPageCopied,
}: {
  walkthroughId: string;
  layout: ReturnType<typeof usePageOrderLayout>;
  enabled: boolean;
  pending: boolean;
  error: string | null;
  clearError: () => void;
  saveOrder: (order: PageOrderReference[], copy?: PageCopyRequest) => Promise<PageOrderSaveResult>;
  /** Reloads the walkthrough so the copy's new nodes and marks show. */
  onPageCopied?: () => void;
}): SheetPageActions | undefined {
  const save = useSavePageOrderWithHistory(walkthroughId, saveOrder);
  // The page clipboard (Survey: hooks/usePageOperations.js): one page of this
  // walk, cut or copied from the page menu.
  const [clip, setClip] = useState<{ key: string; type: "cut" | "copy" } | null>(null);
  return useMemo(() => {
    if (!enabled || !layout.ready) return undefined;
    const pages = layout.pages.flatMap((page) =>
      page.assetId ? [{ ...page, assetId: page.assetId }] : [],
    );
    if (pages.length !== layout.pages.length) return undefined;
    const turned = new Map<string, number>(Object.entries(layout.rotations));
    const movePage = (key: string, targetKey: string, position: "before" | "after") => {
      const next = movePageKeys(layout.visibleKeys, [key], targetKey, position);
      const order = buildPageOrder(pages, next, layout.hiddenKeys, turned);
      if (order) void save(order);
    };
    const copyPage = (key: string, targetKey: string, position: "before" | "after") => {
      const at = pages.find((page) => pageOrderKey(page) === key);
      const target = layout.visibleKeys.indexOf(targetKey);
      const index = position === "after" ? target + 1 : target;
      if (!at || target < 0) return;
      // A copy shows the same file page as its source; a copy of a blank
      // page is blank. The server copies the page's own nodes and marks,
      // and may move the copy to a later index no row has used.
      const copy = {
        floorId: at.floorId,
        assetId: at.assetId,
        pageIndex: nextAddedPageIndex(pages, at.floorId),
        sourcePageIndex: at.sourcePageIndex ?? at.pageIndex,
        ...(at.blank ? { blank: true as const } : {}),
        ...(blankPageSizePt(at) ?? {}),
      };
      const next = [
        ...layout.visibleKeys.slice(0, index),
        pageOrderKey(copy),
        ...layout.visibleKeys.slice(index),
      ];
      // The copy starts turned the way its source shows.
      const rotations = new Map(turned);
      const rotation = turned.get(key);
      if (rotation) rotations.set(pageOrderKey(copy), rotation);
      const order = buildPageOrder([...pages, copy], next, layout.hiddenKeys, rotations);
      if (!order) return;
      void save(order, {
        floorId: at.floorId,
        contentPageIndex: at.pageIndex,
        pageIndex: copy.pageIndex,
      }).then((saved) => {
        if (saved) onPageCopied?.();
      });
    };
    return {
      pending,
      error,
      onDismissError: clearError,
      visibleCount: layout.visibleKeys.length,
      onMovePage: movePage,
      onStepPage: (key, step) => {
        const at = layout.visibleKeys.indexOf(key);
        const neighbour = at < 0 ? undefined : layout.visibleKeys[at + step];
        if (neighbour) movePage(key, neighbour, step < 0 ? "before" : "after");
      },
      onDeletePages: (keys) => {
        const hidden = new Set([...layout.hiddenKeys, ...keys]);
        const next = layout.visibleKeys.filter((key) => !hidden.has(key));
        const order = buildPageOrder(pages, next, hidden, turned);
        if (order) void save(order);
      },
      onInsertBlankPage: (key, position, size) => {
        const at = pages.find((page) => pageOrderKey(page) === key);
        if (!at) return;
        const blank = {
          floorId: at.floorId,
          assetId: at.assetId,
          pageIndex: nextAddedPageIndex(pages, at.floorId),
          // A blank page takes the size of the page it was added next to,
          // unless the size picker gave one.
          sourcePageIndex: at.sourcePageIndex ?? at.pageIndex,
          blank: true as const,
          ...(size ? blankPageSizePt({ blank: true, ...size }) ?? {} : {}),
        };
        const blankKey = pageOrderKey(blank);
        const index = layout.visibleKeys.indexOf(key) + (position === "after" ? 1 : 0);
        if (index < 0) return;
        const next = [
          ...layout.visibleKeys.slice(0, index),
          blankKey,
          ...layout.visibleKeys.slice(index),
        ];
        const order = buildPageOrder([...pages, blank], next, layout.hiddenKeys, turned);
        if (order) void save(order);
      },
      onCopyPage: (key) => copyPage(key, key, "after"),
      clipboard: {
        // A cut page pasted on itself would do nothing, and a page deleted
        // since can't be pasted.
        canPaste: (targetKey) =>
          clip !== null &&
          layout.visibleKeys.includes(clip.key) &&
          !(clip.type === "cut" && clip.key === targetKey),
        onCut: (key) => setClip({ key, type: "cut" }),
        onCopy: (key) => setClip({ key, type: "copy" }),
        onPaste: (targetKey, position) => {
          if (!clip || !layout.visibleKeys.includes(clip.key)) return;
          if (clip.type === "copy") {
            copyPage(clip.key, targetKey, position);
            return;
          }
          if (clip.key === targetKey) return;
          movePage(clip.key, targetKey, position);
          setClip(null);
        },
      },
      onRotatePage: (key, direction) => {
        const rotations = new Map(turned);
        rotations.set(key, turnPageRotation(turned.get(key), direction));
        const order = buildPageOrder(pages, layout.visibleKeys, layout.hiddenKeys, rotations);
        if (order) void save(order);
      },
    };
  }, [clearError, clip, enabled, error, layout, onPageCopied, pending, save]);
}
