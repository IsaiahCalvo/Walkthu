import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { SquareGate } from "@/vendor/survey-viewer/src/utils/squareSnap.js";
import { settleSquareResize, settlesSquare } from "./square-resize";
import type { StrokeTransform } from "./stroke-selection-model";
import type { ResizeHandle, TransformSession } from "./stroke-transform-interaction";

const stroke = (extra: object) => ({ points: [], color: "#000", opacity: 1, widthPx: 2, ...extra }) as unknown as AnnotationStroke;
const session = (width: number, height: number, handle: ResizeHandle): TransformSession => ({
  annotationId: "a",
  initialStroke: stroke({ shape: { kind: "rect" } }),
  start: { x: 0, y: 0 },
  bbox: { left: 100, top: 100, width, height } as TransformSession["bbox"],
  mode: "resize",
  handle,
  pointerId: 1,
});
const resize = (anchorX: number, anchorY: number, scaleX: number, scaleY: number, frameAngle?: number) =>
  ({ kind: "resize", anchorX, anchorY, scaleX, scaleY, frameAngle }) as Extract<StrokeTransform, { kind: "resize" }>;
const page = { pageWidth: 1000, pageHeight: 1000, unitsPerPx: 1, coarse: false, heldX: false, heldY: false };

describe("square snap on a resize (KAL-1061)", () => {
  it("settles on the longer side, draws the line, and lets go past the reach", () => {
    const gate: { current: SquareGate | null } = { current: null };
    const s = session(200, 120, "br");
    const near = settleSquareResize(s, resize(100, 100, 1, 194 / 120), gate, page);
    expect(near.transform.scaleY * 120).toBeCloseTo(200);
    expect(near.square).toEqual({ x1: 100, y1: 100, x2: 300, y2: 300 });
    const past = settleSquareResize(s, resize(100, 100, 1, 215 / 120), gate, page);
    expect(past.transform.scaleY * 120).toBeCloseTo(215);
    expect(past.square).toBeNull();
  });

  it("keeps a flipped shape flipped, from the corner that holds still", () => {
    const near = settleSquareResize(session(200, 120, "br"), resize(100, 100, -0.4, -78 / 120), { current: null }, page);
    expect(near.transform.scaleX * 200).toBeCloseTo(-80);
    expect(near.transform.scaleY * 120).toBeCloseTo(-80);
  });

  it("leaves a side that lines up with another mark where it is", () => {
    const held = settleSquareResize(session(200, 120, "br"), resize(100, 100, 1, 194 / 120), { current: null }, { ...page, heldX: true, heldY: true });
    expect(held.transform.scaleY * 120).toBeCloseTo(194);
    expect(held.square).toBeNull();
  });

  it("a side grabber settles its own side on the other", () => {
    const side = settleSquareResize(session(200, 120, "mb"), resize(200, 100, 1, 206 / 120), { current: null }, page);
    expect(side.transform.scaleX).toBe(1);
    expect(side.transform.scaleY * 120).toBeCloseTo(200);
  });

  it("turns the line with a turned shape", () => {
    // A quarter turn about the middle (200, 160): the still corner is (260, 60).
    const turned = settleSquareResize(session(200, 120, "br"), resize(260, 60, 1, 194 / 120, 90), { current: null }, page);
    expect(turned.transform.scaleY * 120).toBeCloseTo(200);
    expect(turned.square!.x1).toBeCloseTo(260);
    expect(turned.square!.y1).toBeCloseTo(60);
    expect(turned.square!.x2).toBeCloseTo(60);
    expect(turned.square!.y2).toBeCloseTo(260);
  });

  it("only takes a Rectangle or an Ellipse", () => {
    expect(settlesSquare(stroke({ shape: { kind: "ellipse" } }))).toBe(true);
    expect(settlesSquare(stroke({ shape: { kind: "line" } }))).toBe(false);
    expect(settlesSquare(stroke({}))).toBe(false);
  });
});
