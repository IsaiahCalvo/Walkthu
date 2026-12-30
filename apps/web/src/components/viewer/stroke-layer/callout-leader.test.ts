import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { selectionBBox, transformStroke } from "../selection/stroke-selection-model";
import { strokeHitPaths } from "../selection/stroke-hit-paths";
import {
  calloutKneeAfter,
  calloutLeaderPx,
  calloutKnee,
  calloutTip,
  withCalloutLeader,
  withNewCalloutLeader,
} from "./callout-leader";
import { withFittedTextBoxHeight } from "./text-box-layout";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";

const W = 1000;
const H = 500;
const ring = [
  { xPct: 0.5, yPct: 0.2 },
  { xPct: 0.7, yPct: 0.2 },
  { xPct: 0.7, yPct: 0.3 },
  { xPct: 0.5, yPct: 0.3 },
  { xPct: 0.5, yPct: 0.2 },
];
const box: CanonicalAnnotationStroke = {
  points: ring,
  geometry: { type: "centerline", segments: [ring] },
  color: "#e11d48",
  opacity: 1,
  widthPx: 1,
  text: { kind: "callout", value: "Panel here", fontSizePx: 14 },
};

describe("callout leader", () => {
  it("runs from the tip to the nearer side of the box with a level landing", () => {
    const [tip, knee, anchor] = calloutLeaderPx({ left: 500, top: 100, right: 700, bottom: 150 }, { x: 300, y: 300 });
    expect(tip).toEqual({ x: 300, y: 300 });
    expect(anchor).toEqual({ x: 500, y: 125 });
    expect(knee).toEqual({ x: 486, y: 125 });
    const right = calloutLeaderPx({ left: 500, top: 100, right: 700, bottom: 150 }, { x: 900, y: 50 });
    expect(right[2]).toEqual({ x: 700, y: 125 });
    expect(right[1]).toEqual({ x: 714, y: 125 });
  });

  it("is stored as the second segment and passes the save check", () => {
    const stroke = withCalloutLeader(box, { xPct: 0.2, yPct: 0.6 }, W, H);
    expect(stroke.points).toEqual(ring);
    expect(stroke.geometry?.type === "centerline" && stroke.geometry.segments[1]).toEqual([
      { xPct: 0.2, yPct: 0.6 },
      { xPct: 0.486, yPct: 0.25 },
      { xPct: 0.5, yPct: 0.25 },
    ]);
    expect(calloutTip(stroke)).toEqual({ xPct: 0.2, yPct: 0.6 });
    expect(calloutTip(box)).toBeNull();
    expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
    // Only callouts carry a leader.
    expect(normalizeAnnotationStroke({ ...stroke, text: { ...box.text!, kind: "text" } }).ok).toBe(false);
  });

  it("keeps pointing at its spot when the box moves or resizes", () => {
    const stroke = withCalloutLeader(box, { xPct: 0.2, yPct: 0.6 }, W, H);
    const moved = transformStroke(stroke, { kind: "move", dx: 100, dy: 50 }, W, H)!;
    expect(moved.points[0]).toEqual({ xPct: 0.6, yPct: 0.3 });
    expect(calloutTip(moved)).toEqual({ xPct: 0.2, yPct: 0.6 });
    const resized = transformStroke(
      stroke,
      { kind: "resize", anchorX: 500, anchorY: 100, scaleX: 2, scaleY: 2 },
      W,
      H,
    )!;
    expect(resized.points[2]).toEqual({ xPct: 0.9, yPct: 0.4 });
    expect(calloutTip(resized)).toEqual({ xPct: 0.2, yPct: 0.6 });
    // Handles frame the box only.
    expect(selectionBBox(stroke, W, H, 1)).toEqual({ left: 499.5, top: 99.5, width: 201, height: 51 });
  });

  it("moves the knee above the text without moving the tip and keeps it when the tip moves", () => {
    const tip = { xPct: 0.2, yPct: 0.1 };
    const knee = { xPct: 0.53, yPct: 0.08 };
    const bent = withCalloutLeader(box, tip, W, H, knee);
    expect(calloutKnee(bent)).toEqual(knee);
    expect(calloutTip(bent)).toEqual(tip);
    const moved = withCalloutLeader(bent, { xPct: 0.4, yPct: 0.01 }, W, H);
    expect(calloutKnee(moved)).toEqual(knee);
    expect(normalizeAnnotationStroke(moved).ok).toBe(true);
  });

  // A leg of 18 pt is 24 page px: 0.024 across, 0.048 down.
  const bendOf = (stroke: CanonicalAnnotationStroke) => calloutKnee(stroke)!;

  it("leaves a new callout's box straight, from the middle of the side that faces the tip", () => {
    const from = (xPct: number, yPct: number) => {
      const knee = bendOf(withNewCalloutLeader(box, { xPct, yPct }, W, H));
      return [knee.xPct, knee.yPct].map((n) => Math.round(n * 1000) / 1000);
    };
    expect(from(0.2, 0.3)).toEqual([0.476, 0.25]);
    expect(from(0.95, 0.3)).toEqual([0.724, 0.25]);
    expect(from(0.55, 0.9)).toEqual([0.6, 0.348]);
    expect(from(0.55, 0.02)).toEqual([0.6, 0.152]);
  });

  it("takes that bend along as the box and the tip move, and as the box fits its words", () => {
    const stroke = withNewCalloutLeader(box, { xPct: 0.2, yPct: 0.3 }, W, H);
    const moved = transformStroke(stroke, { kind: "move", dx: 100, dy: 50 }, W, H)!;
    expect(bendOf(moved).xPct).toBeCloseTo(0.576, 5);
    expect(bendOf(moved).yPct).toBeCloseTo(0.35, 5);
    // Round to the other side: the leg leaves by that side.
    const over = calloutKneeAfter(stroke, ring, { xPct: 0.95, yPct: 0.3 }, W, H)!;
    expect(over.xPct).toBeCloseTo(0.724, 5);
    const grown = withFittedTextBoxHeight(stroke, W, H, { value: Array(6).fill("Panel").join("\n") });
    const bottom = grown.points[2]!.yPct;
    expect(bottom).toBeGreaterThan(0.3);
    expect(bendOf(grown).yPct).toBeCloseTo((0.2 + bottom) / 2, 4);
  });

  it("leaves a bend a person placed, or an older callout's, where it is", () => {
    const knee = { xPct: 0.4, yPct: 0.5 };
    const stroke = withCalloutLeader(box, { xPct: 0.2, yPct: 0.6 }, W, H, knee);
    expect(bendOf(transformStroke(stroke, { kind: "move", dx: 100, dy: 50 }, W, H)!)).toEqual(knee);
    expect(calloutKneeAfter(stroke, ring, { xPct: 0.1, yPct: 0.1 }, W, H)).toEqual(knee);
  });

  it("is picked anywhere in its box and along its leader", () => {
    const stroke = withCalloutLeader(box, { xPct: 0.2, yPct: 0.6 }, W, H);
    const regions = strokeHitPaths(stroke, W, H, 1);
    expect(regions[0]).toMatchObject({ fill: "nonzero", bounds: { left: 500, top: 100, right: 700, bottom: 150 } });
    expect(regions).toHaveLength(3);
    expect(strokeHitPaths(box, W, H, 1)).toHaveLength(1);
  });
});
