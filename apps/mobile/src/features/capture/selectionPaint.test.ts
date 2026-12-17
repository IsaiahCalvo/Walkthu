import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("@/components/ui", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({}) }));
vi.mock("@/theme", () => ({ fonts: {} }));

const { makeStroke, markPoint } = await import("./marks");
const { paintedStroke, selectionPaint } = await import("./selectionPaint");

describe("selectionPaint", () => {
  it("shows a shape's colour, width and opacity, and writes a change back", () => {
    const stroke = makeStroke("rectangle", [markPoint(0.1, 0.1), markPoint(0.4, 0.5)]);
    const shown = selectionPaint({ stroke })!;
    expect(shown.tool).toBe("pen");
    expect(shown.paint).toMatchObject({ color: stroke.color, widthPx: stroke.widthPx, opacity: stroke.opacity });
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

  it("keeps a highlighter's own width steps", () => {
    const stroke = makeStroke("highlighter", [markPoint(0.1, 0.1), markPoint(0.3, 0.1)]);
    expect(selectionPaint({ kind: "highlighter", stroke })!.tool).toBe("highlighter");
  });
});
