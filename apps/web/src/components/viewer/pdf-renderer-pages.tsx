import type { RailSearchResult } from "./floor-rail-model";
import {
  INITIAL_BASE_SCALE,
  MemoBaseScalePage,
} from "./pdf-base-scale-page";
import type { ToolId } from "./viewer-toolbar";

const EMPTY_SEARCH_RESULTS: RailSearchResult[] = [];

export function PdfRendererPages({
  pages,
  scale,
  pageBaseScales,
  renderedPageIndices,
  floorId,
  walkthroughId,
  activeTool,
  searchResultsByPage,
  activeSearchResultId,
}: {
  pages: number | null;
  scale: number;
  pageBaseScales: Record<number, number>;
  renderedPageIndices: Set<number>;
  floorId: string;
  walkthroughId?: string;
  activeTool: ToolId;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
}) {
  if (!pages) return null;

  return Array.from({ length: pages }, (_, i) => (
    <MemoBaseScalePage
      key={i}
      pageIndex={i}
      userScale={scale}
      baseScale={pageBaseScales[i] ?? INITIAL_BASE_SCALE}
      shouldRender={renderedPageIndices.has(i)}
      floorId={floorId}
      walkthroughId={walkthroughId}
      activeTool={activeTool}
      searchResults={searchResultsByPage?.[`${floorId}:${i}`] ?? EMPTY_SEARCH_RESULTS}
      activeSearchResultId={activeSearchResultId ?? null}
    />
  ));
}
