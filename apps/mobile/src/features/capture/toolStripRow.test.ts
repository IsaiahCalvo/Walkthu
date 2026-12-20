// KAL-959 (owner, Dec 20): with the pen chosen, the strip under the top bar
// must show its controls in one row, as Survey's does, at Survey's sizes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(join(__dirname, name), "utf8");

describe("the tool strip under the top bar", () => {
  it("lays its controls in one row (a View, not a horizontal ScrollView)", () => {
    const screen = read("CaptureScreen.tsx");
    const style = screen.match(/stripContent: \{[^}]*\}/)?.[0] ?? "";
    expect(style).toContain('flexDirection: "row"');
    // Every strip band uses it on a plain View.
    expect(screen.match(/style=\{\[styles\.strip, styles\.stripContent\]\}/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it("draws Survey's 16pt colour discs in 22pt rings, with Survey's 10pt check and plus", () => {
    const palette = read("DrawingPalette.tsx");
    expect(palette).toMatch(/quickRing: \{ width: 22, height: 22, borderRadius: 11, borderWidth: 1\.5,/);
    expect(palette).toMatch(/quickDot: \{ width: 16, height: 16, borderRadius: 8,/);
    expect(palette).not.toMatch(/name="check" size=\{8\}/);
    expect(palette).toContain("<RainbowRing size={16} plusSize={10} />");
  });

  it("gives the strip's \u2026 button Survey's 22 by 20 size", () => {
    expect(read("DrawingPalette.tsx")).toMatch(/more: \{ width: 22, height: 20, borderRadius: 6,/);
  });

  it("opens Measure on Length, as Survey's Measure row does", () => {
    expect(read("CaptureScreen.tsx")).toContain('useState<MeasureKind>("Length")');
  });
});
