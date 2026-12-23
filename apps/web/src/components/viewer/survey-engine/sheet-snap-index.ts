import type { PlanSnapIndex } from "@/lib/plan-snap";
import { getPageSnapContentIndex } from "@/vendor/survey-viewer/src/survey/snapContentIndex.js";
import type { SheetDocument } from "./sheet-document";

/**
 * Survey's index of a page's own lines, by Walkthru's page key. Marks are kept
 * on the upright page, so the lines are read without the page's view turn.
 */
export function sheetSnapLookup(sheet: SheetDocument): (pageKey: string) => PlanSnapIndex | null {
  const upright = {
    getPage: async (pageNumber: number) => {
      const page = await sheet.getPage(pageNumber);
      const rotation = ((((page.rotate || 0) - sheet.turnAt(pageNumber)) % 360) + 360) % 360;
      return {
        getOperatorList: (options: object) => (page.getOperatorList as (o: object) => unknown).call(page, options),
        getViewport: ({ scale }: { scale: number }) => page.getViewport({ scale, rotation }),
      };
    },
  };
  return (pageKey) => {
    const pageNumber = sheet.pageNumberOf(pageKey);
    return pageNumber ? getPageSnapContentIndex(upright, pageNumber) : null;
  };
}
