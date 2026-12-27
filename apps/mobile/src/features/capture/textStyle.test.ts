import { describe, expect, it, vi } from "vitest";
import { patchTextFormat } from "../../../../web/src/lib/text-format";

vi.mock("react-native", () => ({ View: "View", Text: "NativeText", StyleSheet: { absoluteFill: {} } }));
vi.mock("react-native-svg", () => ({ default: "Svg", G: "G", Path: "Path", Text: "Text", Circle: "Circle" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("@/components/ui", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@/components/toastStore", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({ fonts: {} }));

const {
  nativeFontFamily, nativeTextLook, patchTextStyle, textStyleOf, validTextStyle, withTextStyle,
} = await import("./textStyle");
const { eraserHitTest, lineStart, makeStroke, markPoint, markTextLayout, textDecorations } = await import("./marks");
const { PlanMarksLayer } = await import("./PlanMarks");
const { paintedStroke, selectionPaint } = await import("./selectionPaint");
const { paintStroke } = await import("./toolPaint");
const { editablePlanMark, updatablePlanMark } = await import("./markSelection");
const { preset, validPin } = await import("./PinnedTools");

type Stroke = ReturnType<typeof makeStroke>;

function words(stroke: Stroke, width = 1000, height = 1000) {
  const view = PlanMarksLayer({ strokes: [stroke], width, height, refresh: vi.fn() });
  return (view.props.children[0].props.children[0].props.children.flat().filter(Boolean) as { type: string; props: Record<string, unknown> }[]);
}

/** A text box as the web saves it: its frame is taller than one line. */
function webTextBox(format: Parameters<typeof patchTextFormat>[1], value = "Riser") {
  const stroke = makeStroke("text", [markPoint(0.2, 0.2)], value, 1000);
  const ring = [markPoint(0.2, 0.2), markPoint(0.42, 0.2), markPoint(0.42, 0.3), markPoint(0.2, 0.3), markPoint(0.2, 0.2)];
  stroke.points = ring;
  stroke.geometry = { type: "centerline", segments: [ring] };
  const saved = patchTextFormat(undefined, format);
  if (saved) stroke.text!.format = saved;
  return stroke;
}

describe("the words' look on the phone", () => {
  it("maps the web's six fonts to faces both phones have", () => {
    expect(nativeFontFamily("Helvetica", "ios")).toBe("Helvetica");
    expect(nativeFontFamily("Times New Roman", "ios")).toBe("Times New Roman");
    expect(nativeFontFamily("Arial", "android")).toBe("sans-serif");
    expect(nativeFontFamily("Verdana", "android")).toBe("sans-serif");
    expect(nativeFontFamily("Georgia", "android")).toBe("serif");
    expect(nativeFontFamily("Times New Roman", "android")).toBe("serif");
    expect(nativeFontFamily("Courier New", "android")).toBe("monospace");
    // Legacy and unknown names resolve as the web's textFont does.
    expect(nativeTextLook({ fontFamily: "Courier" }).font).toBe("Courier New");
    expect(nativeTextLook({ fontFamily: "Comic Sans" }).font).toBe("Helvetica");
    expect(nativeTextLook(undefined)).toMatchObject({ font: "Helvetica", fontWeight: "400", fontStyle: "normal", align: "left", vertical: "top" });
    expect(nativeTextLook({ textAlign: "justify" }).align).toBe("left");
  });

  it("stores the same keys as the web, defaults dropped, frame keys kept", () => {
    let style = patchTextStyle(undefined, { bold: true, fontFamily: "Georgia", textAlign: "center", verticalAlign: "middle" });
    expect(style).toEqual({ bold: true, fontFamily: "Georgia", textAlign: "center", verticalAlign: "middle" });
    style = patchTextStyle(style, { bold: false, fontFamily: "Helvetica", textAlign: "left", verticalAlign: "top" });
    expect(style).toEqual({ verticalAlign: "top" });
    const format = { borderColor: "#112233", borderWidth: 2, italic: true };
    expect(textStyleOf(format)).toEqual({ italic: true });
    expect(withTextStyle(format, { underline: true })).toEqual({ borderColor: "#112233", borderWidth: 2, underline: true });
    expect(withTextStyle({ bold: true }, undefined)).toBeUndefined();
    expect(validTextStyle({ strike: true, textAlign: "right" })).toBe(true);
    expect(validTextStyle({ bold: "yes" })).toBe(false);
    expect(validTextStyle({ borderColor: "#000000" })).toBe(false);
  });
});

describe("fitText with a styled web mark", () => {
  it("draws bold, italic, the font and a centred line at the bottom of its box", () => {
    const stroke = webTextBox({ bold: true, italic: true, fontFamily: "Courier New", textAlign: "center", verticalAlign: "bottom" });
    const layout = markTextLayout(stroke, 1000, 1000)!;
    expect(layout.look).toMatchObject({ font: "Courier New", fontWeight: "700", fontStyle: "italic", align: "center", vertical: "bottom" });
    const line = layout.lines[0]!;
    // Courier's provisional advance is the same for every letter.
    expect(line.width).toBeCloseTo(5 * 0.6 * layout.size);
    // The box is 100 tall: one row sits on its bottom.
    expect(line.baseline).toBeCloseTo(300 - layout.size * 1.2 + layout.size);
    expect(lineStart(layout, line)).toBeCloseTo((layout.inner - line.width) / 2);
    const [text] = words(stroke);
    expect(text!.type).toBe("Text");
    expect(text!.props).toMatchObject({ textAnchor: "middle", fontWeight: "700", fontStyle: "italic", fontFamily: "Courier New" });
    expect(text!.props.x).toBeCloseTo(200 + layout.inner / 2);
    // The hit target follows the words, not the box's left edge.
    const middle = 200 + layout.inner / 2;
    expect(eraserHitTest([markPoint(middle / 1000, (line.baseline - layout.size / 2) / 1000)], 1000, 1000)(stroke)).toBe(true);
    expect(eraserHitTest([markPoint(0.201, (line.baseline - layout.size / 2) / 1000)], 1000, 1000)(stroke)).toBe(false);
  });

  it("keeps the same rows and positions as an unstyled mark when only the look differs", () => {
    const plain = webTextBox({}, "Clean up this wall, make it a closed wall");
    const right = webTextBox({ textAlign: "right", verticalAlign: "middle" }, "Clean up this wall, make it a closed wall");
    const a = markTextLayout(plain, 1000, 1000)!, b = markTextLayout(right, 1000, 1000)!;
    expect(b.lines.map(l => l.text)).toEqual(a.lines.map(l => l.text));
    expect(b.size).toBe(a.size);
    const room = 100 - a.lines.length * a.size * 1.2;
    b.lines.forEach((line, i) => {
      expect(line.baseline).toBeCloseTo(a.lines[i]!.baseline + room / 2);
      expect(lineStart(b, line)).toBeCloseTo(b.inner - line.width);
    });
    const [first] = words(right);
    expect(first!.props).toMatchObject({ textAnchor: "end" });
    expect(first!.props.x).toBeCloseTo(200 + b.inner);
  });

  it("draws underline and strike rules under and through each line", () => {
    const stroke = webTextBox({ underline: true, strike: true }, "Door");
    const layout = markTextLayout(stroke, 1000, 1000)!;
    const rules = textDecorations(layout);
    expect(rules.map(r => r.kind)).toEqual(["underline", "strike"]);
    const line = layout.lines[0]!;
    expect(rules[0]).toMatchObject({ x1: 200, y: line.baseline + layout.size * 0.12 });
    expect(rules[0]!.x2 - rules[0]!.x1).toBeCloseTo(line.width);
    expect(rules[1]!.y).toBeCloseTo(line.baseline - layout.size * 0.3);
    const drawn = words(stroke).filter(child => child.type === "Path");
    expect(drawn).toHaveLength(2);
    expect(textDecorations(markTextLayout(webTextBox({ bold: true }), 1000, 1000)!)).toEqual([]);
  });

  it("measures native line breaks in the mark's own face", () => {
    const stroke = webTextBox({ bold: true, fontFamily: "Georgia", italic: true });
    const view = PlanMarksLayer({ strokes: [stroke], width: 1000, height: 1000, refresh: vi.fn() });
    const probe = view.props.children[1][0];
    expect(probe.props.style).toMatchObject({ fontFamily: "Georgia", fontWeight: "700", fontStyle: "italic" });
  });
});

describe("writing the words' look", () => {
  it("a picked mark's change is one write with the web's keys, and the frame survives", () => {
    const stroke = makeStroke("callout", [markPoint(0.1, 0.5), markPoint(0.4, 0.4)], "Door", 1000);
    stroke.text!.format = { borderColor: "#112233", borderWidth: 2 };
    const shown = selectionPaint({ stroke })!;
    expect(shown.paint.textStyle).toBeUndefined();
    const next = paintedStroke(stroke, { ...shown.paint, textStyle: patchTextStyle(undefined, { bold: true, textAlign: "center" }) })!;
    expect(next.text!.format).toEqual({ borderColor: "#112233", borderWidth: 2, bold: true, textAlign: "center" });
    expect(next.points).toBe(stroke.points);
    // Shown again, the same look is no change.
    expect(paintedStroke(next, selectionPaint({ stroke: next })!.paint)).toBeNull();
    // Turned off again, the keys go.
    const off = paintedStroke(next, { ...selectionPaint({ stroke: next })!.paint, textStyle: undefined })!;
    expect(off.text!.format).toEqual({ borderColor: "#112233", borderWidth: 2 });
  });

  it("a plain text box takes a look and stays editable on the phone", () => {
    const stroke = makeStroke("text", [markPoint(0.2, 0.2)], "Riser", 1000);
    const next = paintedStroke(stroke, { ...selectionPaint({ stroke })!.paint, textStyle: { italic: true, fontFamily: "Verdana" } })!;
    expect(next.text!.format).toEqual({ italic: true, fontFamily: "Verdana" });
    const mark = { id: "m", walkthrough_id: "w", floor_id: "f", page_index: 0, version: 1, deleted_at: null, stroke: next };
    expect(editablePlanMark(mark)).toBe(true);
    expect(updatablePlanMark(mark)).toBe(true);
    // A look the database refuses never comes through.
    const bad = { ...mark, stroke: { ...next, text: { ...next.text!, format: { bold: "yes" } } } } as never;
    expect(editablePlanMark(bad)).toBe(false);
  });

  it("the tool's look is what a new mark draws with, and a pinned tool keeps it", () => {
    const stroke = makeStroke("callout", [markPoint(0.1, 0.5), markPoint(0.4, 0.4)], "Door", 1000);
    const drawn = paintStroke(stroke, { color: "#ef4444", widthPx: 1, fontSizePx: 16, textStyle: { underline: true, verticalAlign: "bottom" } });
    expect(drawn.text!.format).toMatchObject({ underline: true, verticalAlign: "bottom", borderWidth: 1 });
    const plain = paintStroke(makeStroke("text", [markPoint(0.2, 0.2)], "A", 1000), { color: "#000000", widthPx: 0, textStyle: { strike: true } });
    expect(plain.text!.format).toEqual({ strike: true });
    const pin = preset("text", { text: { color: "#000000", widthPx: 0, textStyle: { bold: true } } }, 12);
    expect(validPin(pin)).toBe(true);
    expect(validPin({ tool: "pen", paint: { color: "#000000", widthPx: 2, textStyle: { bold: true } } })).toBe(false);
    expect(validPin({ tool: "text", paint: { color: "#000000", widthPx: 0, textStyle: { size: 3 } } })).toBe(false);
  });
});
