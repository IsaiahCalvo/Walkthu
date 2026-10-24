import type { SurveyPdfCacheDocument } from "./survey-pdf-page-adapter";
import type { RailSearchResult } from "./floor-rail-model";
import {
  INITIAL_BASE_SCALE,
  MemoBaseScalePage,
} from "./pdf-base-scale-page";
import type { PdfPageSize } from "./pdf-base-scale-model";
import type { ToolId } from "./viewer-toolbar";
import {usePageOrderForExport} from "./page-order-display";
import {materializePageReferences} from "@/lib/page-order";

const EMPTY_SEARCH_RESULTS: RailSearchResult[] = [];

export function PdfRendererPages({
  cacheDocument,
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
  cacheDocument?: SurveyPdfCacheDocument | null;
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
  const {order}=usePageOrderForExport();
  if (!pages) return null;

  // Every wrapper stays mounted so rail/search jumps and active-page
  // observation always have a stable DOM target. `shouldRender` still limits
  // expensive React-PDF raster work to page one, then the visible window.
  const references=materializePageReferences(Array.from({length:pages},(_,pageIndex)=>({floorId,assetId,pageIndex,sourcePageIndex:pageIndex,blank:undefined as true|undefined})),order);
  return references.map(({pageIndex,sourcePageIndex,blank}) => {
    return (
      <MemoBaseScalePage
        cacheDocument={cacheDocument}
        key={`${documentKey}:${pageIndex}`}
        pageIndex={pageIndex}
        sourcePageIndex={sourcePageIndex}
        blank={blank}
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
        layoutSize={pageSizes?.[sourcePageIndex??pageIndex] ?? defaultPageSize ?? null}
        documentColumnWidth={documentColumnWidth}
        onPageLoadSuccess={onPageLoadSuccess}
        onPageRenderSuccess={onPageRenderSuccess}
      />
    );
  });
}
