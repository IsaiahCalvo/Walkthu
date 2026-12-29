// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GRAB_HANDLE_CURSOR,
  ROTATE_HANDLE_CURSOR,
  resizeHandleCursor,
} from "./handle-cursors";
import {
  findHoveredTextMarkupId,
  MarkHoverGlow,
} from "./mark-hover-glow";
import {
  clampHandleScale,
  MAX_HANDLE_INVERSE_SCALE,
  rotateHandleStyle,
} from "./selection-handle-look";
import {
  StrokePointHandles,
  StrokeResizeHandles,
} from "./stroke-resize-handles";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";

afterEach(cleanup);

function quad(left: number, top: number, right: number, bottom: number) {
  return [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
  ] as const;
}

describe("Walkthru selection handle parity with Survey", () => {
  it("computes angle-aware double-arrow SVG cursors for resize handles and pointer for rotate", () => {
    expect(resizeHandleCursor("tl", 0)).toContain("data:image/svg+xml");
    expect(resizeHandleCursor("tl", 0)).toContain("nwse-resize");
    expect(resizeHandleCursor("mt", 0)).toContain("ns-resize");
    expect(resizeHandleCursor("mt", 90)).toContain("ew-resize");
    expect(resizeHandleCursor("mt", 30)).toContain("rotate(120%2015%2015)");
    expect(resizeHandleCursor("resize-se", 0)).toContain("nwse-resize");
    expect(resizeHandleCursor("rotate", 45)).toBe(ROTATE_HANDLE_CURSOR);
    expect(resizeHandleCursor("mtr", 45)).toBe("pointer");
  });

  it("applies Survey cursors, sizes, scale clamping, and hit-pad classes to resize and point handles", () => {
    const noop = vi.fn();
    const { container } = render(
      <div>
        <StrokeResizeHandles
          box={{ left: 100, top: 100, width: 200, height: 120 }}
          scale={1}
          angle={30}
          corners={["tl", "tr", "bl", "br"]}
          edges
          onStart={noop}
          onPointerMove={noop}
          onPointerUp={noop}
          onPointerCancel={noop}
        />
        <StrokePointHandles
          kind="line"
          points={[
            { x: 10, y: 10 },
            { x: 110, y: 10 },
            { x: 60, y: 25 },
          ]}
          scale={1}
          onStart={noop}
          onPointerMove={noop}
          onPointerUp={noop}
          onPointerCancel={noop}
        />
      </div>,
    );

    const tl = container.querySelector<HTMLButtonElement>('[data-selection-handle="tl"]')!;
    const mt = container.querySelector<HTMLButtonElement>('[data-selection-handle="mt"]')!;
    const p1 = container.querySelector<HTMLButtonElement>('[data-selection-handle="p1"]')!;
    const mid = container.querySelector<HTMLButtonElement>('[data-selection-handle="midpoint"]')!;

    expect(tl.className).toContain("selection-handle-hit");
    expect(tl.style.width).toBe("12.5px");
    expect(tl.style.height).toBe("12.5px");
    expect(tl.style.borderWidth).toBe("1.5px");
    expect(tl.style.cursor).toContain("data:image/svg+xml");

    expect(mt.className).toContain("selection-handle-hit");
    expect(mt.style.width).toBe("29.5px");
    expect(mt.style.height).toBe("9.5px");
    expect(mt.style.borderWidth).toBe("1.5px");
    expect(mt.style.borderRadius).toBe("4.75px");
    expect(mt.style.cursor).toContain("data:image/svg+xml");

    expect(p1.style.width).toBe("12.5px");
    expect(p1.style.borderWidth).toBe("1.5px");
    expect(p1.style.cursor).toBe(GRAB_HANDLE_CURSOR);
    expect(mid.style.width).toBe("9.5px");
    expect(mid.style.height).toBe("9.5px");
    expect(mid.style.borderWidth).toBe("1.5px");
    expect(mid.style.cursor).toBe(GRAB_HANDLE_CURSOR);

    expect(clampHandleScale(10)).toBe(MAX_HANDLE_INVERSE_SCALE);
    expect(rotateHandleStyle({ x: 50, y: 50 }, 1).cursor).toBe(ROTATE_HANDLE_CURSOR);
    // The same again as a variable, for Pan's own hand (markup-chrome.css).
    expect(tl.style.getPropertyValue("--handle-cursor")).toBe(tl.style.cursor);
    expect(p1.style.getPropertyValue("--handle-cursor")).toBe(GRAB_HANDLE_CURSOR);
  });

  it("exposes all 8 handles with outward-pushed dot fallback on thin revision clouds", () => {
    const noop = vi.fn();
    const { container } = render(
      <StrokeResizeHandles
        box={{ left: 50, top: 50, width: 120, height: 18 }}
        scale={1}
        angle={0}
        corners={["tl", "tr", "bl", "br"]}
        edges
        edgeHandleShape="dot"
        edgeDotOutset={{ x: 10, y: 0 }}
        onStart={noop}
        onPointerMove={noop}
        onPointerUp={noop}
        onPointerCancel={noop}
      />,
    );
    const mt = container.querySelector<HTMLButtonElement>('[data-selection-handle="mt"]')!;
    const ml = container.querySelector<HTMLButtonElement>('[data-selection-handle="ml"]')!;
    expect(mt.getAttribute("data-edge-handle-shape")).toBe("dot");
    expect(mt.style.width).toBe("12.5px");
    expect(mt.style.height).toBe("12.5px");
    // ml pushed outward left by edgeDotOutset.x = 10 -> x = 40 -> left = 40 - 6.25 = 33.75px
    expect(ml.style.left).toBe("33.75px");
  });
});

describe("Walkthru text-markup hover glow & Text Selection hit-testing", () => {
  const makeTextMarkupStroke = (
    kind: "highlight" | "underline" | "strikeout" | "squiggly",
    quads = [quad(0.1, 0.2, 0.4, 0.23), quad(0.1, 0.26, 0.3, 0.29)],
  ): CanonicalAnnotationStroke =>
    ({
      points: [],
      color: "#fff340",
      opacity: 0.4,
      widthPx: 2,
      textMarkup: { kind, quads: quads.map((q) => [...q]) },
    }) as unknown as CanonicalAnnotationStroke;

  it("renders Survey-exact per-quad outlines for highlight and per-line/squiggle strokes for underline, strikeout, and squiggly", () => {
    for (const kind of ["highlight", "underline", "strikeout", "squiggly"] as const) {
      const { container, unmount } = render(
        <svg>
          <MarkHoverGlow
            stroke={makeTextMarkupStroke(kind)}
            pageWidth={1000}
            pageHeight={1000}
            screenToLocal={1}
          />
        </svg>,
      );
      const glow = container.querySelector(`[data-hover-glow="text-markup-${kind}"]`);
      expect(glow).toBeTruthy();
      // One run a line of words: closed round a highlight, open along a line.
      const d = glow!.querySelector("path")!.getAttribute("d")!;
      expect(d.match(/M /g)).toHaveLength(2);
      expect(d.match(/ Z/g) ?? []).toHaveLength(kind === "highlight" ? 2 : 0);
      unmount();
    }
  });

  it("hit-tests exact text-markup quads without falsely triggering in empty space between lines", () => {
    const annotations = [
      { id: "hl-1", stroke: makeTextMarkupStroke("highlight") },
      {
        id: "ul-1",
        stroke: makeTextMarkupStroke("underline", [quad(0.5, 0.4, 0.7, 0.42)]),
      },
      {
        id: "st-1",
        stroke: makeTextMarkupStroke("strikeout", [quad(0.5, 0.5, 0.7, 0.52)]),
      },
      {
        id: "sq-1",
        stroke: makeTextMarkupStroke("squiggly", [quad(0.5, 0.6, 0.7, 0.62)]),
      },
    ];

    expect(
      findHoveredTextMarkupId({
        annotations,
        u: 0.2,
        v: 0.215,
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBe("hl-1");
    expect(
      findHoveredTextMarkupId({
        annotations,
        u: 0.2,
        v: 0.275,
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBe("hl-1");
    // Empty whitespace to the right of the shorter second line (inside fat bbox, outside quad!)
    expect(
      findHoveredTextMarkupId({
        annotations,
        u: 0.36,
        v: 0.275,
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBeNull();
    // Underline, strikeout, squiggly all hit cleanly
    expect(
      findHoveredTextMarkupId({
        annotations,
        u: 0.6,
        v: 0.41,
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBe("ul-1");
    expect(
      findHoveredTextMarkupId({
        annotations,
        u: 0.6,
        v: 0.51,
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBe("st-1");
    expect(
      findHoveredTextMarkupId({
        annotations,
        u: 0.6,
        v: 0.61,
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBe("sq-1");
  });
});

describe("the glow over an arrow", () => {
  it("covers its head as well as its line, as in Survey", () => {
    const { container } = render(
      <svg>
        <MarkHoverGlow
          stroke={{
            points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.1 }],
            color: "#ff0000",
            opacity: 1,
            widthPx: 2,
            shape: { kind: "arrow", arrowheadStyle: "vShape" },
          } as CanonicalAnnotationStroke}
          pageWidth={1000}
          pageHeight={1000}
          screenToLocal={1}
        />
      </svg>,
    );
    expect(container.querySelectorAll('[data-mark-hover-glow] polyline')).toHaveLength(1);
    expect(container.querySelectorAll('[data-hover-glow="arrowhead"]').length).toBeGreaterThan(0);
  });
});
