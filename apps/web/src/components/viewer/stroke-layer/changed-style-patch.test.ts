import { describe, expect, it } from "vitest";
import { changedStylePatch } from "./changed-style-patch";
import type { StrokeToolStyle } from "./stroke-style-store";

const style = (extra: Partial<StrokeToolStyle> = {}) =>
  ({ color: "#ff0000", widthPx: 2, opacity: 1, lineStyle: "solid", ...extra }) as StrokeToolStyle;

describe("changedStylePatch", () => {
  it("holds only what changed", () => {
    expect(changedStylePatch(style(), style({ widthPx: 6 }))).toEqual({ widthPx: 6 });
    expect(changedStylePatch(style(), style({ color: "#0000ff", opacity: 0.5 }))).toEqual({ color: "#0000ff", opacity: 0.5 });
  });

  it("is null when nothing changed", () => {
    expect(changedStylePatch(style(), style())).toBeNull();
  });

  it("says none for a fill that was taken away", () => {
    expect(changedStylePatch(style({ fillColor: "#00ff00" }), style())).toEqual({ fillColor: "none" });
  });
});
