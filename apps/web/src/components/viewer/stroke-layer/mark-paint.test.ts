import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { mergeMarkPaint } from "./mark-paint";

const at = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.5 }];
const elsewhere = [{ xPct: 0.6, yPct: 0.1 }, { xPct: 0.9, yPct: 0.5 }];

describe("a look from outside onto the mark as the page has it (KAL-953)", () => {
  it("takes colour, width, opacity, line style, fill and ends, and keeps the place, group and lock", () => {
    const current: AnnotationStroke = {
      points: at, color: "#ff0000", opacity: 1, widthPx: 2, lineStyle: "dashed", groupId: "g", rotationDeg: 15,
      shape: { kind: "arrow", arrowheadStyle: "solidTriangle", startArrowheadStyle: "square", midpoint: { xPct: 0.3, yPct: 0.2 } },
    };
    const look: AnnotationStroke = {
      points: elsewhere, color: "#2563eb", opacity: 0.5, widthPx: 6,
      shape: { kind: "arrow", arrowheadStyle: "openCircle" },
    };
    expect(mergeMarkPaint(current, look)).toEqual({
      points: at, color: "#2563eb", opacity: 0.5, widthPx: 6, groupId: "g", rotationDeg: 15,
      shape: { kind: "arrow", arrowheadStyle: "openCircle", midpoint: { xPct: 0.3, yPct: 0.2 } },
    });
  });

  it("keeps a cloud's scallops and the words, and takes their size and format", () => {
    const cloud: AnnotationStroke = { points: at, color: "#000", opacity: 1, widthPx: 2, lineStyle: "cloud", shape: { kind: "rect", fillColor: "#fff", fillOpacity: 1 } };
    expect(mergeMarkPaint(cloud, { ...cloud, points: elsewhere, lineStyle: "dashed", shape: { kind: "rect" } })).toEqual({
      points: at, color: "#000", opacity: 1, widthPx: 2, lineStyle: "cloud", shape: { kind: "rect" },
    });
    const text: AnnotationStroke = {
      points: at, color: "#000", opacity: 1, widthPx: 2,
      text: { kind: "callout", value: "Lens dirty", fontSizePx: 14, format: { bold: true } },
    };
    const look: AnnotationStroke = {
      points: elsewhere, color: "#f00", opacity: 1, widthPx: 3,
      text: { kind: "callout", value: "Older words", fontSizePx: 20, format: { italic: true, borderWidth: 3 } },
    };
    expect(mergeMarkPaint(text, look).text).toEqual({ kind: "callout", value: "Lens dirty", fontSizePx: 20, format: { italic: true, borderWidth: 3 } });
  });

  it("leaves a shape or words of another kind as the page has them", () => {
    const rect: AnnotationStroke = { points: at, color: "#000", opacity: 1, widthPx: 2, shape: { kind: "rect", fillColor: "#fff" } };
    const merged = mergeMarkPaint(rect, { points: at, color: "#111", opacity: 1, widthPx: 2, shape: { kind: "ellipse" } });
    expect(merged.shape).toEqual({ kind: "rect", fillColor: "#fff" });
    expect(merged.color).toBe("#111");
  });
});
