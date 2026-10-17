import { describe, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { refitTextStroke } from "./refit-text-stroke";
import { textBoxPoints, textBoxFromStroke } from "./text-box-geometry";
import {
  calloutFromDrag,
  calloutSegments,
  calloutLeader,
} from "./callout-geometry";
const points = textBoxPoints(
  { x: 200, y: 200, width: 180, height: 40, angle: 0 },
  1000,
  800,
);
const text: AnnotationStroke = {
  points,
  geometry: { type: "centerline", segments: [points] },
  color: "#123456",
  widthPx: 2,
  opacity: 0.5,
  text: { kind: "text", value: "Two lines of text", fontSizePx: 16 },
};
describe("selected text refitting", () => {
  it("grows and shrinks a selected box in the same saved stroke as its new font", () => {
    const larger = refitTextStroke(
      { ...text, text: { ...text.text!, fontSizePx: 40 } },
      text,
      1000,
      800,
      () => 92,
    );
    expect(textBoxFromStroke(larger, 1000, 800)).toMatchObject({
      x: 200,
      y: 200,
      height: 104,
    });
    expect(normalizeAnnotationStroke(larger).ok).toBe(true);
    const smaller = refitTextStroke(
      { ...larger, text: { ...larger.text!, fontSizePx: 12 } },
      larger,
      1000,
      800,
      () => 16,
    );
    expect(textBoxFromStroke(smaller, 1000, 800)?.height).toBeCloseTo(28);
  });
  it("uses Survey's callout refit while preserving the bend and arrow tip", () => {
    const draft = calloutFromDrag(
        { xPct: 0.2, yPct: 0.5 },
        { xPct: 0.6, yPct: 0.3 },
        1000,
        800,
      ),
      segments = calloutSegments(draft.box, draft.leader, 1000, 800);
    const before: AnnotationStroke = {
      ...text,
      points: segments[0]!,
      geometry: { type: "centerline", segments },
      text: { kind: "callout", value: "Inspect this wall", fontSizePx: 14 },
    };
    const next = refitTextStroke(
      { ...before, text: { ...before.text!, fontSizePx: 40 } },
      before,
      1000,
      800,
      (request) => (request.query === "widestWord" ? 210 : 96),
    );
    expect(calloutLeader(next)).toEqual(calloutLeader(before));
    expect(textBoxFromStroke(next, 1000, 800)?.width).toBeGreaterThan(
      draft.box.width,
    );
    expect(textBoxFromStroke(next, 1000, 800)?.height).toBeCloseTo(96);
    expect(normalizeAnnotationStroke(next).ok).toBe(true);
  });
  it("avoids layout work for color-only previews and keeps rotated growth on-page", () => {
    const measure = vi.fn(() => 1000);
    expect(
      refitTextStroke({ ...text, color: "#ff0000" }, text, 1000, 800, measure)
        .color,
    ).toBe("#ff0000");
    expect(measure).not.toHaveBeenCalled();
    const corners = textBoxPoints(
        { x: 500, y: 500, width: 180, height: 40, angle: 45 },
        1000,
        800,
      ),
      before = {
        ...text,
        points: corners,
        geometry: { type: "centerline" as const, segments: [corners] },
      };
    const resized = refitTextStroke(
      { ...before, text: { ...before.text!, fontSizePx: 64 } },
      before,
      1000,
      800,
      measure,
    );
    expect(normalizeAnnotationStroke(resized).ok).toBe(true);
    expect(textBoxFromStroke(resized, 1000, 800)?.angle).toBeCloseTo(45);
  });
});
