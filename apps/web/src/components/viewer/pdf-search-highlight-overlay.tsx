import type { RailSearchResult } from "./floor-rail-model";

export function SearchHighlightOverlay({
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
  if (!width || !height || highlights.length === 0) return null;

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
      {highlights.map((match) =>
        match.rectangles.map((rect, rectIndex) => {
          const isActive = match.id === activeSearchResultId;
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
}
