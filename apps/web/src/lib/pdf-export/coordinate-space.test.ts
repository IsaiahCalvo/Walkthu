import { describe, expect, it } from "vitest";
import {
  displayedPageBox,
  displaySizeForPage,
  normalizePageRotation,
  pctPointToPdfPoint,
  pctRectToPdfRect,
  type MediaBoxSize,
} from "./coordinate-space";

const MEDIA: MediaBoxSize = { widthPt: 200, heightPt: 400 };

describe("normalizePageRotation", () => {
  it("snaps arbitrary angles to 0/90/180/270", () => {
    expect(normalizePageRotation(0)).toBe(0);
    expect(normalizePageRotation(90)).toBe(90);
    expect(normalizePageRotation(-90)).toBe(270);
    expect(normalizePageRotation(450)).toBe(90);
    expect(normalizePageRotation(45)).toBe(0); // non-orthogonal → 0
    expect(normalizePageRotation(null)).toBe(0);
  });
});

describe("displaySizeForPage", () => {
  it("swaps width/height for 90 and 270", () => {
    expect(displaySizeForPage(MEDIA, 90)).toEqual({ widthPt: 400, heightPt: 200 });
    expect(displaySizeForPage(MEDIA, 270)).toEqual({ widthPt: 400, heightPt: 200 });
    expect(displaySizeForPage(MEDIA, 0)).toEqual({ widthPt: 200, heightPt: 400 });
  });
});

describe("displayedPageBox", () => {
  it("uses the positive CropBox/MediaBox intersection like pdf.js page.view", () => {
    expect(displayedPageBox(
      { x: 10, y: 20, width: 200, height: 400 },
      { x: 50, y: -30, width: 300, height: 300 },
    )).toEqual({ widthPt: 160, heightPt: 250, xPt: 50, yPt: 20 });
  });

  it("falls back to MediaBox when the intersection is empty", () => {
    expect(displayedPageBox(
      { x: 10, y: 20, width: 200, height: 400 },
      { x: 500, y: 500, width: 20, height: 20 },
    )).toEqual({ widthPt: 200, heightPt: 400, xPt: 10, yPt: 20 });
  });
});

describe("pctPointToPdfPoint — rotation 0", () => {
  it("Y-flips a top-left origin percent point", () => {
    expect(pctPointToPdfPoint({ xPct: 0, yPct: 0 }, MEDIA, 0)).toEqual({
      x: 0,
      y: 400,
    });
    expect(pctPointToPdfPoint({ xPct: 1, yPct: 1 }, MEDIA, 0)).toEqual({
      x: 200,
      y: 0,
    });
    expect(pctPointToPdfPoint({ xPct: 0.5, yPct: 0.5 }, MEDIA, 0)).toEqual({
      x: 100,
      y: 200,
    });
  });
});

describe("pctPointToPdfPoint — rotation compensation", () => {
  // Displayed top-left corner must land at a media-box corner, never stay at
  // media (0,0). We assert the specific mapping per orientation.
  it("maps the displayed top-left corner correctly for each rotation", () => {
    // Ground-truth values verified against pdf.js PageViewport.convertToPdfPoint
    // for a [0,0,200,400] media box (see coordinate-space.ts header).
    // 90°: displayed TL → PDF (0, 0).
    expect(pctPointToPdfPoint({ xPct: 0, yPct: 0 }, MEDIA, 90)).toEqual({
      x: 0,
      y: 0,
    });
    // 180°: displayed TL → PDF (200, 0).
    expect(pctPointToPdfPoint({ xPct: 0, yPct: 0 }, MEDIA, 180)).toEqual({
      x: 200,
      y: 0,
    });
    // 270°: displayed TL → PDF (200, 400).
    expect(pctPointToPdfPoint({ xPct: 0, yPct: 0 }, MEDIA, 270)).toEqual({
      x: 200,
      y: 400,
    });
  });

  it("keeps every rotated point inside the media box", () => {
    for (const rot of [90, 180, 270] as const) {
      for (const pt of [
        { xPct: 0, yPct: 0 },
        { xPct: 1, yPct: 0 },
        { xPct: 1, yPct: 1 },
        { xPct: 0, yPct: 1 },
        { xPct: 0.5, yPct: 0.5 },
      ]) {
        const p = pctPointToPdfPoint(pt, MEDIA, rot);
        expect(p.x).toBeGreaterThanOrEqual(-1e-9);
        expect(p.x).toBeLessThanOrEqual(200 + 1e-9);
        expect(p.y).toBeGreaterThanOrEqual(-1e-9);
        expect(p.y).toBeLessThanOrEqual(400 + 1e-9);
      }
    }
  });
});

describe("pctPointToPdfPoint — box origin (CropBox / non-zero MediaBox origin)", () => {
  // pdf.js renders against `page.view` (CropBox ∩ MediaBox). When that box's
  // lower-left is not (0,0), its origin must be added or annotations land
  // shifted off the drawing. Values verified against pdf.js
  // PageViewport.convertToPdfPoint (max err 0 across all rotations).
  const BOX: MediaBoxSize = { widthPt: 200, heightPt: 400, xPt: 50, yPt: 30 };

  it("adds the box origin under rotation 0", () => {
    // Same interior point as the origin-0 case, shifted by (xPt, yPt).
    expect(pctPointToPdfPoint({ xPct: 0.5, yPct: 0.5 }, BOX, 0)).toEqual({
      x: 100 + 50,
      y: 200 + 30,
    });
    expect(pctPointToPdfPoint({ xPct: 0, yPct: 0 }, BOX, 0)).toEqual({
      x: 0 + 50,
      y: 400 + 30,
    });
  });

  it("shifts the whole box by the origin under 90/180/270", () => {
    const zero: MediaBoxSize = { widthPt: 200, heightPt: 400 };
    for (const rot of [90, 180, 270] as const) {
      for (const pt of [
        { xPct: 0, yPct: 0 },
        { xPct: 0.3, yPct: 0.7 },
        { xPct: 1, yPct: 1 },
      ]) {
        const base = pctPointToPdfPoint(pt, zero, rot);
        const shifted = pctPointToPdfPoint(pt, BOX, rot);
        expect(shifted.x).toBeCloseTo(base.x + 50, 9);
        expect(shifted.y).toBeCloseTo(base.y + 30, 9);
      }
    }
  });

  it("defaults a missing origin to (0,0)", () => {
    const noOrigin: MediaBoxSize = { widthPt: 200, heightPt: 400 };
    expect(pctPointToPdfPoint({ xPct: 0.5, yPct: 0.5 }, noOrigin, 0)).toEqual({
      x: 100,
      y: 200,
    });
  });
});

describe("pctRectToPdfRect", () => {
  it("bounds the four mapped corners for rotation 0", () => {
    const rect = pctRectToPdfRect(
      { leftPct: 0.25, topPct: 0.25, widthPct: 0.5, heightPct: 0.25 },
      MEDIA,
      0,
    );
    expect(rect.x1).toBeCloseTo(50);
    expect(rect.x2).toBeCloseTo(150);
    expect(rect.y1).toBeCloseTo(200);
    expect(rect.y2).toBeCloseTo(300);
  });

  it("respects media aspect ratio on a 90° page", () => {
    // A 10%×10% box on a 400×200 displayed page → 40pt×20pt in display →
    // 20pt (media-x) × 40pt (media-y) after the 90° un-rotation.
    const rect = pctRectToPdfRect(
      { leftPct: 0, topPct: 0, widthPct: 0.1, heightPct: 0.1 },
      MEDIA,
      90,
    );
    expect(rect.x2 - rect.x1).toBeCloseTo(20);
    expect(rect.y2 - rect.y1).toBeCloseTo(40);
  });
});
