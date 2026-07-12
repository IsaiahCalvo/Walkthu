import type { RailSearchResult } from "./floor-rail-model";
import {
  INITIAL_BASE_SCALE,
  MemoBaseScalePage,
  SHIMMER_HEIGHT_PX,
  SHIMMER_WIDTH_PX,
} from "./pdf-base-scale-page";
import {
  PDF_PAGE_GAP_PX,
  virtualPdfPageItems,
} from "./pdf-renderer-pages-model";
import type { ToolId } from "./viewer-toolbar";

const EMPTY_SEARCH_RESULTS: RailSearchResult[] = [];

function activeSearchPageIndices({
  floorId,
  searchResultsByPage,
  activeSearchResultId,
}: {
  floorId: string;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
}): number[] {
  if (!activeSearchResultId || !searchResultsByPage) return [];
  const indices: number[] = [];
  for (const [key, results] of Object.entries(searchResultsByPage)) {
    if (!results.some((result) => result.id === activeSearchResultId)) continue;
    const [resultFloorId, pageIndexText] = key.split(":");
    const pageIndex = Number(pageIndexText);
    if (resultFloorId === floorId && Number.isInteger(pageIndex)) {
      indices.push(pageIndex);
    }
  }
  return indices;
}

export function PdfRendererPages({
  pages,
  isActive,
  scale,
  pageBaseScales,
  renderedPageIndices,
  floorId,
  activeTool,
  searchResultsByPage,
  activeSearchResultId,
}: {
  pages: number | null;
  isActive: boolean;
  scale: number;
  pageBaseScales: Record<number, number>;
  renderedPageIndices: Set<number>;
  floorId: string;
  activeTool: ToolId;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
}) {
  if (!pages) return null;

  const mountedPageIndices = new Set([
    ...renderedPageIndices,
    ...activeSearchPageIndices({
      floorId,
      searchResultsByPage,
      activeSearchResultId,
    }),
  ]);
  const items = virtualPdfPageItems({ pages, mountedPageIndices });

  return items.map((item) => {
    if (item.type === "spacer") {
      const height =
        item.pageCount * SHIMMER_HEIGHT_PX * scale +
        Math.max(0, item.pageCount - 1) * PDF_PAGE_GAP_PX;
      return (
        <div
          key={`spacer:${item.startPageIndex}:${item.pageCount}`}
          aria-hidden
          data-pdf-page-spacer
          data-start-page-index={item.startPageIndex}
          data-page-count={item.pageCount}
          className="mx-auto shrink-0"
          style={{
            width: SHIMMER_WIDTH_PX * scale,
            height,
          }}
        />
      );
    }

    const i = item.pageIndex;
    return (
      <MemoBaseScalePage
        key={i}
        pageIndex={i}
        isActive={isActive}
        userScale={scale}
        baseScale={pageBaseScales[i] ?? INITIAL_BASE_SCALE}
        shouldRender={renderedPageIndices.has(i)}
        floorId={floorId}
        activeTool={activeTool}
        searchResults={searchResultsByPage?.[`${floorId}:${i}`] ?? EMPTY_SEARCH_RESULTS}
        activeSearchResultId={activeSearchResultId ?? null}
      />
    );
  });
}
