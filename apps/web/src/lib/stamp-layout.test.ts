import { describe, expect, it } from "vitest";
import { STAMP_BORDER_PX, STAMP_FONT_PX, withStampFormat } from "./stamp-layout";

const stamp = (value: string, fontSizePx = STAMP_FONT_PX) => ({
  color: "#e5484d",
  opacity: 1,
  widthPx: STAMP_BORDER_PX,
  text: { kind: "stamp", value, fontSizePx },
});

describe("withStampFormat", () => {
  it("writes a stamp's look out: its lines, its size and its border", () => {
    const { text } = withStampFormat(stamp("REVISE AND RESUBMIT"));
    expect(text.value).toBe("REVISE\nAND RESUBMIT");
    expect(text.fontSizePx).toBeCloseTo(STAMP_FONT_PX);
    expect(text).toMatchObject({
      format: { borderColor: "#e5484d", borderWidth: expect.closeTo(STAMP_BORDER_PX), textAlign: "center", verticalAlign: "middle" },
    });
  });

  it("grows the words and the border with the box", () => {
    const placed = withStampFormat(stamp("APPROVED"));
    const twice = withStampFormat(stamp("APPROVED"), { width: 320, height: 160 });
    expect(twice.text.fontSizePx).toBeCloseTo(2 * placed.text.fontSizePx);
    expect((twice.text as { format?: { borderWidth?: number } }).format?.borderWidth).toBeCloseTo(2 * STAMP_BORDER_PX);
  });

  it("keeps the bold look of a stamp saved before the new one", () => {
    expect(withStampFormat(stamp("APPROVED", 15), { width: 200, height: 60 }).text).toMatchObject({
      value: "APPROVED",
      format: { bold: true },
    });
  });

  it("leaves a stamp with a look of its own, and any other text, as it is", () => {
    const own = { ...stamp("APPROVED"), text: { ...stamp("APPROVED").text, format: { textAlign: "left" as const } } };
    expect(withStampFormat(own)).toBe(own);
    const box = { ...stamp("APPROVED"), text: { kind: "text", value: "Hi", fontSizePx: 16 } };
    expect(withStampFormat(box)).toBe(box);
  });
});
