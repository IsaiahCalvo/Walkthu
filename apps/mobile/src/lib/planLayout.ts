/** A page's identity is separate from its position and raster source.
 * Web copies and blank sheets have pageIndex > 1,000,000. */
export type PlanSheet = {
  pageIndex: number;
  sourcePageIndex?: number;
  rotation?: 90 | 180 | 270;
  blank?: boolean;
  aspect?: number;
  /** A blank page's picked size in PDF points (the engine draws it at that size). */
  widthPt?: number;
  heightPt?: number;
};
export type PageReference = PlanSheet & { floorId: string; assetId: string; hidden?: boolean };
export type Floor = { id: string; name: string; active_asset_id?: string | null };
export type FloorLayout = { floors: Floor[]; order: PageReference[] };

export function readOrder(value: unknown): PageReference[] {
  if (!Array.isArray(value) || value.length > 2000) return [];
  const result: PageReference[] = [];
  for (const row of value) {
    if (typeof row?.floorId !== "string" || typeof row.assetId !== "string"
      || !Number.isSafeInteger(row.pageIndex) || row.pageIndex < 0) continue;
    const added = row.pageIndex > 1_000_000;
    if (added && (!Number.isSafeInteger(row.sourcePageIndex) || row.sourcePageIndex < 0 || row.sourcePageIndex > 1_000_000)) continue;
    result.push({
      floorId: row.floorId, assetId: row.assetId, pageIndex: row.pageIndex,
      ...(row.hidden === true && { hidden: true }),
      ...([90, 180, 270].includes(row.rotation) && { rotation: row.rotation }),
      ...(added && { sourcePageIndex: row.sourcePageIndex }),
      ...(added && row.blank === true && { blank: true,
        ...(Number.isFinite(row.widthPt) && Number.isFinite(row.heightPt)
          && row.widthPt >= 72 && row.widthPt <= 14400 && row.heightPt >= 72 && row.heightPt <= 14400
          && { aspect: row.widthPt / row.heightPt, widthPt: row.widthPt, heightPt: row.heightPt }) }),
    });
  }
  return result;
}

export function naturalIndices(pictures: number, nodes: readonly { page_index: number }[]) {
  const extras = new Set<number>();
  // Web creates at most 100 raster previews. Preserve natural gaps through
  // those pages and list sparse node-only identities individually.
  let count = Number.isSafeInteger(pictures) && pictures <= 9999 ? Math.max(1, pictures) : 1;
  for (const { page_index: index } of nodes) {
    if (!Number.isSafeInteger(index) || index < 0) continue;
    if (index < 100) count = Math.max(count, index + 1);
    else if (index >= count) extras.add(index);
  }
  return [...Array.from({ length: count }, (_, index) => index), ...[...extras].sort((a, b) => a - b)];
}

export function displayPages(
  layout: FloorLayout, floorId: string | null, pictures: number,
  nodes: readonly { floor_id: string | null; page_index: number; deleted_at: string | null }[],
) {
  const active = layout.floors.find(floor => floor.id === floorId)?.active_asset_id;
  const seen = new Set<number>();
  const pages: PlanSheet[] = [];
  for (const page of layout.order) {
    if (page.floorId !== floorId || seen.has(page.pageIndex)) continue;
    if (active && active !== page.assetId) {
      // A copy belongs to the revision it was made from. A lingering pin
      // on that copy cannot turn it into an empty sheet of the new file.
      if (page.sourcePageIndex !== undefined) seen.add(page.pageIndex);
      continue;
    }
    seen.add(page.pageIndex);
    if (!page.hidden) pages.push(page);
  }
  const available = nodes.filter(node => !node.deleted_at && (!node.floor_id || node.floor_id === floorId));
  for (const pageIndex of naturalIndices(pictures, available)) {
    if (!seen.has(pageIndex)) pages.push({ pageIndex });
  }
  return pages;
}

export function turnPoint(x: number, y: number, rotation = 0) {
  switch (rotation) {
    case 90: return { x: 1 - y, y: x };
    case 180: return { x: 1 - x, y: 1 - y };
    case 270: return { x: y, y: 1 - x };
    default: return { x, y };
  }
}

export function unturnTravel(dx: number, dy: number, rotation = 0) {
  if (rotation === 90) return { dx: dy, dy: -dx };
  if (rotation === 180) return { dx: -dx, dy: -dy };
  if (rotation === 270) return { dx: -dy, dy: dx };
  return { dx, dy };
}

export function turnedFrame(width: number, height: number, rotation = 0) {
  const swap = rotation === 90 || rotation === 270;
  return {
    width: swap ? height : width,
    height: swap ? width : height,
    left: swap ? (width - height) / 2 : 0,
    top: swap ? (height - width) / 2 : 0,
    transform: [{ rotate: `${rotation}deg` as const }],
  };
}
