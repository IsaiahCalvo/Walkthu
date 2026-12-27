import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { quickBarMark, quickBarPick, restyledByBar } from "./quick-bar-pick";

const base = {
  points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.4, yPct: 0.4 }],
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
};
const stroke = (extra: Record<string, unknown> = {}) => ({ ...base, ...extra }) as unknown as AnnotationStroke;
const pen = (extra: Record<string, unknown> = {}) => ({ kind: "pen" as const, stroke: stroke(extra) });
const rect = (extra: Record<string, unknown> = {}) => pen({ shape: { kind: "rect", ...extra } });
const line = pen({ shape: { kind: "line" } });
const text = (format?: Record<string, unknown>) =>
  pen({ color: "#000000", text: { kind: "text", value: "Hi", fontSizePx: 16, ...(format ? { format } : {}) } });
const size = { width: 600, height: 400 };

describe("quickBarMark", () => {
  it("shows Fill for a closed shape, ends for an open line, neither for a pen mark", () => {
    expect(quickBarMark(rect())).toMatchObject({ fillable: true, ends: undefined });
    expect(quickBarMark(line)).toMatchObject({ fillable: false, ends: { start: "none", end: "none" } });
    expect(quickBarMark(pen())).toMatchObject({ fillable: false, ends: undefined, lineStyles: [] });
  });

  it("shows a text box's frame as its line and fill, and its words apart", () => {
    const mark = quickBarMark(text({ borderColor: "#0000ff", borderWidth: 3, fillColor: "#ffff00", bold: true }))!;
    expect(mark).toMatchObject({ color: "#0000ff", widthPx: 3, fillColor: "#ffff00", fillable: true });
    expect(mark.text).toMatchObject({ color: "#000000", bold: true, textAlign: "left", verticalAlign: "top" });
  });

  it("leaves Line and Start and end to the Measurement card", () => {
    const area = pen({ shape: { kind: "polygon" }, measure: { kind: "area" } });
    expect(quickBarMark(area)).toMatchObject({ lineCard: false, fillEach: false, ends: undefined, fillable: true });
    const length = pen({ shape: { kind: "line" }, measure: { kind: "length" } });
    expect(quickBarMark(length)).toMatchObject({ lineCard: false, ends: undefined, fillable: false });
  });

  it("leaves a hyperlink's line and fill to its own card", () => {
    const link = pen({ shape: { kind: "rect", fillColor: "#0078d7" }, link: { kind: "url", href: "https://example.com" } });
    expect(quickBarMark(link)).toMatchObject({ tool: "hyperlink", lineCard: false, fillEach: false });
  });

  it("has no paint for a picture", () => {
    expect(quickBarMark(pen({ image: { path: "a.png" } }))).toBeUndefined();
  });
});

describe("quickBarPick", () => {
  it("says so when the picked boxes' words sit in different spots", () => {
    const low = text({ verticalAlign: "bottom" });
    expect(quickBarPick([low, low])!.mixed!.align).toBeUndefined();
    expect(quickBarPick([low, text()])!.mixed!.align).toBe(true);
    // No value is the top.
    expect(quickBarPick([text({ verticalAlign: "top", textAlign: "left" }), text()])!.mixed!.align).toBeUndefined();
  });

  it("shows Fill only when every picked mark can be filled", () => {
    expect(quickBarPick([rect(), rect()])).toMatchObject({ fillEach: true });
    expect(quickBarPick([rect(), line])).toMatchObject({ fillEach: false });
    // The PDF's own shapes count too, and one that takes no paint hides it for all.
    const pdf = { ...quickBarMark(rect())!, color: "#0000ff" };
    expect(quickBarPick([rect()], { count: 1, paint: [pdf] })).toMatchObject({ fillEach: true, mixed: { color: true } });
    expect(quickBarPick([], { count: 1, paint: [pdf] })).toMatchObject({ color: "#0000ff" });
    expect(quickBarPick([rect()], { count: 2, paint: [pdf] })).toBeUndefined();
  });

  it("leaves Counter pins out of a pick's paint, as each count has its own", () => {
    const pin = pen({ shape: { kind: "ellipse", fillColor: "#ef4444" }, counter: { seriesId: "a" } });
    expect(quickBarPick([pin])).toMatchObject({ tool: "counter", lineCard: false, fillEach: false });
    expect(quickBarPick([pin, pin])).toBeUndefined();
    expect(quickBarPick([rect(), pin])).toMatchObject({ tool: "shape-rect", fillColor: "none" });
  });

  it("says which settings differ", () => {
    const pick = quickBarPick([rect({ fillColor: "#00ff00" }), pen({ shape: { kind: "rect" }, color: "#0000ff", widthPx: 9 })])!;
    expect(pick.mixed).toEqual({ color: true, opacity: false, width: true, lineStyle: false, fill: true });
  });

  it("offers line styles only when every mark takes one, and no ends", () => {
    expect(quickBarPick([line, pen()])!.lineStyles).toEqual([]);
    expect(quickBarPick([line, line])!.lineStyles).toContain("dashed");
    expect(quickBarPick([line, line])!.ends).toBeUndefined();
  });

  it("holds its actions alone when one of them is a picture", () => {
    expect(quickBarPick([rect(), pen({ image: { path: "a.png" } })])).toBeUndefined();
  });
});

describe("restyledByBar", () => {
  it("paints a text box's frame and leaves its words' colour", () => {
    const next = restyledByBar(text().stroke, { color: "#ff0000", widthPx: 4 }, size);
    expect(next.color).toBe("#000000");
    expect(next.text!.format).toMatchObject({ borderColor: "#ff0000", borderWidth: 4 });
  });

  it("paints the words from Text color and leaves the frame", () => {
    const next = restyledByBar(text({ borderColor: "#0000ff" }).stroke, { textColor: "#ff0000" }, size);
    expect(next.color).toBe("#ff0000");
    expect(next.text!.format).toMatchObject({ borderColor: "#0000ff" });
  });

  it("leaves the words' settings out of a mark with no words", () => {
    const from = rect().stroke;
    expect(restyledByBar(from, { textColor: "#0000ff", fontSizePx: 30, widthPx: 6 }, size)).toMatchObject({ color: "#ff0000", widthPx: 6 });
  });

  it("gives a stamp a look of its own at its first change, and keeps its words' place", () => {
    const stamp = stroke({ widthPx: 8 / 3, text: { kind: "stamp", value: "REVISE AND RESUBMIT", fontSizePx: 44 / 3 } });
    const next = restyledByBar(stamp, { fillColor: "#ffff00" }, size);
    expect(next.text).toMatchObject({
      value: "REVISE\nAND RESUBMIT",
      format: { fillColor: "#ffff00", borderColor: "#ff0000", textAlign: "center", verticalAlign: "middle" },
    });
    // Its border has a colour of its own, so the words keep theirs.
    const bordered = restyledByBar(next, { color: "#0000ff" }, size);
    expect(bordered.color).toBe("#ff0000");
    expect(bordered.text!.format).toMatchObject({ borderColor: "#0000ff" });
  });

  it("shows a stamp one colour, as Survey's small bar", () => {
    const mark = quickBarMark(pen({ text: { kind: "stamp", value: "APPROVED", fontSizePx: 44 / 3 } }));
    expect(mark).toMatchObject({ lineCard: false, fillEach: false });
    expect(mark!.text).toBeUndefined();
  });

  it("takes a line down to 0%", () => {
    expect(restyledByBar(rect().stroke, { opacity: 0 }, size).opacity).toBe(0);
  });
});
