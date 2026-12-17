// The floor's pages for the phone plan page on Survey's engine (KAL-953
// step 2), in the order the native plan screen shows them (planLayout.ts
// displayPages): the file's own pages, copies of a page (page indexes past
// 1,000,000 with a source page), blank pages at their picked size, and a
// photo floor as its one picture.
import { bridgePageKey, type BridgePage } from "@walkthrough/shared";
import type { PlanSheet } from "./planLayout";

const ADDED = 1_000_000;

export function enginePages(floorId: string, sheets: readonly PlanSheet[], photo: boolean): BridgePage[] {
  if (photo) return [{ key: bridgePageKey(floorId, 0), kind: "image", floorId, pageIndex: 0 }];
  const pages: BridgePage[] = [];
  const seen = new Set<number>();
  for (const sheet of sheets) {
    if (seen.has(sheet.pageIndex)) continue;
    seen.add(sheet.pageIndex);
    const key = bridgePageKey(floorId, sheet.pageIndex);
    const turn = sheet.rotation ?? 0;
    const added = sheet.pageIndex > ADDED;
    if (added && sheet.blank) {
      pages.push({
        key,
        kind: "blank",
        floorId,
        pageIndex: sheet.pageIndex,
        ...(sheet.widthPt && sheet.heightPt ? { widthPt: sheet.widthPt, heightPt: sheet.heightPt } : {}),
        sourcePageIndex: sheet.sourcePageIndex ?? 0,
        turn,
      });
      continue;
    }
    if (added && sheet.sourcePageIndex === undefined) continue;
    pages.push({
      key,
      kind: "pdf",
      floorId,
      pageIndex: sheet.pageIndex,
      sourcePageIndex: added ? sheet.sourcePageIndex! : sheet.pageIndex,
      turn,
    });
  }
  return pages;
}
