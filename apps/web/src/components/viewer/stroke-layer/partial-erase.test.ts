import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { eraseStrokeGeometry, strokeGeometryPoints } from "./geometry-eraser";
import { advancePartialErase, type PartialErase } from "./partial-erase";

const page = { pageWidth: 950, pageHeight: 712, eraserRadiusPx: 10, screenToPageScale: 1 };
/** An upright pen stroke at `x`, from the top of the page's middle band to its foot. */
const upright = (id: string, x: number, over: Partial<AnnotationRecord["stroke"]> = {}): AnnotationRecord => ({
  id, walkthrough_id: "w", floor_id: "f", pageIndex: 0, kind: "pen", revision: 1, updated_at: "t",
  stroke: {
    points: Array.from({ length: 20 }, (_, i) => ({ xPct: x, yPct: 0.4 + i * 0.01 })),
    color: "#f00", opacity: 1, widthPx: 3, ...over,
  },
});
const across = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ xPct: 0.05 + (0.9 * i) / (count - 1), yPct: 0.5 }));

function swipe(annotations: AnnotationRecord[], points: ReturnType<typeof across>) {
  const state: PartialErase = new Map();
  let result = advancePartialErase(state, { ...page, annotations, points: points.slice(0, 1) });
  for (let n = 2; n <= points.length; n += 1) {
    result = advancePartialErase(state, { ...page, annotations, points: points.slice(0, n) });
  }
  return result;
}

describe("advancePartialErase", () => {
  it("cuts every stroke a long swipe crosses, on a page with hundreds of marks", () => {
    const row = Array.from({ length: 30 }, (_, i) => upright(`row-${i}`, 0.1 + i * 0.025));
    const elsewhere = Array.from({ length: 300 }, (_, i) =>
      upright(`far-${i}`, 0.1 + (i % 30) * 0.025, { points: [{ xPct: 0.1, yPct: 0.9 }, { xPct: 0.2, yPct: 0.9 }] }));
    const { preview, stuck } = swipe([...elsewhere, ...row], across(60));
    expect([...preview.keys()]).toEqual(row.map(({ id }) => id));
    expect(stuck).toBe(false);
  });

  it("takes a swipe longer than one cut can hold", () => {
    const scrub = Array.from({ length: 700 }, (_, i) => ({ xPct: 0.5 + 0.03 * Math.sin(i), yPct: 0.5 }));
    expect([...swipe([upright("mark", 0.5)], scrub).preview.keys()]).toEqual(["mark"]);
  });

  it("leaves the same ink as cutting the whole swipe at once", () => {
    const mark = upright("mark", 0.5);
    const points = across(20);
    const stepped = swipe([mark], points).preview.get("mark");
    const whole = eraseStrokeGeometry({ ...page, stroke: mark.stroke, eraserPoints: points });
    if (!stepped || stepped === "deleted" || whole.kind !== "updated") throw new Error("not cut");
    const edges = (stroke: Parameters<typeof strokeGeometryPoints>[0]) => {
      const ys = strokeGeometryPoints(stroke).map(({ yPct }) => yPct).sort((a, b) => a - b);
      return [ys[0], ys.filter((y) => y < 0.5).at(-1), ys.find((y) => y > 0.5), ys.at(-1)].map((y) => y!.toFixed(3));
    };
    expect(edges(stepped)).toEqual(edges(whole.geometry));
  });

  it("never touches locked or hidden ink, a text or a box", () => {
    const text = { kind: "text", content: "Note" } as unknown as AnnotationRecord["stroke"]["text"];
    const marks = [upright("locked", 0.3, { locked: true }), upright("hidden", 0.4, { opacity: 0 }), upright("text", 0.5, { text })];
    expect(swipe(marks, across(30)).preview.size).toBe(0);
  });

  it("starts over on a new mark that got its real id during the swipe", () => {
    const state: PartialErase = new Map();
    const points = across(40);
    advancePartialErase(state, { ...page, annotations: [upright("optimistic-1", 0.3)], points: points.slice(0, 20) });
    const { preview } = advancePartialErase(state, { ...page, annotations: [upright("1", 0.3)], points });
    expect([...preview.keys()]).toEqual(["1"]);
  });
});
