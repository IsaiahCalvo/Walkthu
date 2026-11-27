import { describe, expect, it } from "vitest";
import {
  SMART_INK_HOLD_MS,
  SMART_INK_STILL_PX,
  fitStroke,
  fittedPreviewPoints,
  type SmartInkPoint,
} from "./smart-ink";

const wobble = (i: number) => Math.sin(i * 1.7) * 1.5;

function lineStroke(ax: number, ay: number, bx: number, by: number, n = 40): SmartInkPoint[] {
  return Array.from({ length: n + 1 }, (_, i) => ({
    x: ax + ((bx - ax) * i) / n + wobble(i),
    y: ay + ((by - ay) * i) / n + wobble(i + 3),
  }));
}

function boxStroke(x: number, y: number, w: number, h: number, n = 20): SmartInkPoint[] {
  const pts: SmartInkPoint[] = [];
  const side = (ax: number, ay: number, bx: number, by: number) => {
    for (let i = 0; i < n; i += 1) {
      pts.push({
        x: ax + ((bx - ax) * i) / n + wobble(pts.length),
        y: ay + ((by - ay) * i) / n + wobble(pts.length + 2),
      });
    }
  };
  side(x, y, x + w, y);
  side(x + w, y, x + w, y + h);
  side(x + w, y + h, x, y + h);
  side(x, y + h, x, y + 4);
  return pts;
}

function ovalStroke(
  cx: number,
  cy: number,
  a: number,
  b: number,
  n = 80,
  sweep = 1.95,
): SmartInkPoint[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * Math.PI * sweep;
    return {
      x: cx + a * Math.cos(t) + wobble(i),
      y: cy + b * Math.sin(t) + wobble(i + 5),
    };
  });
}

describe("smart ink", () => {
  it("exports Survey timing and stillness thresholds", () => {
    expect(SMART_INK_HOLD_MS).toBe(500);
    expect(SMART_INK_STILL_PX).toBe(3);
  });

  it("turns a shaky straight stroke into a line between its ends", () => {
    const fit = fitStroke(lineStroke(100, 100, 400, 180));
    expect(fit?.kind).toBe("line");
    expect(Math.abs(fit!.start.x - 100)).toBeLessThan(3);
    expect(Math.abs(fit!.end.x - 400)).toBeLessThan(3);
  });

  it("turns a closed box into a rect and a closed loop into an ellipse", () => {
    const rect = fitStroke(boxStroke(50, 60, 200, 120));
    expect(rect?.kind).toBe("rect");
    expect(Math.abs(rect!.start.x - 50)).toBeLessThan(4);
    expect(Math.abs(rect!.end.y - 180)).toBeLessThan(4);

    const oval = fitStroke(ovalStroke(300, 300, 120, 70));
    expect(oval?.kind).toBe("ellipse");
  });

  it("keeps scribbles, ticks, open arcs, and tiny strokes as ink", () => {
    // A zigzag: long stroke, short chord.
    const zig = Array.from({ length: 30 }, (_, i) => ({
      x: 100 + i * 4,
      y: i % 2 ? 100 : 140,
    }));
    expect(fitStroke(zig)).toBeNull();

    // A check mark: two straight legs, not one line, not closed.
    const tick = [...lineStroke(0, 0, 40, 60, 10), ...lineStroke(40, 60, 140, -60, 20)];
    expect(fitStroke(tick)).toBeNull();

    // An open arc (half a circle) is neither closed nor straight.
    expect(fitStroke(ovalStroke(200, 200, 100, 100, 60, 1))).toBeNull();
    expect(fitStroke([{ x: 0, y: 0 }, { x: 5, y: 5 }])).toBeNull();
    expect(fitStroke([])).toBeNull();
    expect(fitStroke(null)).toBeNull();
  });

  it("restricts highlighter to straight lines when lineOnly is true", () => {
    expect(fitStroke(lineStroke(10, 10, 300, 10), { lineOnly: true })?.kind).toBe("line");
    expect(fitStroke(boxStroke(50, 60, 200, 120), { lineOnly: true })).toBeNull();
  });

  it("builds outline preview points for each fitted shape", () => {
    expect(
      fittedPreviewPoints({ kind: "line", start: { x: 0, y: 0 }, end: { x: 9, y: 9 } }),
    ).toHaveLength(2);
    expect(
      fittedPreviewPoints({ kind: "rect", start: { x: 0, y: 0 }, end: { x: 9, y: 9 } }),
    ).toHaveLength(5);
    const oval = fittedPreviewPoints({
      kind: "ellipse",
      start: { x: 0, y: 0 },
      end: { x: 20, y: 10 },
    })!;
    expect(oval.length).toBeGreaterThan(30);
    expect(
      oval.every((p) => p.x >= -0.01 && p.x <= 20.01 && p.y >= -0.01 && p.y <= 10.01),
    ).toBe(true);
    expect(fittedPreviewPoints(null)).toBeNull();
  });
});
