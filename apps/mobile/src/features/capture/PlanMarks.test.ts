import { describe, expect, it, vi } from "vitest";
import { adjustmentGrips } from "./adjustMarkGeometry";
import { PlanMarksLayer } from "./PlanMarks";
import { eraserHitTest, makeStroke, markPoint, markTextLayout, type MarkStroke } from "./marks";

vi.mock("react-native", () => ({ View: "View", Text: "NativeText", StyleSheet: { absoluteFill: {} } }));
vi.mock("react-native-svg", () => ({ default: "Svg", G: "G", Path: "Path", Text: "Text" }));

function callout() {
  return makeStroke("callout", [markPoint(0.1, 0.5), markPoint(0.4, 0.4)], "Keep this text");
}

function drawing(stroke: MarkStroke) {
  const view = PlanMarksLayer({ strokes: [stroke], width: 1000, height: 1000, refresh: vi.fn() });
  const group = view.props.children[0].props.children[0];
  return group.props.children.flat().filter(Boolean);
}

describe("native callout frame", () => {
  const rightSide = eraserHitTest([markPoint(0.58, 0.43)], 1000, 1000);
  const tip = eraserHitTest([markPoint(0.1, 0.5)], 1000, 1000);

  it("paints a default callout behind its words and erases the visible ring", () => {
    const stroke = callout();
    const [leader, frame, words] = drawing(stroke);
    expect(leader.props.d).toContain("M100,500");
    expect(frame.props).toMatchObject({
      fill: "#ffffff", fillOpacity: 0.92, stroke: stroke.color, strokeWidth: 1,
    });
    expect(frame.props.d).toMatch(/^M400,400 .* Z$/);
    expect(words.props.children).toBe("Keep this text");
    expect(rightSide(stroke)).toBe(true);
    expect(tip(stroke)).toBe(true);
  });

  it("uses the saved fill, border, opacity and dash pattern", () => {
    const stroke = callout();
    stroke.text!.format = {
      fillColor: "#123456", fillOpacity: 0.3, borderColor: "#654321",
      borderWidth: 2, borderOpacity: 0.6, lineStyle: "dashed",
    };
    const [leader, frame] = drawing(stroke);
    expect(frame.props).toMatchObject({
      fill: "#123456", fillOpacity: 0.3, stroke: "#654321", strokeWidth: 2,
      strokeOpacity: 0.6, strokeDasharray: [8, 16 / 3], strokeLinecap: "butt",
    });
    expect(leader.props).toMatchObject({ stroke: "#654321", strokeWidth: 2, opacity: 0.6 });
  });

  it("does not erase a hidden ring but keeps the leader available", () => {
    const stroke = callout();
    stroke.text!.format = { borderOpacity: 0, fillColor: "transparent" };
    expect(drawing(stroke).map((child: { type: string }) => child.type)).toEqual(["Path", "Text"]);
    expect(rightSide(stroke)).toBe(false);
    expect(tip(stroke)).toBe(true);
    stroke.text!.format = { borderOpacity: 0 };
    expect(drawing(stroke)[1].props.stroke).toBe("none");
    expect(rightSide(stroke)).toBe(false);
  });

  it("keeps plain text free of callout borders", () => {
    const stroke = callout();
    stroke.text!.kind = "text";
    stroke.geometry!.segments = [stroke.points];
    expect(drawing(stroke)).toHaveLength(1);
    expect(drawing(stroke)[0].type).toBe("Text");
  });

  it.each(["text", "callout"] as const)("hits the letters of leaderless %s without erasing its empty margins", (kind) => {
    const stroke = callout();
    stroke.text = { kind, value: "Room", fontSizePx: 40, format: { borderOpacity: 0, fillColor: "transparent" } };
    stroke.geometry!.segments = [stroke.points];
    const [line] = drawing(stroke);
    expect(line.type).toBe("Text");
    expect(eraserHitTest([markPoint(0.45, 0.42)], 1000, 1000)(stroke)).toBe(true);
    expect(eraserHitTest([markPoint(0.45, 0.42)], 4000, 4000, 4)(stroke)).toBe(true);
    expect(eraserHitTest([markPoint(0.45, 0.3), markPoint(0.45, 0.5)], 1000, 1000)(stroke)).toBe(true);
    expect(rightSide(stroke)).toBe(false);
    expect(tip(stroke)).toBe(false);
    expect(eraserHitTest([markPoint(0.55, 0.46)], 1000, 1000)(stroke)).toBe(false);
  });

  it("uses each native line's measured width and preserves blank lines", () => {
    const stroke = callout();
    stroke.text = { kind: "text", value: "Wide\n\nA", fontSizePx: 20 };
    stroke.geometry!.segments = [stroke.points];
    const [first, last] = drawing(stroke);
    first.props.onLayout({ nativeEvent: { layout: { width: 90, height: 18 } } });
    last.props.onLayout({ nativeEvent: { layout: { width: 15, height: 18 } } });
    expect(first.props.y).toBe(420);
    expect(last.props.y).toBe(468);
    const tap = (x: number, y: number) => eraserHitTest([markPoint(x, y)], 3000, 3000, 3)(stroke);
    expect(tap(0.485, 0.41)).toBe(true);
    expect(tap(0.41, 0.436)).toBe(false);
    expect(tap(0.41, 0.46)).toBe(true);
    expect(tap(0.485, 0.46)).toBe(false);
  });

  it("rotates the visible words and hit area once about the stored top left", () => {
    const stroke = callout();
    const ring = [markPoint(0.4, 0.4), markPoint(0.4, 0.58), markPoint(0.34, 0.58),
      markPoint(0.34, 0.4), markPoint(0.4, 0.4)];
    stroke.points = ring;
    stroke.geometry!.segments = [ring];
    stroke.rotationDeg = 90;
    stroke.text!.format = { borderOpacity: 0, fillColor: "transparent" };
    const [words] = drawing(stroke);
    expect(words.props.transform).toBe("rotate(90 400 400)");
    words.props.onLayout({ nativeEvent: { layout: { width: 16, height: 102 } } });
    const tap = (x: number, y: number) => eraserHitTest([markPoint(x, y)], 3000, 3000, 3)(stroke);
    expect(tap(0.392, 0.485)).toBe(true);
    expect(tap(0.485, 0.408)).toBe(false);
    expect(tap(0.392, 0.58)).toBe(false);
  });

  it("uses native word breaks for the SVG, the fitted frame and the eraser", () => {
    const stroke = callout();
    const saved = JSON.stringify(stroke);
    const refresh = vi.fn();
    const onMeasured = vi.fn((mark: MarkStroke) =>
      adjustmentGrips(mark, { width: 1000, height: 1000, rotation: 0 }).find(a => a.id === "br")!.y);
    const render = () => PlanMarksLayer({ strokes: [stroke], width: 1000, height: 1000, refresh, onMeasured });
    const probe = render().props.children[1][0];
    expect(probe.props.style.width).toBeCloseTo(166);
    expect(probe.props.allowFontScaling).toBe(false);
    const lines = ["Keep ", "this ", "text"].map((text) => ({ text, width: 40 }));
    probe.props.onTextLayout({ nativeEvent: { lines } });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(render().props.children[1][0]).toBeNull();
    const [, frame, ...words] = drawing(stroke);
    expect(words.map((word: { props: { children: string } }) => word.props.children)).toEqual(["Keep ", "this ", "text"]);
    const layout = markTextLayout(stroke, 1000, 1000)!;
    expect(layout.frame[2]!.yPct).toBeCloseTo(0.4696);
    expect(onMeasured).toHaveBeenCalledOnce();
    expect(onMeasured.mock.results[0]!.value).toBeCloseTo(layout.frame[2]!.yPct);
    expect(frame.props.d).toContain("469.6");
    const tapped = (y: number) => eraserHitTest([markPoint(0.49, y)], 3500, 3500, 3.5)(stroke);
    expect(tapped(0.4696)).toBe(true);
    expect(tapped(0.46)).toBe(false);
    expect(eraserHitTest([markPoint(0.425, 0.455)], 3500, 3500, 3.5)(stroke)).toBe(true);
    expect(JSON.stringify(stroke)).toBe(saved);
  });

  it("ignores incomplete or late platform events after edits, resize and rotation", () => {
    const stroke = callout();
    const refresh = vi.fn();
    const render = (width = 1000) => PlanMarksLayer({ strokes: [stroke], width, height: 1000, refresh });
    const stale = render().props.children[1][0];
    const oldText = drawing(stroke)[2];
    stale.props.onTextLayout({ nativeEvent: { lines: [{ text: "Keep", width: 40 }] } });
    expect(refresh).not.toHaveBeenCalled();
    const resized = render(400).props.children[1][0];
    expect(resized.props.style.width).toBeCloseTo(58);
    stroke.rotationDeg = 90;
    const rotated = render(400).props.children[1][0];
    stroke.text!.value = "X";
    const current = render(400).props.children[1][0];
    const old = { nativeEvent: { lines: [{ text: "Keep this text", width: 120 }] } };
    for (const probe of [stale, resized, rotated]) probe.props.onTextLayout(old);
    oldText.props.onLayout({ nativeEvent: { layout: { width: 180, height: 16 } } });
    expect(refresh).not.toHaveBeenCalled();
    current.props.onTextLayout({ nativeEvent: { lines: [{ text: "X", width: 11 }] } });
    expect(refresh).toHaveBeenCalledTimes(1);
    const currentLayout = markTextLayout(stroke, 400, 1000)!;
    expect(currentLayout.angle).toBe(90);
    expect(currentLayout.lines[0]!.width).toBe(11);
    expect(markTextLayout(stroke, 400 + 1e-9, 1000)).toBe(currentLayout);
  });

  it("wraps even long tags before measurement and grows up at the bottom edge", () => {
    const value = "CLOSED-CIRCUIT-CAMERA-UNIT-02";
    const stroke = makeStroke("callout", [markPoint(0.2, 0.4), markPoint(0.99, 0.99)], value);
    const originalTip = stroke.geometry!.segments[1]![0];
    const layout = markTextLayout(stroke, 500, 800)!;
    expect(layout.lines.length).toBeGreaterThan(1);
    expect(layout.lines.map((line) => line.text).join("")).toBe(value);
    expect(layout.lines.every((line) => line.width <= layout.inner)).toBe(true);
    expect(layout.frame.every(({ xPct, yPct }) => xPct >= 0 && xPct <= 1 && yPct >= 0 && yPct <= 1)).toBe(true);
    expect(layout.y).toBeLessThan(0.94 * 800);
    expect(layout.leaders[0]![0]).toEqual(originalTip);
    expect(layout.leaders[0]![2]!.xPct).toBeCloseTo(layout.frame[0]!.xPct);
  });

  it("reflows a turned frame along its own vertical axis and keeps the rotated hit target", () => {
    const stroke = callout();
    const ring = [markPoint(0.4, 0.4), markPoint(0.4, 0.49), markPoint(0.34, 0.49),
      markPoint(0.34, 0.4), markPoint(0.4, 0.4)];
    stroke.rotationDeg = 90;
    stroke.points = ring;
    stroke.geometry!.segments = [ring];
    stroke.text!.value = "Clean up this wall, make it a closed wall";
    const layout = markTextLayout(stroke, 1000, 1000)!;
    expect(layout.frame[3]!.xPct).toBeLessThan(0.34);
    expect(layout.frame[3]!.yPct).toBeCloseTo(0.4);
    const bottom = markPoint(layout.frame[3]!.xPct, 0.45);
    expect(eraserHitTest([bottom], 5000, 5000, 5)(stroke)).toBe(true);
    expect(eraserHitTest([markPoint(0.49, 0.45)], 5000, 5000, 5)(stroke)).toBe(false);
  });

  it("fits a wall note on a short phone plan even if native wrapping adds another row", () => {
    const value = "Clean up this wall, make it a closed wall";
    const stroke = makeStroke("callout", [markPoint(0.3, 0.45), markPoint(0.7, 0.92)], value);
    const layer = PlanMarksLayer({ strokes: [stroke], width: 320, height: 180, refresh: vi.fn() });
    const layout = markTextLayout(stroke, 320, 180)!;
    expect(layout.size).toBeGreaterThan(15);
    expect(layout.size).toBeLessThan(16);
    expect(layout.frame[2]!.yPct).toBeLessThanOrEqual(1);
    const lines = ["Clean", "up", "this", "wall,", "make", "it", "a", "clo", "sed", "wall"]
      .map((text) => ({ text, width: 32 }));
    layer.props.children[1][0].props.onTextLayout({ nativeEvent: { lines } });
    const fitted = markTextLayout(stroke, 320, 180)!;
    expect(fitted.lines.length).toBe(10);
    expect(fitted.lines[9]!.baseline).toBeLessThan(180);
    expect(fitted.frame[2]!.yPct).toBeLessThanOrEqual(1);
    expect(eraserHitTest([markPoint(0.75, fitted.lines[9]!.baseline / 180)], 1600, 900, 5)(stroke)).toBe(true);
    expect(stroke.text!.fontSizePx).toBe(16);
    expect(markTextLayout(stroke, 768, 568)!.size).toBe(16);
  });

  it("keeps the leader outside a fitted opaque note and drops the covered eraser path", () => {
    const stroke = makeStroke("callout", [markPoint(0.48, 0.45), markPoint(0.4, 0.65)],
      "Clean up this wall, make it a closed wall");
    stroke.text!.format = { fillColor: "#ffffff", fillOpacity: 1 };
    const before = JSON.stringify(stroke);
    const view = PlanMarksLayer({ strokes: [stroke], width: 320, height: 180, refresh: vi.fn() });
    const lines = ["Clean", "up", "this", "wall,", "make", "it", "a", "clo", "sed", "wall"]
      .map((text) => ({ text, width: 32 }));
    view.props.children[1][0].props.onTextLayout({ nativeEvent: { lines } });
    const layout = markTextLayout(stroke, 320, 180)!;
    const [tip, knee, end] = layout.leaders[0]!;
    expect(tip).toEqual(markPoint(0.48, 0.45));
    expect(tip!.xPct).toBeLessThan(layout.frame[0]!.xPct);
    expect(knee!.xPct).toBeLessThan(layout.frame[0]!.xPct);
    expect(end!.xPct).toBeCloseTo(layout.frame[0]!.xPct);
    expect(eraserHitTest([markPoint(0.53, 0.68)], 1600, 900, 5)(stroke)).toBe(false);
    expect(eraserHitTest([tip!], 1600, 900, 5)(stroke)).toBe(true);
    expect(JSON.stringify(stroke)).toBe(before);
  });

  it("fits a wide glyph inside a three-percent imported callout", () => {
    const stroke = callout();
    stroke.text!.value = "W";
    stroke.points[1]!.xPct = stroke.points[2]!.xPct = 0.43;
    const view = PlanMarksLayer({ strokes: [stroke], width: 320, height: 180, refresh: vi.fn() });
    view.props.children[1][0].props.onTextLayout({ nativeEvent: { lines: [{ text: "W", width: 15.96 }] } });
    const layout = markTextLayout(stroke, 320, 180)!;
    expect(layout.lines[0]!.width + 2 * layout.pad).toBeLessThanOrEqual(9.6);
    expect(layout.frame[1]!.xPct).toBeCloseTo(0.43);
  });

  it.each([[240, 0.42], [320, 0.375], [1000, 0.22]])("sizes new callouts like web at %i points", (page, expected) => {
    const stroke = makeStroke("callout", [markPoint(0.1, 0.2), markPoint(0.9, 0.5)], "Tag", page);
    expect(stroke.points[1]!.xPct - stroke.points[0]!.xPct).toBeCloseTo(expected);
    expect(stroke.points[1]!.xPct).toBeLessThanOrEqual(1);
  });
});

describe("native drawing tools", () => {
  const a = markPoint(0.25, 0.125);
  const b = markPoint(0.75, 0.875);
  it("paints the whole highlighter path at half opacity, separate from pen ink", () => {
    const points = [a, markPoint(0.5, 0.25), b];
    const path = drawing(makeStroke("highlighter", points))[0]!.props;
    expect(path).toMatchObject({ d: "M250,125 L500,250 L750,875", stroke: "#ffff00", opacity: 0.5, strokeWidth: 26.667 });
    expect(drawing(makeStroke("pen", points))[0]!.props).toMatchObject({ opacity: 1, strokeWidth: 4 });
  });
  it.each(["rectangle", "ellipse"] as const)("creates the same closed %s in each drag direction", tool => {
    const c = markPoint(0.25, 0.875), d = markPoint(0.75, 0.125);
    const expected = makeStroke(tool, [a, b]);
    expect(expected.shape?.kind).toBe(tool === "rectangle" ? "rect" : "ellipse");
    expect(expected.points).toHaveLength(tool === "rectangle" ? 5 : 33);
    expect(expected.points[0]).toEqual(expected.points.at(-1));
    expect(expected.geometry?.segments).toEqual([expected.points]);
    for (const drag of [[b, a], [c, d], [d, c]]) expect(makeStroke(tool, drag)).toEqual(expected);
    const path = drawing(expected)[0]!.props;
    expect(path.fill).toBe("none");
    expect(path.d.split(" ")).toHaveLength(expected.points.length);
    expect(eraserHitTest([markPoint(0.5, 0.125)], 1000, 1000)(expected)).toBe(true);
    expect(eraserHitTest([markPoint(0.5, 0.5)], 1000, 1000)(expected)).toBe(false);
  });
});

describe("web PDF text marks", () => {
  it.each(["highlight", "underline", "strikeout", "squiggly"])("paints and hits only %s runs", (kind) => {
    const quad = (x: number) => [markPoint(x, .2), markPoint(x + .2, .2), markPoint(x, .24), markPoint(x + .2, .24)];
    const stroke = makeStroke("rectangle", [markPoint(.1, .2), markPoint(.9, .24)]);
    stroke.textMarkup = { kind, text: "one two", quads: [quad(.1), quad(.7)] };
    const paths = drawing(stroke);
    expect(paths).toHaveLength(2);
    expect(paths[0].props.fill).toBe(kind === "highlight" ? stroke.color : "none");
    expect(paths[0].props.d.split("L").length).toBeGreaterThan(kind === "squiggly" ? 10 : 1);
    const y = kind === "strikeout" || kind === "highlight" ? .222 : .234;
    expect(eraserHitTest([markPoint(.2, y)], 1000, 1000)(stroke)).toBe(true);
    expect(eraserHitTest([markPoint(.5, .2)], 1000, 1000)(stroke)).toBe(false);
  });
});
