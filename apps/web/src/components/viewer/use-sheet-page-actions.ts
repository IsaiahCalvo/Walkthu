"use client";

import { useMemo, useState } from "react";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import {
  blankPagePaper,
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
import { useCopyPagesWithHistory, useSavePageOrderWithHistory, type PageOrderStep } from "./page-order-history";
import { requestAnnotationHistory } from "./stroke-layer/undo-command-bus";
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
              ...(blankPagePaper(page) ?? {}),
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

/** Pages cut or copied, waiting for Paste (Survey's page clipboard). */
export type PageClipboard = { keys: string[]; type: "cut" | "copy" };

type SaveOrder = (order: PageOrderReference[], copy?: PageCopyRequest) => Promise<PageOrderSaveResult>;

/** A copy of `source` put beside `target`, with its nodes and marks. */
export function copyPageBeside(
  order: readonly PageOrderReference[],
  source: string,
  target: string,
  position: "before" | "after",
): { order: PageOrderReference[]; copy: PageCopyRequest } | null {
  const at = order.find((page) => pageOrderKey(page) === source);
  const index = order.findIndex((page) => pageOrderKey(page) === target);
  if (!at || index < 0) return null;
  // A copy shows the same file page as its source, turned the same way; a
  // copy of a blank page is blank. The server copies the page's own nodes and
  // marks, and may move the copy to a later index no row has used.
  const copy: PageOrderReference = {
    floorId: at.floorId,
    assetId: at.assetId,
    pageIndex: nextAddedPageIndex(order, at.floorId),
    ...(at.rotation ? { rotation: at.rotation } : {}),
    sourcePageIndex: at.sourcePageIndex ?? at.pageIndex,
    ...(at.blank ? { blank: true as const } : {}),
    ...(blankPageSizePt(at) ?? {}),
    ...(blankPagePaper(at) ?? {}),
  };
  const slot = index + (position === "after" ? 1 : 0);
  return {
    order: [...order.slice(0, slot), copy, ...order.slice(slot)],
    copy: { floorId: at.floorId, contentPageIndex: at.pageIndex, pageIndex: copy.pageIndex },
  };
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
  templatePages = false,
}: {
  walkthroughId: string;
  layout: ReturnType<typeof usePageOrderLayout>;
  enabled: boolean;
  pending: boolean;
  error: string | null;
  clearError: () => void;
  saveOrder: SaveOrder;
  /** Reloads the walkthrough so the copy's new nodes and marks show. */
  onPageCopied?: () => void;
  /** True once this walkthrough can save a page's printed lines. */
  templatePages?: boolean;
}): SheetPageActions | undefined {
  const save = useSavePageOrderWithHistory(walkthroughId, saveOrder);
  const copyPages = useCopyPagesWithHistory(walkthroughId, saveOrder);
  const [clipboard, setClipboard] = useState<PageClipboard | null>(null);
  return useMemo(() => {
    if (!enabled || !layout.ready) return undefined;
    const pages = layout.pages.flatMap((page) =>
      page.assetId ? [{ ...page, assetId: page.assetId }] : [],
    );
    if (pages.length !== layout.pages.length) return undefined;
    const turned = new Map<string, number>(Object.entries(layout.rotations));
    /** `keys` as the pages now show, in their order. */
    const shown = (keys: readonly string[]) => layout.visibleKeys.filter((key) => keys.includes(key));
    const movePages = async (keys: readonly string[], targetKey: string, position: "before" | "after") => {
      const next = movePageKeys(layout.visibleKeys, keys, targetKey, position);
      const order = buildPageOrder(pages, next, layout.hiddenKeys, turned);
      return order ? save(order) : false;
    };
    const runCopies = async (steps: PageOrderStep[]) => {
      const order = buildPageOrder(pages, layout.visibleKeys, layout.hiddenKeys, turned);
      if (!order || !steps.length) return [];
      const made = await copyPages(order, steps);
      if (made.length) onPageCopied?.();
      return made;
    };
    const turnPages = (keys: readonly string[], turn: (current: number | undefined) => number) => {
      const rotations = new Map(turned);
      for (const key of keys) rotations.set(key, turn(turned.get(key)));
      const order = buildPageOrder(pages, layout.visibleKeys, layout.hiddenKeys, rotations);
      if (order) void save(order);
    };
    const live = clipboard && shown(clipboard.keys).length ? { ...clipboard, keys: shown(clipboard.keys) } : null;
    return {
      pending,
      error,
      onDismissError: clearError,
      visibleCount: layout.visibleKeys.length,
      onMovePage: (key, targetKey, position) => void movePages([key], targetKey, position),
      onMovePages: (keys, targetKey, position) => movePages(keys, targetKey, position),
      onStepPage: (key, step) => {
        const at = layout.visibleKeys.indexOf(key);
        const neighbour = at < 0 ? undefined : layout.visibleKeys[at + step];
        if (neighbour) void movePages([key], neighbour, step < 0 ? "before" : "after");
      },
      onDeletePages: (keys) => {
        const hidden = new Set([...layout.hiddenKeys, ...keys]);
        const next = layout.visibleKeys.filter((key) => !hidden.has(key));
        const order = buildPageOrder(pages, next, hidden, turned);
        if (!order) return;
        const numbers = shown(keys).map((key) => layout.visibleKeys.indexOf(key) + 1);
        // Survey's toast (PDFViewer deletePageWithUndo): Undo is the undo list's.
        void save(order).then((saved) => {
          if (!saved || !numbers.length) return;
          showToast(
            numbers.length > 1 ? `Deleted ${numbers.length} pages` : `Deleted page ${numbers[0]}`,
            "info",
            {
              action: {
                label: "Undo",
                id: `page-delete-${keys.join(",")}`,
                onClick: () => requestAnnotationHistory(walkthroughId, "undo"),
              },
            },
          );
        });
      },
      canInsertTemplatePage: templatePages,
      onInsertBlankPage: (key, position, size, paper) => {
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
          ...(blankPageSizePt(size ? { blank: true, ...size } : at) ?? {}),
          ...(blankPagePaper({ blank: true, paper }) ?? {}),
        };
        const blankKey = pageOrderKey(blank);
        const index = layout.visibleKeys.indexOf(key) + (position === "after" ? 1 : 0);
        if (index < 0) return;
        const next = [
          ...layout.visibleKeys.slice(0, index),
          blankKey,
          ...layout.visibleKeys.slice(index),
        ];
        // Beside a turned page it takes the shape that page is shown in, as
        // Survey: the same size, turned the same way.
        const rotations = new Map(turned);
        const rotation = size ? undefined : turned.get(key);
        if (rotation) rotations.set(blankKey, rotation);
        const order = buildPageOrder([...pages, blank], next, layout.hiddenKeys, rotations);
        if (order) void save(order);
      },
      onCopyPage: (key) => void runCopies([(order) => copyPageBeside(order, key, key, "after")]),
      onDuplicatePages: (keys) =>
        runCopies(shown(keys).map((key) => (order) => copyPageBeside(order, key, key, "after"))),
      onRotatePage: (key, direction) => turnPages([key], (current) => turnPageRotation(current, direction)),
      onRotatePages: (keys, direction) => turnPages(keys, (current) => turnPageRotation(current, direction)),
      isPageTurned: (key) => Boolean(turned.get(key)),
      onResetPage: (key) => turnPages([key], () => 0),
      pageClipboard: live,
      onCutPages: (keys) => setClipboard({ keys: shown(keys), type: "cut" }),
      onCopyPages: (keys) => setClipboard({ keys: shown(keys), type: "copy" }),
      onPastePages: async (targetKey, position) => {
        if (!live) return [];
        if (live.type === "cut") {
          // The cut block goes beside the target; a target inside the block
          // keeps the block where that page was.
          const cut = new Set(live.keys);
          const at = layout.visibleKeys.indexOf(targetKey);
          let target: string | undefined = targetKey;
          let side = position;
          if (cut.has(targetKey)) {
            target = layout.visibleKeys.slice(at + 1).find((key) => !cut.has(key));
            side = "before";
            if (!target) {
              target = layout.visibleKeys.slice(0, at).reverse().find((key) => !cut.has(key));
              side = "after";
            }
          }
          if (!target) return [];
          const moved = await movePages(live.keys, target, side);
          if (moved) setClipboard(null);
          return moved ? live.keys : [];
        }
        return runCopies(
          live.keys.map((key, index) => (order, added) =>
            index === 0 || !added
              ? copyPageBeside(order, key, targetKey, position)
              : copyPageBeside(order, key, added, "after"),
          ),
        );
      },
    };
  }, [clearError, clipboard, copyPages, enabled, error, layout, onPageCopied, pending, save, templatePages, walkthroughId]);
}
