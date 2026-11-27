// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  ERASER_HALO_COLOUR,
  ERASER_HALO_EXTRA,
  ERASER_HALO_FILLED,
  ERASER_HALO_OPACITY,
  ERASER_LOOK_CURSOR,
  ERASER_TRAIL_EDGE,
  ERASER_TRAIL_EDGE_PX,
  ERASER_TRAIL_OPACITY,
  buildEraserHalo,
  haloStrokeWidth,
  outermostElements,
  paintVisible,
  smoothTrailPath,
  trailWidths,
} from "./eraser-look";

const SVG_NS = "http://www.w3.org/2000/svg";

function identityMatrix(): DOMMatrix {
  return {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 0,
    f: 0,
    inverse() {
      return identityMatrix();
    },
    multiply(other: DOMMatrix) {
      return other;
    },
  } as unknown as DOMMatrix;
}

describe("eraser look", () => {
  it("matches Survey trail and halo constants and stroke width rule", () => {
    expect(ERASER_TRAIL_EDGE).toBe("#313131");
    expect(ERASER_TRAIL_OPACITY).toBe(0.5);
    expect(ERASER_TRAIL_EDGE_PX).toBe(2);
    expect(ERASER_HALO_COLOUR).toBe("#E6563D");
    expect(ERASER_HALO_OPACITY).toBe(0.4);
    expect(ERASER_HALO_EXTRA).toBe(3);
    expect(ERASER_HALO_FILLED).toBe(4);
    expect(haloStrokeWidth(2, true)).toBe(5);
    expect(haloStrokeWidth(0, false)).toBe(4);
    expect(haloStrokeWidth("x", true)).toBe(4);
  });

  it("defines the 42x42 SVG cursor with hotspot (9, 26) and crosshair fallback", () => {
    expect(ERASER_LOOK_CURSOR).toMatch(/^url\("data:image\/svg\+xml,/);
    expect(ERASER_LOOK_CURSOR).toMatch(/\) 9 26, crosshair$/);
    expect(decodeURIComponent(ERASER_LOOK_CURSOR)).toContain('width="42" height="42"');
    expect(decodeURIComponent(ERASER_LOOK_CURSOR)).toContain("#3E4554");
  });

  it("computes outer and inner trail widths in page units", () => {
    expect(trailWidths(10, 1)).toEqual({ outer: 20, inner: 16 });
    expect(trailWidths(10, 2)).toEqual({ outer: 20, inner: 18 });
    expect(trailWidths(1, 0.5)).toEqual({ outer: 2, inner: 0 });
  });

  it("smooths the trail path through midpoints", () => {
    expect(smoothTrailPath([])).toBe("");
    expect(smoothTrailPath([{ x: 1, y: 2 }])).toBe("M1 2L1 2");
    expect(smoothTrailPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe("M0 0L10 0");
    expect(
      smoothTrailPath([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 20, y: 0 },
      ]),
    ).toBe("M0 0Q10 10 15 5L20 0");
  });

  it("detects visible paint and filters transparent or sub-5% hit targets", () => {
    expect(paintVisible("rgb(255, 0, 0)", "1")).toBe(true);
    expect(paintVisible("rgba(0, 0, 0, 0.001)", "1")).toBe(false);
    expect(paintVisible("rgba(255, 255, 255, 0)", "1")).toBe(false);
    expect(paintVisible("none", "1")).toBe(false);
    expect(paintVisible("#ff0000", "0")).toBe(false);
    expect(paintVisible("#ff0000", "0.6")).toBe(true);
  });

  it("builds an orange-red halo group for a visible SVG mark and drops text/invisible targets", () => {
    const svg = document.createElementNS(SVG_NS, "svg");
    const overlay = document.createElementNS(SVG_NS, "svg");
    (svg as unknown as { getScreenCTM: () => DOMMatrix }).getScreenCTM = identityMatrix;
    (overlay as unknown as { getScreenCTM: () => DOMMatrix }).getScreenCTM = identityMatrix;

    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("data-annotation-id", "ann-1");

    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", "0");
    line.setAttribute("y1", "0");
    line.setAttribute("x2", "100");
    line.setAttribute("y2", "0");
    line.style.stroke = "#112233";
    line.style.strokeWidth = "2";
    line.style.strokeOpacity = "1";
    line.style.fill = "none";

    const hitTarget = document.createElementNS(SVG_NS, "line");
    hitTarget.style.stroke = "rgba(0, 0, 0, 0.001)";
    hitTarget.style.strokeWidth = "12";
    hitTarget.style.fill = "none";

    const label = document.createElementNS(SVG_NS, "text");
    label.textContent = "Note";

    group.append(line, hitTarget, label);
    svg.appendChild(group);
    document.body.append(svg, overlay);

    const halo = buildEraserHalo(group, overlay, document);
    expect(halo).not.toBeNull();
    expect(halo!.getAttribute("data-eraser-halo")).toBe("true");
    expect(halo!.getAttribute("transform")).toBe("matrix(1 0 0 1 0 0)");
    const clonedGroup = halo!.firstElementChild!;
    expect(clonedGroup.getAttribute("data-annotation-id")).toBeNull();
    expect(clonedGroup.querySelectorAll("text")).toHaveLength(0);
    const lines = clonedGroup.querySelectorAll("line");
    expect(lines).toHaveLength(1);
    expect(lines[0]!.getAttribute("stroke")).toBe(ERASER_HALO_COLOUR);
    expect(lines[0]!.getAttribute("stroke-opacity")).toBe(String(ERASER_HALO_OPACITY));
    expect(lines[0]!.getAttribute("stroke-width")).toBe("5");

    svg.remove();
    overlay.remove();
  });

  it("keeps only outermost elements", () => {
    const outer = document.createElement("div");
    const inner = document.createElement("span");
    const sibling = document.createElement("div");
    outer.appendChild(inner);
    expect(outermostElements([outer, inner, sibling])).toEqual([outer, sibling]);
  });
});
