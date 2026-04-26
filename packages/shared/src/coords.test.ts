import { describe, expect, it } from "vitest";
import { toCanonical, fromCanonical, type PageRotation } from "./coords";

const ROTATIONS: PageRotation[] = [0, 90, 180, 270];

describe("coords helpers", () => {
  describe("rotation snapshots (4 rotations × 5 sample taps)", () => {
    const rect = { width: 800, height: 600 };
    const sampleTaps = [
      { pxX: 0, pxY: 0 },
      { pxX: 800, pxY: 0 },
      { pxX: 0, pxY: 600 },
      { pxX: 400, pxY: 300 },
      { pxX: 137, pxY: 489 },
    ];

    for (const rotation of ROTATIONS) {
      for (const tap of sampleTaps) {
        it(`rotation=${rotation} tap=(${tap.pxX},${tap.pxY}) snapshot`, () => {
          const canonical = toCanonical({
            pageIndex: 0,
            pxX: tap.pxX,
            pxY: tap.pxY,
            pageRect: rect,
            rotation,
          });
          expect(canonical).toMatchSnapshot();
        });
      }
    }
  });

  describe("round-trip property: fromCanonical ∘ toCanonical ≈ identity", () => {
    const rect = { width: 1024, height: 768 };
    for (const rotation of ROTATIONS) {
      it(`rotation=${rotation}: 200 random pins survive round-trip within 1e-4`, () => {
        for (let i = 0; i < 200; i++) {
          const original = {
            pageIndex: 0,
            xPct: Math.random(),
            yPct: Math.random(),
          };
          const px = fromCanonical({ coord: original, pageRect: rect, rotation });
          const back = toCanonical({
            pageIndex: 0,
            pxX: px.pxX,
            pxY: px.pxY,
            pageRect: rect,
            rotation,
          });
          expect(Math.abs(back.xPct - Math.round(original.xPct * 1e4) / 1e4))
            .toBeLessThanOrEqual(1e-4);
          expect(Math.abs(back.yPct - Math.round(original.yPct * 1e4) / 1e4))
            .toBeLessThanOrEqual(1e-4);
        }
      });
    }
  });

  describe("edge cases", () => {
    const rect = { width: 800, height: 600 };

    it("clamps negative tap to (0,0)", () => {
      const c = toCanonical({ pageIndex: 0, pxX: -5, pxY: -10, pageRect: rect, rotation: 0 });
      expect(c).toEqual({ pageIndex: 0, xPct: 0, yPct: 0 });
    });

    it("clamps over-bounds tap to (1,1)", () => {
      const c = toCanonical({ pageIndex: 0, pxX: 9999, pxY: 9999, pageRect: rect, rotation: 0 });
      expect(c).toEqual({ pageIndex: 0, xPct: 1, yPct: 1 });
    });

    it("rejects invalid rotation at compile time and at runtime", () => {
      expect(() =>
        // @ts-expect-error — 45 is not a PageRotation
        toCanonical({ pageIndex: 0, pxX: 0, pxY: 0, pageRect: rect, rotation: 45 }),
      ).toThrow(RangeError);
    });

    it("throws RangeError on zero-width pageRect", () => {
      expect(() =>
        toCanonical({ pageIndex: 0, pxX: 0, pxY: 0, pageRect: { width: 0, height: 600 }, rotation: 0 }),
      ).toThrow(RangeError);
    });

    it("preserves pageIndex through toCanonical", () => {
      const c = toCanonical({ pageIndex: 7, pxX: 100, pxY: 100, pageRect: rect, rotation: 0 });
      expect(c.pageIndex).toBe(7);
    });
  });
});
