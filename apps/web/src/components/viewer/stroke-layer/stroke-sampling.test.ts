import { describe, expect, it } from "vitest";
import { penWidthFactors } from "@/lib/markup-geometry/pen-width";
import {
  COMPACT_DISTANCE_PX,
  MAX_STROKE_POINTS,
  compactLiveStroke,
  compactStrokeIndexes,
  pointerSamples,
  sampleStrokePoints,
  type PointerSample,
} from "./stroke-sampling";

const sample = (x: number, y: number, t = 1): PointerSample => ({
  clientX: x,
  clientY: y,
  timeStamp: t,
  pressure: 0.5,
  pointerType: "pen",
});

const toPercent = (x: number, y: number) => ({ xPct: x / 100, yPct: y / 100 });

describe("pointerSamples", () => {
  it("returns every coalesced sample when the browser gives them", () => {
    const coalesced = [sample(1, 1), sample(2, 2), sample(3, 3)];
    const event = { ...sample(3, 3), getCoalescedEvents: () => coalesced };
    expect(pointerSamples(event)).toEqual(coalesced);
  });

  it("falls back to the event when there are none or the call throws", () => {
    const empty = { ...sample(5, 5), getCoalescedEvents: () => [] };
    expect(pointerSamples(empty)).toEqual([empty]);
    const throws = {
      ...sample(6, 6),
      getCoalescedEvents: () => {
        throw new Error("no");
      },
    };
    expect(pointerSamples(throws)).toEqual([throws]);
    const plain = sample(7, 7);
    expect(pointerSamples(plain)).toEqual([plain]);
  });
});

describe("sampleStrokePoints", () => {
  it("keeps every sample far enough apart, in order", () => {
    const { points, penSamples } = sampleStrokePoints(
      [sample(10, 10, 1), sample(11, 10, 2), sample(12, 11, 3)],
      toPercent,
      undefined,
      100,
      100,
      true,
    );
    expect(points).toEqual([
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.11, yPct: 0.1 },
      { xPct: 0.12, yPct: 0.11 },
    ]);
    expect(penSamples.map((s) => s.t)).toEqual([1, 2, 3]);
  });

  it("keeps coalesced pressure and tilt and uses both for Pro ink width", () => {
    const first = { ...sample(5, 5), pressure: 0.05, tiltX: 0, tiltY: 0 };
    const second = { ...sample(25, 5), pressure: 0.6, tiltX: 36, tiltY: 48 };
    const events = pointerSamples({ ...second, getCoalescedEvents: () => [first, second] });
    const { penSamples } = sampleStrokePoints(events, toPercent, undefined, 100, 100, true);
    expect(penSamples).toEqual([
      { t: 1, k: "pen", p: 0.05, tiltX: 0, tiltY: 0 },
      { t: 1, k: "pen", p: 0.6, tiltX: 36, tiltY: 48 },
    ]);
    expect(penWidthFactors(penSamples.map((input, index) => ({ ...input, x: index * 20, y: 0 })), "pro"))
      .toEqual([0.5, 1.15]);
  });

  it("drops samples under 0.2 page px from the last kept point", () => {
    const { points } = sampleStrokePoints(
      [sample(10.1, 10), sample(10.15, 10), sample(10.5, 10)],
      toPercent,
      { xPct: 0.1, yPct: 0.1 },
      100,
      100,
      false,
    );
    expect(points).toEqual([{ xPct: 0.105, yPct: 0.1 }]);
  });

  it("skips samples the page can't place and adds no pen samples when off", () => {
    const { points, penSamples } = sampleStrokePoints(
      [sample(1, 1), sample(50, 50)],
      (x, y) => (x < 10 ? null : toPercent(x, y)),
      undefined,
      100,
      100,
      false,
    );
    expect(points).toEqual([{ xPct: 0.5, yPct: 0.5 }]);
    expect(penSamples).toEqual([]);
  });
});

describe("compactStrokeIndexes", () => {
  it("keeps the ends and drops points closer than the compact distance", () => {
    const step = COMPACT_DISTANCE_PX / 2 / 100;
    const points = Array.from({ length: 9 }, (_, i) => ({ xPct: i * step, yPct: 0 }));
    const keep = compactStrokeIndexes(points, 100, 100);
    expect(keep[0]).toBe(0);
    expect(keep[keep.length - 1]).toBe(8);
    expect(keep).toEqual([0, 2, 4, 6, 8]);
  });

  it("thins a very long stroke to the save limit", () => {
    const points = Array.from({ length: MAX_STROKE_POINTS * 2 }, (_, i) => ({
      xPct: i / 1000,
      yPct: 0,
    }));
    const keep = compactStrokeIndexes(points, 1000, 1000);
    expect(keep.length).toBe(MAX_STROKE_POINTS);
    expect(keep[0]).toBe(0);
    expect(keep[keep.length - 1]).toBe(points.length - 1);
  });

  it("keeps pen samples lined up with the points that stay", () => {
    const stroke = {
      points: [
        { xPct: 0, yPct: 0 },
        { xPct: 0.0001, yPct: 0 },
        { xPct: 0.5, yPct: 0 },
      ],
      penSamples: [{ t: 1 }, { t: 2 }, { t: 3 }],
    };
    const out = compactLiveStroke(stroke, 100, 100);
    expect(out.points).toEqual([stroke.points[0], stroke.points[2]]);
    expect(out.penSamples).toEqual([{ t: 1 }, { t: 3 }]);
    const four = {
      points: [...stroke.points, { xPct: 0.5001, yPct: 0 }],
      penSamples: [...stroke.penSamples, { t: 4 }],
    };
    const compacted = compactLiveStroke(four, 100, 100);
    expect(compacted.points).toEqual([four.points[0], four.points[2], four.points[3]]);
    expect(compacted.penSamples).toEqual([{ t: 1 }, { t: 3 }, { t: 4 }]);
  });
});
