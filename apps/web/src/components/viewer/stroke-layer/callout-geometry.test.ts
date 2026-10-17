import { describe, expect, it } from "vitest";
import { calloutFromDrag, calloutLeader, calloutSegments, updateCalloutPart } from "./callout-geometry";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";

function callout(): AnnotationStroke {
  const placement = calloutFromDrag({ xPct: .2, yPct: .2 }, { xPct: .5, yPct: .4 }, 1000, 1000);
  const segments = calloutSegments(placement.box, placement.leader, 1000, 1000);
  return { points: segments[0]!, geometry: { type: "centerline", segments }, color: "#000000", opacity: 1, widthPx: 2,
    text: { kind: "callout", value: "Inspect this wall", fontSizePx: 14, format: { bold: true, textAlign: "center", fontFamily: "Arial", arrowheadStyle: "solidTriangle" } } };
}

describe("Survey callout geometry and storage", () => {
  it("keeps the creation box clear of the arrow and positions the knee in its direction", () => {
    const placement = calloutFromDrag({ xPct: .4, yPct: .4 }, { xPct: .4, yPct: .4 }, 1000, 1000);
    const { box, leader } = placement;
    expect(400 < box.x || 400 > box.x + box.width || 400 < box.y || 400 > box.y + box.height).toBe(true);
    expect(Math.hypot((leader.knee.xPct - .4) * 1000, (leader.knee.yPct - .4) * 1000)).toBeCloseTo(40);
  });
  it("moves the textbox without moving the arrow, and the arrow without moving the box", () => {
    const stroke = callout();
    const movedBox = updateCalloutPart(stroke, "box", { xPct: .6, yPct: .6 }, 1000, 1000)!;
    expect(calloutLeader(movedBox)?.tip).toEqual(calloutLeader(stroke)?.tip);
    expect(movedBox.points[0]).toEqual({ xPct: .6, yPct: .6 });
    const movedTip = updateCalloutPart(stroke, "tip", { xPct: .1, yPct: .1 }, 1000, 1000)!;
    expect(movedTip.points).toEqual(stroke.points);
    expect(calloutLeader(movedTip)?.tip).toEqual({ xPct: .1, yPct: .1 });
  });
  it("accepts a callout leader and formatting but rejects invalid style and text leaders", () => {
    const stroke = callout();
    expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
    expect(normalizeAnnotationStroke({ ...stroke, text: { ...stroke.text, kind: "text" } }).ok).toBe(false);
    expect(normalizeAnnotationStroke({ ...stroke, text: { ...stroke.text, format: { bold: "yes" } } }).ok).toBe(false);
  });
});
