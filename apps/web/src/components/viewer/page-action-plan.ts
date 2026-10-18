import type { PageOrderReference, PageCopyReference } from "@/lib/page-order";
import type { PageViewTransform } from "@/lib/page-view-transform";
import {
  copyPagesAfter,
  duplicatePages,
} from "./survey/utils/pageSelectionOperations";
import { blankPageReferencePage } from "./survey/utils/blankPageSize";

export type EditablePageReference = PageOrderReference &
  PageViewTransform & { sourcePageIndex?: number; blank?: true };
export type PageCopy = PageCopyReference;
export function planPageAction({
  order,
  keys,
  action,
  revision,
  anchor,
}: {
  order: readonly EditablePageReference[];
  keys: readonly string[];
  action: string;
  revision: number;
  anchor?: string;
}): {
  order: EditablePageReference[];
  copies: PageCopy[];
  selection: string[];
} | null {
  const key = (page: EditablePageReference) =>
    `${page.floorId}:${page.pageIndex}`;
  const selected = new Set(keys);
  const visible = order.filter((page) => !page.hidden);
  const hidden = order.filter((page) => page.hidden);
  const sources = visible.filter((page) => selected.has(key(page)));
  if (!sources.length) return null;
  let result = [...visible];
  const copies: PageCopy[] = [],
    selection: string[] = [];
  let nextIndex = 1_000_001 + revision * 2_000;
  const makeCopy = (source: EditablePageReference, blank = false) => {
    if (nextIndex > 2_147_483_647 || result.length + hidden.length >= 2_000)
      throw new Error("This document has reached its page limit.");
    const page: EditablePageReference = blank
      ? {
          floorId: source.floorId,
          assetId: source.assetId,
          pageIndex: nextIndex++,
          sourcePageIndex: source.sourcePageIndex ?? source.pageIndex,
          blank: true,
          ...(source.rotation ? { rotation: source.rotation } : {}),
        }
      : {
          ...source,
          pageIndex: nextIndex++,
          sourcePageIndex: source.sourcePageIndex ?? source.pageIndex,
        };
    if (!blank)
      copies.push({
        floorId: source.floorId,
        sourcePageIndex: source.pageIndex,
        pageIndex: page.pageIndex,
      });
    selection.push(key(page));
    return page;
  };
  const numbers = sources.map((page) => visible.indexOf(page) + 1);
  if (action === "duplicate") {
    for (const operation of duplicatePages(visible.length, numbers)
      .operations) {
      const index = operation.page - 1,
        source = result[index]!;
      result.splice(index + 1, 0, makeCopy(source));
    }
  } else if (action === "pasteAbove" || action === "pasteBelow") {
    const target = visible.findIndex((page) => key(page) === anchor);
    if (target < 0) return null;
    const after = target + (action === "pasteBelow" ? 1 : 0);
    for (const operation of copyPagesAfter(visible.length, numbers, after)
      .operations) {
      result.splice(
        operation.afterPage,
        0,
        makeCopy(result[operation.source - 1]!),
      );
    }
  } else if (action === "insertAbove" || action === "insertBelow") {
    const target = visible.indexOf(sources[0]!);
    const after = target + (action === "insertBelow" ? 1 : 0);
    const source = visible[blankPageReferencePage(after, visible.length) - 1]!;
    result.splice(after, 0, makeCopy(source, true));
  } else if (action === "delete") {
    if (sources.length === visible.length) return null;
    result = result.map((page) =>
      selected.has(key(page)) ? { ...page, hidden: true } : page,
    );
    const remaining = result.filter((page) => !page.hidden);
    selection.push(
      key(
        remaining[
          Math.min(visible.indexOf(sources[0]!), remaining.length - 1)
        ]!,
      ),
    );
  } else if (
    ["rotateLeft", "rotateRight", "mirrorH", "mirrorV", "reset"].includes(
      action,
    )
  ) {
    result = result.map((page) => {
      if (!selected.has(key(page))) return page;
      const next = { ...page };
      if (action === "rotateLeft" || action === "rotateRight") {
        const rotation =
          ((next.rotation ?? 0) + (action === "rotateRight" ? 90 : 270)) % 360;
        if (rotation) next.rotation = rotation as 90 | 180 | 270;
        else delete next.rotation;
      } else if (action === "reset") {
        delete next.mirrorH;
        delete next.mirrorV;
      } else {
        const field = action as "mirrorH" | "mirrorV";
        if (next[field]) delete next[field];
        else next[field] = true;
      }
      return next;
    });
    selection.push(...sources.map(key));
  } else return null;
  return { order: [...result, ...hidden], copies, selection };
}
