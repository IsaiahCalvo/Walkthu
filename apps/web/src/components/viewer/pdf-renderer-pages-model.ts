export const PDF_PAGE_GAP_PX = 24;
export const PDF_VIRTUALIZATION_PAGE_THRESHOLD = 16;
export const PDF_VIRTUALIZATION_PAGE_RADIUS = 1;

export type VirtualPdfPageItem =
  | { type: "page"; pageIndex: number }
  | { type: "spacer"; startPageIndex: number; pageCount: number };

export function virtualPdfPageItems({
  pages,
  mountedPageIndices,
  pageThreshold = PDF_VIRTUALIZATION_PAGE_THRESHOLD,
  radius = PDF_VIRTUALIZATION_PAGE_RADIUS,
}: {
  pages: number;
  mountedPageIndices: Iterable<number>;
  pageThreshold?: number;
  radius?: number;
}): VirtualPdfPageItem[] {
  if (pages <= pageThreshold) {
    return Array.from({ length: pages }, (_, pageIndex) => ({
      type: "page",
      pageIndex,
    }));
  }

  const pageIndices = new Set<number>();
  for (const pageIndex of mountedPageIndices) {
    if (!Number.isInteger(pageIndex)) continue;
    for (
      let target = pageIndex - radius;
      target <= pageIndex + radius;
      target += 1
    ) {
      if (target >= 0 && target < pages) pageIndices.add(target);
    }
  }
  pageIndices.add(0);
  pageIndices.add(Math.max(0, pages - 1));

  const items: VirtualPdfPageItem[] = [];
  let cursor = 0;
  for (const pageIndex of [...pageIndices].sort((a, b) => a - b)) {
    if (pageIndex > cursor) {
      items.push({
        type: "spacer",
        startPageIndex: cursor,
        pageCount: pageIndex - cursor,
      });
    }
    items.push({ type: "page", pageIndex });
    cursor = pageIndex + 1;
  }
  if (cursor < pages) {
    items.push({
      type: "spacer",
      startPageIndex: cursor,
      pageCount: pages - cursor,
    });
  }
  return items;
}
