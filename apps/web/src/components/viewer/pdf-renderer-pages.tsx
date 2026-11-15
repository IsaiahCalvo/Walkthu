import type { RailSearchResult } from "./floor-rail-model";
import {
  INITIAL_BASE_SCALE,
  MemoBaseScalePage,
} from "./pdf-base-scale-page";
import type { PdfPageSize } from "./pdf-base-scale-model";
import type { ToolId } from "./viewer-toolbar";
import type { PdfDeviceCacheKey } from "@/lib/device-cache/pdf-byte-cache";
import {
  pageOrderStyle,
  pageViewRotation,
  usePageOrderDisplay,
} from "./page-order-display";
import { PDF_DPI_FACTOR } from "./pdf-render-math";
import { SHIMMER_HEIGHT_PX, SHIMMER_WIDTH_PX } from "./pdf-base-scale-page";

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
  deviceCacheKey = null,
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
  /** Keys page previews in the device cache. */
  deviceCacheKey?: PdfDeviceCacheKey | null;
  documentColumnWidth: number;
  defaultPageSize?: PdfPageSize | null;
  pageSizes?: Record<number, PdfPageSize>;
  onPageLoadSuccess?: (pageIndex: number, naturalSize: PdfPageSize) => void;
  onPageRenderSuccess?: (pageIndex: number) => void;
}) {
  const pageOrder = usePageOrderDisplay();
  if (!pages) return null;

  const added = pageOrder.addedPages.filter(
    (page) =>
      page.floorId === floorId &&
      page.assetId === assetId.toLowerCase() &&
      page.sourcePageIndex < pages,
  );

  // Every wrapper stays mounted so rail/search jumps and active-page
  // observation always have a stable DOM target. `shouldRender` still limits
  // expensive React-PDF raster work to page one, then the visible window.
  const filePages = Array.from({ length: pages }, (_, pageIndex) => {
    return (
      <MemoBaseScalePage
        key={`${documentKey}:${pageIndex}`}
        pageIndex={pageIndex}
        userScale={scale}
        baseScale={pageBaseScales[pageIndex] ?? INITIAL_BASE_SCALE}
        shouldRender={renderedPageIndices.has(pageIndex)}
        floorId={floorId}
        assetId={assetId}
        deviceCacheKey={deviceCacheKey}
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
  return (
    <>
      {filePages}
      {added.map((page) =>
        page.blank ? (
          <BlankPage
            key={`${documentKey}:${page.pageIndex}`}
            floorId={floorId}
            assetId={assetId}
            pageIndex={page.pageIndex}
            userScale={scale}
            size={
              page.widthPt && page.heightPt
                ? { width: page.widthPt * PDF_DPI_FACTOR, height: page.heightPt * PDF_DPI_FACTOR }
                : pageSizes?.[page.sourcePageIndex] ?? defaultPageSize ?? null
            }
          />
        ) : (
          // Copies are few and sit anywhere in the order, outside the
          // file-page window, so they always render.
          <MemoBaseScalePage
            key={`${documentKey}:${page.pageIndex}`}
            pageIndex={page.pageIndex}
            copyOf={page.sourcePageIndex}
            userScale={scale}
            baseScale={pageBaseScales[page.sourcePageIndex] ?? INITIAL_BASE_SCALE}
            shouldRender
            floorId={floorId}
            assetId={assetId}
            deviceCacheKey={deviceCacheKey}
            activeTool={activeTool}
            searchResults={EMPTY_SEARCH_RESULTS}
            activeSearchResultId={null}
            layoutSize={pageSizes?.[page.sourcePageIndex] ?? defaultPageSize ?? null}
            documentColumnWidth={documentColumnWidth}
          />
        ),
      )}
    </>
  );
}

/**
 * An added empty page (Survey's Insert blank page). It has no PDF content, so
 * it is a white box the size of its source page that hosts nodes and marks
 * like any page. Blank pages only exist in a custom order, so the page sits
 * in the shared centred column.
 */
function BlankPage({
  floorId,
  assetId,
  pageIndex,
  userScale,
  size,
}: {
  floorId: string;
  assetId: string;
  pageIndex: number;
  userScale: number;
  size: PdfPageSize | null;
}) {
  const pageOrder = usePageOrderDisplay();
  const pageKey = `${floorId}:${pageIndex}`;
  const width = (size?.width ?? SHIMMER_WIDTH_PX) * userScale;
  const height = (size?.height ?? SHIMMER_HEIGHT_PX) * userScale;
  const viewRotation = pageViewRotation(pageOrder, pageKey);
  const quarterTurn = viewRotation === 90 || viewRotation === 270;
  const frameWidth = quarterTurn ? height : width;
  const frameHeight = quarterTurn ? width : height;
  const layoutStyle = pageOrderStyle(pageOrder, pageKey);
  return (
    <div
      data-page-frame={pageKey}
      style={
        viewRotation
          ? { position: "relative", flexShrink: 0, width: frameWidth, height: frameHeight, ...layoutStyle }
          : { display: "contents" }
      }
    >
      <div
        data-page-key={pageKey}
        data-blank-page
        data-pdf-asset-id={assetId}
        data-view-rotation={viewRotation || undefined}
        data-page-width-pt={size ? size.width / PDF_DPI_FACTOR : undefined}
        data-page-height-pt={size ? size.height / PDF_DPI_FACTOR : undefined}
        className="relative bg-white shadow-lg"
        style={{
          width,
          height,
          position: viewRotation ? "absolute" : "relative",
          overflow: "hidden",
          ...(viewRotation
            ? {
                left: (frameWidth - width) / 2,
                top: (frameHeight - height) / 2,
                transform: `rotate(${viewRotation}deg)`,
                transformOrigin: "center",
              }
            : layoutStyle),
        }}
      />
    </div>
  );
}
