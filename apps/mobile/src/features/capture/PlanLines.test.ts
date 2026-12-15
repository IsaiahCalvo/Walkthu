import { describe, expect, it, vi } from "vitest";
import { PlanMarksLayer } from "./PlanMarks";
import { eraserHitTest, makeStroke, markPoint, type MarkStroke } from "./marks";

vi.mock("react-native", () => ({ View: "View", Text: "NativeText", StyleSheet: { absoluteFill: {} } }));
vi.mock("react-native-svg", () => ({ default: "Svg", G: "G", Path: "Path", Circle: "Circle", Text: "Text" }));

const start = markPoint(0.2, 0.5), end = markPoint(0.8, 0.5);
const line = () => makeStroke("line", [start, end]);
function drawing(stroke: MarkStroke) {
  const view = PlanMarksLayer({ strokes: [stroke], width: 1000, height: 500, refresh: vi.fn() });
  return view.props.children[0].props.children[0].props.children.flat().filter(Boolean);
}
function tap(x: number, y: number, zoom = 4) {
  return eraserHitTest([markPoint(x / 1000, y / 500)], 1000 * zoom, 500 * zoom, zoom);
}

describe("phone plan lines on a wide sheet", () => {
  it.each([false, true])("draws the tip at the final endpoint and erases either arm at 4× (reversed %s)", (reverse) => {
    const arrow = makeStroke("arrow", reverse ? [end, start] : [start, end]);
    const [shaft, tip] = drawing(arrow);
    expect(shaft.props.d).toBe(reverse ? "M800,250 L200,250" : "M200,250 L800,250");
    const x = reverse ? 200 : 800;
    const wingX = x + (reverse ? 1 : -1) * 9 * Math.cos(Math.PI / 6);
    expect(tip.props.d).toContain(`L${x},250`);
    expect(tap(wingX, 245.5)(arrow)).toBe(true);
    expect(tap(wingX, 254.5)(arrow)).toBe(true);
    expect(tap(wingX, 260)(arrow)).toBe(false);
    expect(tap(reverse ? 792 : 208, 245.5)(arrow)).toBe(false);
  });
  it("renders the web line's two different endings, with a solid head on a dashed shaft", () => {
    const stroke = line();
    stroke.shape = { kind: "line", startArrowheadStyle: "openCircle", arrowheadStyle: "solidTriangle" };
    stroke.widthPx = 10;
    stroke.lineStyle = "dashDot";
    const [shaft, circle, solid] = drawing(stroke);
    expect(shaft.props.strokeDasharray).toEqual([55, 20, 6, 20]);
    expect(circle.props).toMatchObject({ cx: 200, cy: 250, r: 15, fill: "none" });
    expect(solid.props).toMatchObject({ fill: stroke.color, stroke: stroke.color });
    expect(solid.props.strokeDasharray).toBeUndefined();
    expect(tap(185, 250)(stroke)).toBe(true);
    expect(tap(202, 256)(stroke)).toBe(false);
    expect(tap(810, 250)(stroke)).toBe(true);
  });
  it("keeps a saved curve through its midpoint and erases the curve, not its chord", () => {
    const stroke = line();
    stroke.shape = { kind: "line", midpoint: markPoint(0.5, 0.25), arrowheadStyle: "vShape" };
    expect(drawing(stroke)[0].props.d).toContain("L500,125");
    expect(tap(500, 125)(stroke)).toBe(true);
    expect(tap(500, 250)(stroke)).toBe(false);
    expect(stroke.geometry?.segments).toEqual([[start, end]]);
  });
  it("decorates the last segment of an imported polyline, not its first bend", () => {
    const stroke = makeStroke("pen", [start, markPoint(0.8, 0.25), end]);
    stroke.shape = { kind: "polyline", arrowheadStyle: "vShape" };
    expect(drawing(stroke)[1].props.d).toContain("L800,250");
    expect(tap(795.5, 242.2)(stroke)).toBe(true);
  });
  it("keeps legacy drawn heads once, and respects none", () => {
    const stroke = line();
    stroke.shape = { kind: "arrow", arrowheadStyle: "none" };
    expect(drawing(stroke)[0].props.d).toBe("M200,250 L800,250");
    stroke.shape = { kind: "arrow" };
    stroke.geometry!.segments.push([markPoint(0.77, 0.48), end, markPoint(0.77, 0.52)]);
    expect(drawing(stroke)).toHaveLength(1);
    expect(drawing(stroke)[0].props.d).toBe("M200,250 L800,250 M770,240 L800,250 L770,260");
  });
  it("hits 10 points away, misses 15 points away at normal and high zoom", () => {
    for (const zoom of [1, 4]) {
      expect(tap(500, 250 + 10 / zoom, zoom)(line())).toBe(true);
      expect(tap(500, 250 + 15 / zoom, zoom)(line())).toBe(false);
    }
  });

  it("protects locked ink and the web calibration record, even on a crossing swipe", () => {
    const stroke = line();
    const scale = { ...stroke, opacity: 0, locked: true, pageScale: { units: "ft" } };
    const swipe = eraserHitTest([markPoint(0.5, 0.2), markPoint(0.5, 0.8)], 1000, 500);
    expect(swipe({ ...stroke, locked: true })).toBe(false);
    expect(swipe(scale)).toBe(false);
    expect(swipe({ ...stroke, opacity: 0 })).toBe(false);
    expect(swipe(stroke)).toBe(true);
    expect(tap(500, 250)({ ...stroke, locked: true })).toBe(false);
  });

  it("uses saved fill independently of the border, and keeps equal stack positions stable", () => {
    const front = line();
    front.stackOrder = 2;
    const back = makeStroke("pen", [start, end, markPoint(0.8, 0.9), markPoint(0.2, 0.9), start]);
    back.shape = { kind: "rect", fillColor: "#009988", fillOpacity: 0.4 };
    back.stackOrder = -1;
    back.opacity = 0.85;
    back.widthPx = 3; // A saved border keeps its width when the default pen changes.
    const middle = { ...line(), color: "#123456" };
    const tied = { ...line(), color: "#abcdef" };
    const strokes = [front, middle, back, tied];
    const view = PlanMarksLayer({ strokes, width: 1000, height: 500, refresh: vi.fn() });
    const groups = view.props.children[0].props.children;
    expect(groups[0].props.children[0].props).toMatchObject({
      fill: "#009988", fillOpacity: 0.4, strokeOpacity: 0.85, strokeWidth: 3,
    });
    expect(groups[1].props.children[0].props.stroke).toBe(middle.color);
    expect(groups[2].props.children[0].props.stroke).toBe(tied.color);
    expect(groups[3].props.children[0].props.d).toBe("M200,250 L800,250");
    expect(strokes[0]).toBe(front);
  });

  it.each([
    ["longDash", [26, 12]], ["dashed", [16, 10]], ["dotted", [0, 8.8]], ["dashDot", [22, 8, 2.4, 8]],
  ] as const)("paints a stored %s line without changing its tone or width", (lineStyle, pattern) => {
    const stroke = { ...line(), lineStyle, color: "#a10c55", widthPx: 4, opacity: 0.65 };
    const [shaft] = drawing(stroke);
    expect(shaft.props).toMatchObject({
      strokeDasharray: pattern, stroke: stroke.color, opacity: 0.65, strokeWidth: 4,
    });
  });

  it("hits the painted edge of wide ink without stretching the eraser beyond it", () => {
    const stroke = { ...line(), widthPx: 16 };
    expect(tap(500, 257, 4)(stroke)).toBe(true);
    expect(tap(500, 259, 4)(stroke)).toBe(false);
    expect(tap(500, 260, 1)(stroke)).toBe(true);
    expect(tap(500, 265, 1)(stroke)).toBe(false);
  });

  it("hits visible fills, without giving an invisible border extra width", () => {
    const filled = makeStroke("pen", [start, end, markPoint(0.8, 0.9), markPoint(0.2, 0.9), start]);
    filled.shape = { kind: "rect", fillColor: "#009988", fillOpacity: 0.4 };
    filled.opacity = 0;
    filled.widthPx = 16;
    expect(tap(500, 350)(filled)).toBe(true);
    expect(tap(193, 350)(filled)).toBe(false);
    filled.shape.fillOpacity = 0;
    expect(tap(500, 350)(filled)).toBe(false);
    expect(tap(200, 350)(filled)).toBe(false);
    filled.opacity = 1;
    expect(tap(500, 350)(filled)).toBe(false);
    expect(tap(193, 350)(filled)).toBe(true);
  });

  it("keeps a concave polygon's notch outside the painted region", () => {
    const polygon = makeStroke("pen", [start, end, markPoint(0.8, 0.9), markPoint(0.5, 0.7), markPoint(0.2, 0.9), start]);
    polygon.shape = { kind: "polygon", fillColor: "#009988" };
    expect(tap(500, 300)(polygon)).toBe(true);
    expect(tap(500, 425)(polygon)).toBe(false);
  });
});

it("paints Survey's cloud crowns and hits their outline at high zoom", () => {
  const cloud = makeStroke("cloud", [markPoint(0.2, 0.2), markPoint(0.7, 0.7)]);
  const [outline] = drawing(cloud);
  const path = outline.props.d as string;
  expect(path.split("L").length).toBeGreaterThan(32);
  expect(path).not.toMatch(/NaN|Infinity/);
  const painted = path.split(" ").map(pair => pair.slice(1).split(",").map(Number));
  const [x, y] = painted.reduce((top, p) => p[1]! < top[1]! ? p : top);
  expect(tap(x!, y!, 10)(cloud)).toBe(true);
  expect(tap(450, 200, 10)(cloud)).toBe(false);
});
