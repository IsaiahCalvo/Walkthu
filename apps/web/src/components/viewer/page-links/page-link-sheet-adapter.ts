import type { SheetEntry } from "@/components/viewer/floor-rail-model";
import type { LinkPage } from "@/lib/indoor-page-links";

/** Physical grouping is explicit per sheet; a FloorRecord can contain a whole building PDF. */
export function linkPagesFromSheets(
  sheets: readonly SheetEntry[],
  activeAssetIds: Readonly<Record<string, string>>,
  physicalFloors: Readonly<Record<string, { id: string; label: string }>> = {},
): LinkPage[] {
  return sheets.flatMap((sheet) => {
    const assetId = activeAssetIds[sheet.floorId];
    if (!assetId) return [];
    const physical = physicalFloors[sheet.key];
    return [
      {
        key: sheet.key,
        floorId: sheet.floorId,
        pageIndex: sheet.pageIndex,
        assetId,
        title: sheet.title,
        sheetNumber: sheet.sheetNumber,
        physicalFloorId: physical?.id ?? null,
        physicalFloorLabel: physical?.label ?? null,
      },
    ];
  });
}
