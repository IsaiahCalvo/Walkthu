import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("@/components/ui", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({}) }));
vi.mock("@/theme", () => ({ fonts: {} }));

const { makeStroke, markPoint } = await import("./marks");
const { paintChange, paintedStroke, repaintedStroke, selectionPaint } = await import("./selectionPaint");
const { arrowEnds, withArrowEnds } = await import("./toolPaint");

describe("selectionPaint", () => {
  it("shows a shape's colour, width and opacity, and writes a change back", () => {
    const stroke = makeStroke("rectangle", [markPoint(0.1, 0.1), markPoint(0.4, 0.5)]);
    const shown = selectionPaint({ stroke })!;
    expect(shown.tool).toBe("rectangle");
    expect(shown.paint).toMatchObject({ color: stroke.color, widthPx: stroke.widthPx, opacity: stroke.opacity, lineStyle: "solid" });
    const next = paintedStroke(stroke, { ...shown.paint, color: "#3b82f6", widthPx: 4, opacity: 0.5 })!;
    expect(next).toMatchObject({ color: "#3b82f6", widthPx: 4, opacity: 0.5, points: stroke.points });
    expect(paintedStroke(stroke, shown.paint)).toBeNull();
  });

  it("gives plain text a colour and font size only", () => {
    const stroke = makeStroke("text", [markPoint(0.2, 0.2)], "Riser", 600);
    const shown = selectionPaint({ stroke })!;
    expect(shown.tool).toBe("text");
    const next = paintedStroke(stroke, { ...shown.paint, fontSizePx: 24 })!;
    expect(next.text).toMatchObject({ value: "Riser", fontSizePx: 24 });
  });

  it("on the plan engine a picked text box shows and changes its frame and fill (KAL-959)", () => {
    const plain = makeStroke("text", [markPoint(0.2, 0.2)], "Riser", 600);
    const bare = selectionPaint({ stroke: plain }, { textFrame: true })!;
    expect(bare.paint.borderColor).toBeUndefined();
    expect(bare.paint.fillColor).toBeUndefined();
    // A frame and a fill from the strip go into the words' format, as the web keeps them.
    const framed = repaintedStroke({ stroke: plain }, { borderColor: "#0000ff", widthPx: 2, lineStyle: "dashed", fillColor: "#ffff00" }, { textFrame: true })!;
    expect(framed.text?.format).toMatchObject({ borderColor: "#0000ff", borderWidth: 2, lineStyle: "dashed", fillColor: "#ffff00" });
    expect(framed.text?.value).toBe("Riser");
    const shown = selectionPaint({ stroke: framed }, { textFrame: true })!;
    expect(shown.paint).toMatchObject({ borderColor: "#0000ff", widthPx: 2, lineStyle: "dashed", fillColor: "#ffff00" });
    // No border drops its width and style; words and size still change with it.
    const cleared = repaintedStroke({ stroke: framed }, { borderColor: undefined, fontSizePx: 24 }, { textFrame: true })!;
    expect(cleared.text?.format?.borderColor).toBeUndefined();
    expect(cleared.text?.format?.borderWidth).toBeUndefined();
    expect(cleared.text?.format?.lineStyle).toBeUndefined();
    expect(cleared.text).toMatchObject({ fontSizePx: 24, format: { fillColor: "#ffff00" } });
    // Off the engine a text box keeps colour and size only.
    expect(selectionPaint({ stroke: framed })!.paint.borderColor).toBeUndefined();
  });

  it("names each mark by the tool that drew it, so its strip and settings are that tool's", () => {
    const at = [markPoint(0.1, 0.1), markPoint(0.4, 0.5)];
    for (const tool of ["ellipse", "cloud", "line", "arrow", "pen"] as const) {
      expect(selectionPaint({ stroke: makeStroke(tool, at) })!.tool).toBe(tool);
    }
    expect(selectionPaint({ stroke: makeStroke("callout", at, "Door", 600) })!.tool).toBe("callout");
  });

  it("fills a shape, styles its line and clears the fill again", () => {
    const stroke = makeStroke("rectangle", [markPoint(0.1, 0.1), markPoint(0.4, 0.5)]);
    const { paint } = selectionPaint({ stroke })!;
    const filled = paintedStroke(stroke, { ...paint, fillColor: "#22c55e", fillOpacity: 0.5, lineStyle: "dashed" })!;
    expect(filled).toMatchObject({ lineStyle: "dashed", shape: { kind: "rect", fillColor: "#22c55e", fillOpacity: 0.5 } });
    const again = selectionPaint({ stroke: filled })!.paint;
    expect(again).toMatchObject({ fillColor: "#22c55e", fillOpacity: 0.5, lineStyle: "dashed" });
    const cleared = paintedStroke(filled, { ...again, fillColor: undefined, lineStyle: "solid" })!;
    expect(cleared.shape).toEqual({ kind: "rect" });
    expect(cleared.lineStyle).toBeUndefined();
  });

  it("sets an arrow's head and its ends (End, Both, None) as Survey's Head and Ends", () => {
    const stroke = makeStroke("arrow", [markPoint(0.1, 0.1), markPoint(0.4, 0.5)]);
    const { paint } = selectionPaint({ stroke })!;
    expect(arrowEnds(paint)).toBe("end");
    const both = paintedStroke(stroke, withArrowEnds({ ...paint, head: "solidTriangle" }, "both"))!;
    expect(both.shape).toEqual({ kind: "arrow", arrowheadStyle: "solidTriangle", startArrowheadStyle: "solidTriangle" });
    expect(arrowEnds(selectionPaint({ stroke: both })!.paint)).toBe("both");
    const none = paintedStroke(both, withArrowEnds(selectionPaint({ stroke: both })!.paint, "none"))!;
    expect(none.shape).toEqual({ kind: "arrow", arrowheadStyle: "none" });
    // Leaving None brings a visible head back.
    expect(withArrowEnds({ ...paint, head: "none" }, "end").head).toBe("vShape");
  });

  it("gives a callout its own border and fill, apart from its words' colour", () => {
    const stroke = makeStroke("callout", [markPoint(0.2, 0.2), markPoint(0.6, 0.5)], "Door", 600);
    const { paint } = selectionPaint({ stroke })!;
    expect(paint).toMatchObject({ borderColor: stroke.color, fillColor: "#ffffff", fillOpacity: 0.92 });
    const next = paintedStroke(stroke, { ...paint, borderColor: "#0000ff", fillColor: "#ffff00", fillOpacity: 1 })!;
    expect(next.color).toBe(stroke.color);
    expect(next.text?.format).toMatchObject({ borderColor: "#0000ff", fillColor: "#ffff00", fillOpacity: 1 });
    const cleared = paintedStroke(next, { ...selectionPaint({ stroke: next })!.paint, fillColor: undefined })!;
    expect(cleared.text?.format?.fillColor).toBe("transparent");
  });

  it("keeps a highlighter's own width steps", () => {
    const stroke = makeStroke("highlighter", [markPoint(0.1, 0.1), markPoint(0.3, 0.1)]);
    expect(selectionPaint({ kind: "highlighter", stroke })!.tool).toBe("highlighter");
  });
});

describe("paintChange and repaintedStroke", () => {
  it("applies only what one change set to the newest version, so a change still saving is kept", () => {
    const stroke = makeStroke("rectangle", [markPoint(0.1, 0.1), markPoint(0.4, 0.5)]);
    const shown = selectionPaint({ stroke })!.paint;
    // The first change (colour) has landed; the sheet still showed the old paint for the second (width).
    const landed = paintedStroke(stroke, { ...shown, color: "#3b82f6" })!;
    const change = paintChange(shown, { ...shown, widthPx: 6 });
    expect(change).toEqual({ widthPx: 6 });
    expect(repaintedStroke({ stroke: landed }, change)).toMatchObject({ color: "#3b82f6", widthPx: 6 });
    expect(repaintedStroke({ stroke: landed }, {})).toBeNull();
    expect(repaintedStroke({ stroke: landed }, { color: "#3b82f6" })).toBeNull();
  });

  it("carries a cleared key, such as a fill set to None", () => {
    const stroke = makeStroke("rectangle", [markPoint(0.1, 0.1), markPoint(0.4, 0.5)]);
    const filled = paintedStroke(stroke, { ...selectionPaint({ stroke })!.paint, fillColor: "#22c55e", fillOpacity: 0.5 })!;
    const shown = selectionPaint({ stroke: filled })!.paint;
    const { fillColor: _c, fillOpacity: _o, ...none } = shown;
    const change = paintChange(shown, none);
    expect(Object.keys(change).sort()).toEqual(["fillColor", "fillOpacity"]);
    expect(selectionPaint({ stroke: repaintedStroke({ stroke: filled }, change)! })!.paint.fillColor).toBeUndefined();
  });
});
