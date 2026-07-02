// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  prepareHighlightsForRender,
  SearchHighlightOverlay,
} from "./pdf-search-highlight-overlay";
import type { RailSearchResult } from "./floor-rail-model";

function result(
  id: string,
  rectangles: RailSearchResult["rectangles"],
): RailSearchResult {
  return {
    id,
    sheetKey: "floor-1:0",
    floorId: "floor-1",
    pageIndex: 0,
    sheetNumber: 1,
    matchIndex: 0,
    length: 6,
    snippet: "Search snippet",
    snippetMatchIndex: 0,
    rectangles,
    bounds: null,
  };
}

describe("SearchHighlightOverlay", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders nothing without dimensions or highlights", () => {
    const { container, rerender } = render(
      <SearchHighlightOverlay
        width={0}
        height={100}
        userScale={1}
        highlights={[result("match-1", [{ x: 1, y: 2, width: 3, height: 4 }])]}
        activeSearchResultId={null}
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <SearchHighlightOverlay
        width={100}
        height={100}
        userScale={1}
        highlights={[]}
        activeSearchResultId={null}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("scales rectangles into page coordinates with minimum dimensions", () => {
    render(
      <SearchHighlightOverlay
        width={320}
        height={240}
        userScale={2}
        highlights={[
          result("match-1", [
            { x: 10, y: 12, width: 20, height: 8 },
            { x: -4, y: -3, width: 0.25, height: 1 },
          ]),
        ]}
        activeSearchResultId={null}
      />,
    );

    const layer = document.querySelector("[data-search-highlight-layer]");
    expect(layer).toBeTruthy();
    expect((layer as HTMLElement).style.width).toBe("320px");
    expect((layer as HTMLElement).style.height).toBe("240px");

    const rects = document.querySelectorAll("[data-search-highlight-rect]");
    expect(rects).toHaveLength(2);
    const firstRectStyle = (rects[0] as HTMLElement).style;
    expect(firstRectStyle.left).toBe("20px");
    expect(firstRectStyle.top).toBe("24px");
    expect(firstRectStyle.width).toBe("40px");
    expect(firstRectStyle.height).toBe("16px");
    const secondRectStyle = (rects[1] as HTMLElement).style;
    expect(secondRectStyle.left).toBe("0px");
    expect(secondRectStyle.top).toBe("0px");
    expect(secondRectStyle.width).toBe("2px");
    expect(secondRectStyle.height).toBe("6px");
  });

  it("marks active result rectangles", () => {
    render(
      <SearchHighlightOverlay
        width={100}
        height={100}
        userScale={1}
        highlights={[
          result("match-1", [{ x: 1, y: 2, width: 3, height: 4 }]),
          result("match-2", [{ x: 5, y: 6, width: 7, height: 8 }]),
        ]}
        activeSearchResultId="match-2"
      />,
    );

    const rects = document.querySelectorAll("[data-search-highlight-rect]");
    expect(rects[0].getAttribute("data-active")).toBe("true");
    expect(rects[1].getAttribute("data-active")).toBe("false");
    const activeStyle = (rects[0] as HTMLElement).style;
    expect(activeStyle.background).toBe("rgba(255, 180, 0, 0.55)");
    expect(activeStyle.border).toBe("2px solid rgba(255, 140, 0, 0.9)");
    expect(screen.queryByText("Search snippet")).toBeNull();
  });

  describe("prepareHighlightsForRender budgets", () => {
    const rect = { x: 1, y: 2, width: 3, height: 4 };

    it("caps inactive pages at 60 matches", () => {
      const highlights = Array.from({ length: 200 }, (_, i) =>
        result(`match-${i}`, [rect]),
      );
      const prepared = prepareHighlightsForRender(highlights, null);
      expect(prepared).toHaveLength(60);
      expect(prepared.every((match) => !match.isActive)).toBe(true);
    });

    it("caps the active page at 140 matches with the active match first", () => {
      const highlights = Array.from({ length: 200 }, (_, i) =>
        result(`match-${i}`, [rect]),
      );
      const prepared = prepareHighlightsForRender(highlights, "match-150");
      expect(prepared).toHaveLength(140);
      expect(prepared[0]).toMatchObject({ id: "match-150", isActive: true });
    });

    it("stops adding inactive rectangles past the 900-rect budget", () => {
      const highlights = Array.from({ length: 140 }, (_, i) =>
        result(`match-${i}`, Array.from({ length: 10 }, () => rect)),
      );
      const prepared = prepareHighlightsForRender(highlights, "match-0");
      const inactiveRects = prepared
        .filter((match) => !match.isActive)
        .reduce((sum, match) => sum + match.rectangles.length, 0);
      expect(inactiveRects).toBe(900);
      // The active match keeps all of its rectangles regardless of budget.
      expect(prepared[0].rectangles).toHaveLength(10);
    });

    it("skips matches without rectangles", () => {
      const prepared = prepareHighlightsForRender(
        [result("empty", []), result("full", [rect])],
        null,
      );
      expect(prepared).toHaveLength(1);
      expect(prepared[0].id).toBe("full");
    });
  });
});
