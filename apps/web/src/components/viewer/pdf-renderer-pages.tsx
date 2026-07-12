import type { RailSearchResult } from "./floor-rail-model";
import {
  INITIAL_BASE_SCALE,
  MemoBaseScalePage,
} from "./pdf-base-scale-page";
import type { PdfPageSize } from "./pdf-base-scale-model";
import type { ToolId } from "./viewer-toolbar";

const EMPTY_SEARCH_RESULTS: RailSearchResult[] = [];

export function PdfRendererPages({
  pages,
  scale,
  pageBaseScales,
  renderedPageIndices,
  floorId,
  assetId,
  activeTool,
  searchResultsByPage,
  activeSearchResultId,
  documentKey,
  documentColumnWidth,
  defaultPageSize,
  pageSizes,
  onPageLoadSuccess,
  onPageRenderSuccess,
}: {
  pages: number | null;
  scale: number;
  pageBaseScales: Record<number, number>;
  renderedPageIndices: Set<number>;
  floorId: string;
  assetId: string;
  activeTool: ToolId;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
  documentKey: string;
  documentColumnWidth: number;
  defaultPageSize?: PdfPageSize | null;
  pageSizes?: Record<number, PdfPageSize>;
  onPageLoadSuccess?: (pageIndex: number, naturalSize: PdfPageSize) => void;
  onPageRenderSuccess?: (pageIndex: number) => void;
}) {
  if (!pages) return null;

  // Every wrapper stays mounted so rail/search jumps and active-page
  // observation always have a stable DOM target. `shouldRender` still limits
  // expensive React-PDF raster work to page one, then the visible window.
  return Array.from({ length: pages }, (_, pageIndex) => {
    return (
      <MemoBaseScalePage
        key={`${documentKey}:${pageIndex}`}
        pageIndex={pageIndex}
        userScale={scale}
        baseScale={pageBaseScales[pageIndex] ?? INITIAL_BASE_SCALE}
        shouldRender={renderedPageIndices.has(pageIndex)}
        floorId={floorId}
        assetId={assetId}
        activeTool={activeTool}
        searchResults={
          searchResultsByPage?.[`${floorId}:${pageIndex}`] ?? EMPTY_SEARCH_RESULTS
        }
        activeSearchResultId={activeSearchResultId ?? null}
        layoutSize={pageSizes?.[pageIndex] ?? defaultPageSize ?? null}
        documentColumnWidth={documentColumnWidth}
        onPageLoadSuccess={onPageLoadSuccess}
        onPageRenderSuccess={onPageRenderSuccess}
      />
    );
  });
}
