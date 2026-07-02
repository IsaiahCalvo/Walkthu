import { memo, useMemo } from "react";
import type { RailSearchResult, SearchRectangle } from "./floor-rail-model";

// Per-page render budgets ported from Survey's SearchHighlightLayer: broad
// queries ("A") can hit thousands of rects per sheet and stall paint. The
// active match always renders in full; inactive pages get a smaller cap.
const MAX_RENDERED_MATCHES_PER_PAGE = 140;
const MAX_RENDERED_RECTANGLES_PER_PAGE = 900;
const INACTIVE_PAGE_MATCH_LIMIT = 60;

type PreparedHighlight = {
  id: string;
  isActive: boolean;
  rectangles: SearchRectangle[];
};

export function prepareHighlightsForRender(
  highlights: RailSearchResult[],
  activeSearchResultId: string | null,
): PreparedHighlight[] {
  if (highlights.length === 0) return [];

  const activeMatch = activeSearchResultId
    ? highlights.find((match) => match.id === activeSearchResultId) ?? null
    : null;
  const matchBudget = activeMatch
    ? MAX_RENDERED_MATCHES_PER_PAGE
    : INACTIVE_PAGE_MATCH_LIMIT;

  const selected: RailSearchResult[] = [];
  if (activeMatch) selected.push(activeMatch);
  for (const match of highlights) {
    if (activeMatch && match.id === activeMatch.id) continue;
    if (selected.length >= matchBudget) break;
    selected.push(match);
  }

  const prepared: PreparedHighlight[] = [];
  let remainingRectangles = MAX_RENDERED_RECTANGLES_PER_PAGE;
  for (const match of selected) {
    if (match.rectangles.length === 0) continue;
    if (remainingRectangles <= 0) break;

    const isActive = match.id === activeSearchResultId;
    const rectangles = isActive
      ? match.rectangles
      : match.rectangles.slice(0, Math.max(1, remainingRectangles));
    if (!isActive) remainingRectangles -= rectangles.length;

    prepared.push({ id: match.id, isActive, rectangles });
  }

  return prepared;
}

export const SearchHighlightOverlay = memo(function SearchHighlightOverlay({
  width,
  height,
  userScale,
  highlights,
  activeSearchResultId,
}: {
  width: number;
  height: number;
  userScale: number;
  highlights: RailSearchResult[];
  activeSearchResultId: string | null;
}) {
  const preparedHighlights = useMemo(
    () => prepareHighlightsForRender(highlights, activeSearchResultId),
    [highlights, activeSearchResultId],
  );

  if (!width || !height || preparedHighlights.length === 0) return null;

  return (
    <div
      data-search-highlight-layer
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        pointerEvents: "none",
        zIndex: 9,
        overflow: "hidden",
        contain: "layout style paint",
      }}
    >
      {preparedHighlights.map((match) =>
        match.rectangles.map((rect, rectIndex) => {
          const isActive = match.isActive;
          return (
            <div
              key={`${match.id}-${rectIndex}`}
              data-search-highlight-rect
              data-active={isActive ? "true" : "false"}
              style={{
                position: "absolute",
                left: Math.max(rect.x * userScale, 0),
                top: Math.max(rect.y * userScale, 0),
                width: Math.max(rect.width * userScale, 2),
                height: Math.max(rect.height * userScale, 6),
                background: isActive
                  ? "rgba(255, 180, 0, 0.55)"
                  : "rgba(255, 255, 0, 0.35)",
                border: isActive
                  ? "2px solid rgba(255, 140, 0, 0.9)"
                  : "1px solid rgba(255, 255, 0, 0.5)",
                borderRadius: 2,
                boxShadow: isActive
                  ? "0 0 6px 1px rgba(255, 180, 0, 0.55)"
                  : "none",
                boxSizing: "border-box",
              }}
            />
          );
        }),
      )}
    </div>
  );
});
