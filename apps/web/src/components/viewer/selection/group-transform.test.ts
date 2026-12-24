import { describe, expect, it } from "vitest";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import {
  groupHandlesAllowed,
  groupNeedsUniformScale,
  groupResizeTransform,
  groupRotateTransform,
  isPointInBoxes,
  modifierMoveZone,
  transformGroup,
  transformGroupMember,
} from "./group-transform";
import { cloudSelectionFrame } from "./suite-selection-frame";

const ring = (left: number, top: number, right: number, bottom: number) => [
  { xPct: left, yPct: top },
  { xPct: right, yPct: top },
  { xPct: right, yPct: bottom },
  { xPct: left, yPct: bottom },
  { xPct: left, yPct: top },
];
const stroke = (extra: Partial<CanonicalAnnotationStroke> = {}, points = ring(0.1, 0.1, 0.2, 0.2)) =>
  ({
    points,
    geometry: { type: "centerline", segments: [points] },
    color: "#f00",
    opacity: 1,
    widthPx: 2,
    shape: { kind: "rect" },
    ...extra,
  }) as CanonicalAnnotationStroke;
const box = { left: 100, top: 100, width: 400, height: 200 };

describe("group resize (Survey useSVGInteraction.js group-resize)", () => {
  it("scales about the opposite corner, each axis freely", () => {
    const t = groupResizeTransform({
      box,
      handle: "br",
      start: { x: 500, y: 300 },
      current: { x: 300, y: 400 },
    });
    expect(t).toEqual({ kind: "resize", anchorX: 100, anchorY: 100, scaleX: 0.5, scaleY: 1.5 });
  });

  it("keeps proportions by the bigger move with Shift or a member that needs it", () => {
    const t = groupResizeTransform({
      box,
      handle: "tl",
      start: { x: 100, y: 100 },
      current: { x: 300, y: 120 },
      keepProportions: true,
    });
    expect(t.anchorX).toBe(500);
    expect(t.anchorY).toBe(300);
    expect(t.scaleX).toBeCloseTo(0.5);
    expect(t.scaleY).toBeCloseTo(0.5);
  });

  it("stretches one way from a side, both ways when proportions are kept", () => {
    const side = groupResizeTransform({ box, handle: "mr", start: { x: 500, y: 200 }, current: { x: 700, y: 50 } });
    expect([side.scaleX, side.scaleY]).toEqual([1.5, 1]);
    expect([side.anchorX, side.anchorY]).toEqual([100, 200]);
    const kept = groupResizeTransform({
      box,
      handle: "mb",
      start: { x: 300, y: 300 },
      current: { x: 300, y: 500 },
      keepProportions: true,
    });
    expect([kept.scaleX, kept.scaleY]).toEqual([2, 2]);
  });

  it("grows from the centre with Alt", () => {
    const t = groupResizeTransform({
      box,
      handle: "br",
      start: { x: 500, y: 300 },
      current: { x: 700, y: 350 },
      fromCenter: true,
    });
    expect([t.anchorX, t.anchorY]).toEqual([300, 200]);
    expect([t.scaleX, t.scaleY]).toEqual([2, 1.5]);
  });

  it("mirrors the pick when a grabber is dragged past the other side", () => {
    const t = groupResizeTransform({ box, handle: "br", start: { x: 500, y: 300 }, current: { x: -900, y: -900 } });
    expect(t.scaleX).toBe(-2.5);
    expect(t.scaleY).toBeLessThan(0);
  });

  it("keeps the whole pick's proportions for a turned mark, a picture, or text off a side", () => {
    const plain = stroke();
    expect(groupNeedsUniformScale([plain], "br")).toBe(false);
    expect(groupNeedsUniformScale([plain, stroke({ rotationDeg: 90 })], "br")).toBe(false);
    expect(groupNeedsUniformScale([plain, stroke({ rotationDeg: 30 })], "br")).toBe(true);
    expect(
      groupNeedsUniformScale([plain, stroke({ image: {} as CanonicalAnnotationStroke["image"] })], "ml"),
    ).toBe(true);
    const text = stroke({ shape: undefined, text: { kind: "text", value: "a", fontSizePx: 12 } });
    expect(groupNeedsUniformScale([plain, text], "br")).toBe(true);
    expect(groupNeedsUniformScale([plain, text], "mr")).toBe(false);
  });

  it("scales a text member's font from a corner, not from a side", () => {
    const text = stroke({ shape: undefined, text: { kind: "text", value: "a", fontSizePx: 12 } });
    const resize = { kind: "resize", anchorX: 0, anchorY: 0, scaleX: 2, scaleY: 2 } as const;
    expect(transformGroupMember(text, resize, "br", 1_000, 1_000)!.text!.fontSizePx).toBe(24);
    expect(
      transformGroupMember(text, { ...resize, scaleY: 1 }, "mr", 1_000, 1_000)!.text!.fontSizePx,
    ).toBe(12);
    // Line widths never change.
    expect(transformGroupMember(stroke(), resize, "br", 1_000, 1_000)!.widthPx).toBe(2);
  });

  it("refuses the step when any member would leave the page", () => {
    const members = [
      { id: "a", stroke: stroke() },
      { id: "b", stroke: stroke({}, ring(0.8, 0.8, 0.9, 0.9)) },
    ];
    const resize = { kind: "resize", anchorX: 0, anchorY: 0, scaleX: 1.2, scaleY: 1.2 } as const;
    expect(transformGroup(members, resize, "br", 1_000, 1_000)).toBeNull();
    const moved = transformGroup(members, { ...resize, scaleX: 1.05, scaleY: 1.05 }, "br", 1_000, 1_000)!;
    expect(moved.get("a")!.points[2]!.xPct).toBeCloseTo(0.21);
  });
});

describe("group rotate (Survey useSVGInteraction.js group-rotate)", () => {
  it("turns about the frame's centre and pulls to a quarter turn within 4 degrees", () => {
    const center = { x: 300, y: 200 };
    const start = { x: 300, y: 100 };
    const near90 = { x: 300 + 100 * Math.cos((-3 * Math.PI) / 180), y: 200 + 100 * Math.sin((-3 * Math.PI) / 180) };
    const t = groupRotateTransform({ box, start, current: near90 });
    expect(t).toMatchObject({ kind: "rotate", cx: center.x, cy: center.y });
    expect(t.angleDeg).toBe(90);
    expect(groupRotateTransform({ box, start, current: near90, free: true }).angleDeg).toBeCloseTo(87);
    const at20 = { x: 300 + 100 * Math.sin((20 * Math.PI) / 180), y: 200 - 100 * Math.cos((20 * Math.PI) / 180) };
    expect(groupRotateTransform({ box, start, current: at20, shift: true }).angleDeg).toBe(15);
  });

  it("adds the turn to every member's own turn", () => {
    const moved = transformGroup(
      [{ id: "a", stroke: stroke({ rotationDeg: 10 }, ring(0.4, 0.4, 0.5, 0.5)) }],
      { kind: "rotate", angleDeg: 30, cx: 500, cy: 500 },
      undefined,
      1_000,
      1_000,
    )!;
    expect(moved.get("a")!.rotationDeg).toBe(40);
  });
});

describe("which group grabbers show", () => {
  it("shows both on plain marks, none with a locked member or a text highlight", () => {
    expect(groupHandlesAllowed([stroke(), stroke()])).toEqual({ resize: true, rotate: true });
    expect(groupHandlesAllowed([stroke(), stroke({ locked: true })])).toEqual({ resize: false, rotate: false });
    expect(
      groupHandlesAllowed([
        stroke(),
        stroke({ textMarkup: { kind: "highlight", text: "a", quads: [] } }),
      ]),
    ).toEqual({ resize: false, rotate: false });
    expect(groupHandlesAllowed([stroke()])).toEqual({ resize: false, rotate: false });
  });

  it("hides the rotate grabber when a callout is in the pick", () => {
    expect(
      groupHandlesAllowed([stroke(), stroke({ text: { kind: "callout", value: "a", fontSizePx: 12 } })]),
    ).toEqual({ resize: true, rotate: false });
  });
});

describe("Cmd / Ctrl move zone (Survey moveModifier.js)", () => {
  it("pads one mark's box by 4 screen px and keeps its turn", () => {
    const zone = modifierMoveZone([{ left: 100, top: 100, width: 50, height: 40, angle: 30 }], 1)!;
    expect(zone).toMatchObject({ left: 96, top: 96, width: 58, height: 48, angle: 30 });
  });

  it("grows a tiny mark to 24 screen px, at the zoom in use", () => {
    const zone = modifierMoveZone([{ left: 100, top: 100, width: 2, height: 2 }], 2)!;
    expect(zone.width).toBe(48);
    expect(zone.cx).toBe(101);
  });

  it("collapses several marks to the page-axis union", () => {
    const zone = modifierMoveZone(
      [
        { left: 0, top: 0, width: 10, height: 10 },
        { left: 90, top: 40, width: 10, height: 10 },
      ],
      1,
    )!;
    expect(zone).toMatchObject({ left: -4, top: -4, width: 108, height: 58, angle: 0 });
  });

  it("tests a point against each mark's own turned box", () => {
    const boxes = [{ left: 0, top: 0, width: 100, height: 10, angle: 90 }];
    expect(isPointInBoxes({ x: 50, y: 40 }, boxes)).toBe(true);
    expect(isPointInBoxes({ x: 90, y: 5 }, boxes)).toBe(false);
  });
});

describe("cloud frame (Survey cloudSelectionChrome)", () => {
  it("wraps the crowns' hull, 1.5 stroke widths clear, outside the drawn box", () => {
    const cloud = stroke({ lineStyle: "cloud", widthPx: 4 }, ring(0.2, 0.2, 0.4, 0.4));
    const frame = cloudSelectionFrame(cloud, 1_000, 1_000, 1, { x: 300, y: 300 })!;
    expect(frame.left).toBeLessThan(200 - 6);
    expect(frame.top).toBeLessThan(200 - 6);
    expect(frame.left + frame.width).toBeGreaterThan(400 + 6);
    // Symmetric about the drawn box's centre.
    expect(frame.left + frame.width / 2).toBeCloseTo(300, 0);
    expect(cloudSelectionFrame(stroke(), 1_000, 1_000, 1, { x: 0, y: 0 })).toBeNull();
  });
});
