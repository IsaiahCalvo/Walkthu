import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { fakePageText, fakeSidewaysText } from "./text-highlight-fixture";
import { pickTextBetween, textHighlightStroke } from "./text-highlight-tool";

const measure = (_font: string, text: string) => text.length * 6;
// Line 1 baseline is at y = 100 px, line 2 at y = 120 px (screen, down).
const px = (x: number, y: number) => ({ xPct: x / 600, yPct: y / 400 });

describe("pickTextBetween", () => {
  it("picks the words between two points on a line", () => {
    const pick = pickTextBetween(fakePageText(), px(101, 96), px(147, 96), measure)!;
    expect(pick.text).toBe("Room 201");
    expect(pick.rects).toHaveLength(1);
    const [band] = pick.rects;
    expect(band!.left * 600).toBeLessThan(101);
    expect(band!.right * 600).toBeGreaterThan(147);
    expect(band!.right * 600).toBeLessThan(160);
  });

  it("spans lines with one band each", () => {
    const pick = pickTextBetween(fakePageText(), px(130, 96), px(118, 116), measure)!;
    expect(pick.text).toBe("201 Lobby Pan");
    expect(pick.rects).toHaveLength(2);
  });

  it("picks the word under a click", () => {
    expect(pickTextBetween(fakePageText(), px(160, 96), px(160, 96), measure)!.text).toBe("Lobby");
  });

  it("says which way sideways words read (KAL-1030)", () => {
    const pick = pickTextBetween(fakeSidewaysText(), px(47, 299), px(47, 260), measure)!;
    expect(pick.text).toBe("STAIR 2");
    expect(pick.turn).toBe(270);
    const [band] = pick.rects;
    // Taller than wide, over the words.
    expect((band!.bottom - band!.top) * 400).toBeGreaterThan(40);
    expect((band!.right - band!.left) * 600).toBeLessThan(16);
    const saved = normalizeAnnotationStroke(textHighlightStroke(pick, "#0000ff", "underline"));
    expect(saved.ok && saved.value.rotationDeg).toBe(270);
    expect(pickTextBetween(fakePageText(), px(101, 96), px(147, 96), measure)).not.toHaveProperty("turn");
  });

  it("needs a press on or near the words", () => {
    expect(pickTextBetween(fakePageText(), px(400, 300), px(150, 96), measure)).toBeNull();
  });

  it("makes a mark the save check accepts", () => {
    const pick = pickTextBetween(fakePageText(), px(101, 96), px(147, 96), measure)!;
    const stroke = textHighlightStroke(pick, "#fde047");
    expect(stroke.textMarkup?.text).toBe("Room 201");
    expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
  });

  it("makes solid underline and strikeout marks", () => {
    const pick = pickTextBetween(fakePageText(), px(101, 96), px(147, 96), measure)!;
    for (const kind of ["underline", "strikeout"] as const) {
      const stroke = textHighlightStroke(pick, "#ff0000", kind);
      expect(stroke.textMarkup?.kind).toBe(kind);
      expect(stroke.opacity).toBe(1);
      expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
    }
  });
});
