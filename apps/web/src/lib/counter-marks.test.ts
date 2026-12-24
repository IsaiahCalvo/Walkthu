import { describe, expect, it } from "vitest";
import type { MarkCounter } from "@/lib/survey-tool-marks";
import {
  counterBody,
  counterBoxStroke,
  counterDrawing,
  counterFromBox,
  counterStroke,
  posedCounter,
  resizedCounter,
  withCounterNumbers,
} from "./counter-marks";

const page = { width: 600, height: 800 };
const pin = (counter: Partial<MarkCounter> = {}, at = { x: 300, y: 400 }) =>
  counterStroke({
    center: at,
    radius: 14,
    page,
    pinColor: "#ef4444",
    pinOpacity: 1,
    numberColor: "#ffffff",
    counter: { seriesId: "a", createdAt: 1, seriesStart: 1, displayNumber: 1, pointerAngle: 225, ...counter },
  });
const mark = (id: string, counter: Partial<MarkCounter>) => ({ id, stroke: pin(counter) }) as never;

describe("a Counter pin", () => {
  it("keeps its middle, size and angle on the page it was saved on", () => {
    const body = counterBody(pin().points, page)!;
    expect(body.center.x).toBeCloseTo(300);
    expect(body.center.y).toBeCloseTo(400);
    expect(body.radius).toBeCloseTo(14);
    const drawn = counterDrawing(pin({ displayNumber: 12 }), page)!;
    expect(drawn.label).toBe("12");
    // The tail's tip is one and a half radii out, up and to the left.
    expect(Math.hypot(drawn.tip.x - 300, drawn.tip.y - 400)).toBeCloseTo(21);
    expect(drawn.tip.x).toBeLessThan(300);
    expect(drawn.tip.y).toBeLessThan(400);
  });

  it("changes size round its own middle", () => {
    const body = counterBody(resizedCounter(pin(), 28, page).points, page)!;
    expect(body.radius).toBeCloseTo(28);
    expect(body.center.x).toBeCloseTo(300);
  });

  it("comes back the same from its own turned box", () => {
    const box = counterBoxStroke(pin(), page);
    expect(box.counter).toBeUndefined();
    expect(box.rotationDeg).toBeCloseTo(315);
    const back = counterFromBox(pin(), box, page);
    const body = counterBody(back.points, page)!;
    expect(body.center.x).toBeCloseTo(300);
    expect(body.center.y).toBeCloseTo(400);
    expect(body.radius).toBeCloseTo(14);
    expect(back.counter!.pointerAngle).toBeCloseTo(225);
  });

  it("stays round and no smaller than asked when one side of its box is dragged", () => {
    // Upright: the box is 28 wide and 35 tall.
    const upright = posedCounter(pin(), { center: { x: 300, y: 400 }, radius: 14, angle: 270 }, page);
    const box = counterBoxStroke(upright, page);
    const [topLeft, topRight, bottomRight, bottomLeft] = box.points;
    const wider = (by: number) => {
      const right = by / page.width;
      return {
        points: [
          topLeft!,
          { ...topRight!, xPct: topRight!.xPct + right },
          { ...bottomRight!, xPct: bottomRight!.xPct + right },
          bottomLeft!,
        ],
        rotationDeg: 0,
      };
    };
    expect(counterBody(counterFromBox(upright, wider(28), page).points, page)!.radius).toBeCloseTo(28);
    expect(counterBody(counterFromBox(upright, wider(-26), page, 4).points, page)!.radius).toBeCloseTo(4);
  });
});

describe("withCounterNumbers", () => {
  it("counts each count by the time its pins were dropped, over every page", () => {
    const numbers = (marks: Record<string, { id: string; stroke: { counter?: MarkCounter } }[]>) =>
      Object.fromEntries(Object.values(marks).flat().map(({ id, stroke }) => [id, stroke.counter?.displayNumber]));
    const marks = {
      "f:0": [mark("third", { createdAt: 30, displayNumber: 9 }), mark("other", { seriesId: "b", createdAt: 5, seriesStart: 10 })],
      "f:1": [mark("first", { createdAt: 10, displayNumber: 4 })],
    };
    expect(numbers(withCounterNumbers(marks as never))).toEqual({ first: 1, third: 2, other: 10 });
  });
});
