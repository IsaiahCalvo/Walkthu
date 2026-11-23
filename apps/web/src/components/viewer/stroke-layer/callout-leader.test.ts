import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { selectionBBox, transformStroke } from "../selection/stroke-selection-model";
import { strokeHitRegions } from "../selection/stroke-transform-interaction";
import {
  calloutLeaderPx,
  calloutKnee,
  calloutTip,
  defaultCalloutBoxOrigin,
  withCalloutLeader,
} from "./callout-leader";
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

  it("is picked anywhere in its box and along its leader", () => {
    const stroke = withCalloutLeader(box, { xPct: 0.2, yPct: 0.6 }, W, H);
    const regions = strokeHitRegions(stroke, W, H, 1);
    expect(regions[0]).toEqual({ index: 0, left: 500, top: 100, width: 200, height: 50, angleDeg: 0 });
    expect(regions).toHaveLength(3);
    expect(strokeHitRegions(box, W, H, 1)).toHaveLength(1);
  });

  it("puts a new box beside the tip and on the page", () => {
    expect(defaultCalloutBoxOrigin({ xPct: 0.2, yPct: 0.6 }, 0.22, 0.07, W, H)).toEqual({ xPct: 0.248, yPct: 0.418 });
    // Near the top right corner it flips left and below.
    expect(defaultCalloutBoxOrigin({ xPct: 0.95, yPct: 0.02 }, 0.22, 0.07, W, H)).toEqual({ xPct: 0.682, yPct: 0.132 });
  });
});
