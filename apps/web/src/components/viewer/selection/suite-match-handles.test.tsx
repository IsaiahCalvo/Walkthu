// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AddVertexGlyph,
  addVertexHandleStyle,
  cornerHandleStyle,
  edgeHandleStyle,
  pointHandleStyle,
  rotateHandleStyle,
  secondaryHandleStyle,
  suiteHandleScale,
  suiteHitPadSize,
} from "./selection-handle-look";
import { getAdaptiveSelectionHandleSpec } from "./selection-handle-visibility";
import { StrokePointHandles, StrokeResizeHandles } from "./stroke-resize-handles";
import { suiteSelectionFrame, unionSelectionBox } from "./suite-selection-frame";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";

afterEach(cleanup);

type Style = Record<string, unknown>;
const px = (value: unknown) => parseFloat(String(value));
const suite = { suite: true } as const;
const origin = { x: 0, y: 0 };
// Total pad across one axis, CSS px: the grabber plus the reach on both sides.
const across = (style: Style, axis: "x" | "y", kind: "" | "coarse-" | "pen-") =>
  px(style[axis === "x" ? "width" : "height"]) + 2 * px(style[`--handle-hit-pad-${kind}${axis}`]);

describe("Nightly suite-match: Survey's frame grabbers", () => {
  it("draws the frame grabbers with Survey's 1px ring and outside sizes", () => {
    const corner = cornerHandleStyle(origin, 1, undefined, suite) as Style;
    expect(corner.width).toBe(12);
    expect(corner.border).toMatch(/^1px solid/);

    const pill = edgeHandleStyle(origin, "h", 1, undefined, suite) as Style;
    expect([pill.width, pill.height]).toEqual([29, 9]);
    expect(pill.borderRadius).toBe(4.5);
    expect(pill.border).toMatch(/^1px solid/);
    const tall = edgeHandleStyle(origin, "v", 1, undefined, suite) as Style;
    expect([tall.width, tall.height]).toEqual([9, 29]);

    const rotate = rotateHandleStyle(origin, 1, suite) as Style;
    expect(rotate.width).toBe(21);
    expect(rotate.border).toMatch(/^1px solid/);
  });

  it("keeps the point and bend handles at Survey's 1.5px ring", () => {
    const point = pointHandleStyle(origin, 1, undefined, suite) as Style;
    expect(point.width).toBe(12.5);
    expect(point.border).toMatch(/^1\.5px solid/);
    const bend = secondaryHandleStyle(origin, 1, undefined, suite) as Style;
    expect(bend.width).toBe(9.5);
    expect(bend.border).toMatch(/^1\.5px solid/);
  });

  it("draws Survey's \"+\": a 1px ring, r 4.125, a 1px cross 1.925px each way, no shadow", () => {
    const add = addVertexHandleStyle(origin, 1, suite) as Style;
    expect(add.width).toBeCloseTo(9.25);
    expect(add.border).toMatch(/^1px solid/);
    expect(add.boxShadow).toBeUndefined();
    const { container } = render(<AddVertexGlyph suite />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 7.25 7.25");
    const path = svg.querySelector("path")!;
    expect(path.getAttribute("stroke-width")).toBe("1");
    expect(path.getAttribute("d")).toBe("M1.7 3.625 H5.55 M3.625 1.7 V5.55");
  });

  it("scales with the handle scale given, past Walkthru's old cap of 4", () => {
    expect((cornerHandleStyle(origin, 5, undefined, suite) as Style).width).toBe(60);
    expect((cornerHandleStyle(origin, 5) as Style).width).toBe(50);
  });
});

describe("Nightly suite-match: Survey's hit pads", () => {
  it("sizes a pad by the input in use: mouse grabber + 8 (min 20), pen 32, finger 44", () => {
    expect(suiteHitPadSize("mouse", 11)).toBe(20);
    expect(suiteHitPadSize("pen", 11)).toBe(32);
    expect(suiteHitPadSize("touch", 11)).toBe(44);
    expect(suiteHitPadSize("mouse", 20)).toBe(28);
  });

  it("shrinks a pad to the gap to the next grabber, never below the grabber", () => {
    expect(suiteHitPadSize("touch", 11, 30)).toBe(30);
    expect(suiteHitPadSize("pen", 11, 30)).toBe(30);
    expect(suiteHitPadSize("mouse", 11, 30)).toBe(20);
    expect(suiteHitPadSize("touch", 11, 5)).toBe(11);
  });

  it("puts one rounded square, a quarter-side radius, round each frame grabber", () => {
    const corner = cornerHandleStyle(origin, 1, undefined, suite) as Style;
    expect(across(corner, "x", "")).toBeCloseTo(20);
    expect(across(corner, "y", "pen-")).toBeCloseTo(32);
    expect(across(corner, "x", "coarse-")).toBeCloseTo(44);
    expect(corner["--handle-hit-radius"]).toBe("5px");
    expect(corner["--handle-hit-radius-pen"]).toBe("8px");
    expect(corner["--handle-hit-radius-coarse"]).toBe("11px");

    // An edge pill shares the corners' square, narrower than the pill itself.
    const pill = edgeHandleStyle(origin, "h", 1, undefined, suite) as Style;
    expect(pill["--handle-hit-pad-x"]).toBe("-4.5px");
    expect(across(pill, "x", "")).toBeCloseTo(20);
    expect(across(pill, "y", "")).toBeCloseTo(20);
    expect(across(pill, "y", "coarse-")).toBeCloseTo(44);
  });

  it("caps the pads at the spacing it is given, in handle px, and scales them to the page", () => {
    const crowded = cornerHandleStyle(origin, 2, undefined, { suite: true, spacingPx: 15 }) as Style;
    // 15 handle px is 30 page px at a handle scale of 2.
    expect(across(crowded, "x", "coarse-")).toBeCloseTo(30);
    expect(across(crowded, "x", "")).toBeCloseTo(30);
    const rotate = rotateHandleStyle(origin, 1, { suite: true, spacingPx: 36 }) as Style;
    expect(across(rotate, "x", "")).toBeCloseTo(28);
    expect(across(rotate, "x", "coarse-")).toBeCloseTo(36);
  });

  it("gives a callout's or a polygon's grabbers a disc and a line's a square", () => {
    const disc = pointHandleStyle(origin, 1, undefined, { suite: true, pad: "round" }) as Style;
    expect(disc["--handle-hit-radius"]).toBe("10px");
    expect(disc["--handle-hit-radius-coarse"]).toBe("22px");
    const square = pointHandleStyle(origin, 1, undefined, { suite: true, spacingPx: 25 }) as Style;
    expect(square["--handle-hit-radius-coarse"]).toBe("6.25px");
    expect(across(square, "x", "coarse-")).toBeCloseTo(25);
  });

  it("leaves the old pads without a corner radius when the flag is off", () => {
    expect((cornerHandleStyle(origin, 1) as Style)["--handle-hit-radius"]).toBeUndefined();
  });
});

describe("Nightly suite-match: zoom", () => {
  it("caps the handle scale at 3 page points per screen px, as Survey", () => {
    expect(suiteHandleScale(1, 1)).toBe(1);
    // A page laid out at 25%: one point is 0.25 local px.
    expect(suiteHandleScale(1, 0.25)).toBeCloseTo(0.75);
    expect(suiteHandleScale(2, 2)).toBe(2);
    // A photo has no point size: Walkthru's own cap holds.
    expect(suiteHandleScale(5, null)).toBe(4);
  });

  it("asks for the room a phone's larger grabbers take before it shows the side pills, as Survey", () => {
    const at = (bboxHeight: number, phone: boolean) =>
      getAdaptiveSelectionHandleSpec({ bboxWidth: 120, bboxHeight, screenToLocalScale: 1, suite: true, phone }).edges;
    expect([at(46, false), at(47, false), at(47, true), at(51, true), at(52, true)]).toEqual([false, true, false, false, true]);
  });

  it("measures the rotate offset with the unclamped scale, as Survey", () => {
    const spec = (suiteOn: boolean) =>
      getAdaptiveSelectionHandleSpec({
        bboxWidth: 2_000,
        bboxHeight: 2_000,
        screenToLocalScale: 5,
        suite: suiteOn,
      });
    expect(spec(false).rotationOffset).toBe(144);
    expect(spec(true).rotationOffset).toBe(180);
  });
});

describe("Nightly suite-match: which marks get a frame", () => {
  const stroke = (patch: Partial<CanonicalAnnotationStroke>) => patch as CanonicalAnnotationStroke;

  it("draws rectangles, text boxes and callouts border flush with no frame", () => {
    for (const mark of [
      stroke({ shape: { kind: "rect" } }),
      stroke({ text: { kind: "text", value: "a", fontSizePx: 12 } }),
      stroke({ text: { kind: "callout", value: "a", fontSizePx: 12 } }),
    ]) {
      expect(suiteSelectionFrame(mark)).toEqual({ edgeOnly: true, padPt: 0, frame: false });
    }
  });

  it("measures an ellipse at its stroke centre, framed 2 points clear", () => {
    expect(suiteSelectionFrame(stroke({ shape: { kind: "ellipse" } }))).toEqual({
      edgeOnly: true,
      padPt: 2,
      frame: true,
    });
  });

  it("frames a pen stroke and a clouded rectangle on their ink, 2 points clear", () => {
    const framed = { edgeOnly: false, padPt: 2, frame: true };
    expect(suiteSelectionFrame(stroke({}))).toEqual(framed);
    expect(suiteSelectionFrame(stroke({ shape: { kind: "rect" }, lineStyle: "cloud" }))).toEqual(framed);
  });

  it("frames a text highlight round its words, as Survey does a highlight with no range model", () => {
    expect(
      suiteSelectionFrame(stroke({ textMarkup: { kind: "highlight" } as CanonicalAnnotationStroke["textMarkup"] })),
    ).toEqual({ edgeOnly: true, padPt: 2, frame: true });
  });

  it("puts one box round every picked mark, turned marks included", () => {
    const ring = (left: number, top: number, right: number, bottom: number) => [
      { xPct: left, yPct: top },
      { xPct: right, yPct: top },
      { xPct: right, yPct: bottom },
      { xPct: left, yPct: bottom },
      { xPct: left, yPct: top },
    ];
    const rect = (points: ReturnType<typeof ring>, rotationDeg?: number) =>
      ({
        points,
        geometry: { type: "centerline", segments: [points] },
        color: "#f00",
        opacity: 1,
        widthPx: 4,
        shape: { kind: "rect" },
        ...(rotationDeg ? { rotationDeg } : {}),
      }) as CanonicalAnnotationStroke;
    const box = unionSelectionBox([rect(ring(0.1, 0.1, 0.2, 0.2)), rect(ring(0.5, 0.4, 0.6, 0.5))], 1_000, 1_000)!;
    // Rectangles measure their geometry: no half stroke width.
    expect(box).toEqual({ left: 100, top: 100, width: 500, height: 400 });
    const turned = unionSelectionBox([rect(ring(0.1, 0.1, 0.2, 0.2), 45)], 1_000, 1_000)!;
    // The ring is stored already turned; its own box unturns it first.
    expect(turned.width).toBeGreaterThan(99);
  });
});

describe("Nightly suite-match: grabber components", () => {
  const noop = vi.fn();
  const events = { onPointerMove: noop, onPointerUp: noop, onPointerCancel: noop };

  it("marks frame grabbers for the hover grow and hides them while the mark is held", () => {
    const { container, rerender } = render(
      <StrokeResizeHandles
        box={{ left: 0, top: 0, width: 200, height: 100 }}
        scale={1}
        angle={0}
        corners={["tl", "tr", "bl", "br"]}
        edges
        look={{ suite: true }}
        onStart={noop}
        {...events}
      />,
    );
    const tl = container.querySelector<HTMLButtonElement>('[data-selection-handle="tl"]')!;
    expect(tl.hasAttribute("data-suite-handle")).toBe(true);
    expect(tl.style.width).toBe("12px");
    expect(tl.style.opacity).toBe("");
    rerender(
      <StrokeResizeHandles
        box={{ left: 0, top: 0, width: 200, height: 100 }}
        scale={1}
        angle={0}
        corners={["tl", "tr", "bl", "br"]}
        edges
        look={{ suite: true }}
        hidden
        onStart={noop}
        {...events}
      />,
    );
    // Still mounted (pointer capture), just out of sight.
    expect(container.querySelector<HTMLButtonElement>('[data-selection-handle="tl"]')!.style.opacity).toBe("0");
  });

  it("gives a callout's grabbers disc pads and no hover grow", () => {
    const { container } = render(
      <StrokePointHandles
        kind="callout"
        points={[origin, { x: 50, y: 50 }]}
        scale={1}
        look={{ suite: true }}
        onStart={noop}
        {...events}
      />,
    );
    const tip = container.querySelector<HTMLButtonElement>('[data-selection-handle="tip"]')!;
    expect(tip.hasAttribute("data-suite-handle")).toBe(false);
    expect(tip.style.getPropertyValue("--handle-hit-radius-coarse")).toBe("22px");
  });
});
