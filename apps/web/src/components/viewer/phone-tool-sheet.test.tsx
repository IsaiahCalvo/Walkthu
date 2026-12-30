// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SHEET_COLORS,
  SheetScaleSlider,
  SheetSizeField,
  SheetSwatchRow,
  cloudPreviewPath,
  fractionOf,
  isPresetColour,
  normalizeSheetSize,
  previewDash,
} from "./phone-tool-sheet-controls";
import {
  TextAlignRows,
  pickedToolSheetBinding,
  pickerChange,
  sheetPreviewFor,
  toolSheetHasFill,
  toolSheetKind,
  toolSheetLineStyles,
} from "./phone-tool-sheet";
import { useMarkTextTyping } from "./text-typing-store";

afterEach(cleanup);

describe("the sheet's slider scale (Survey MobileToolSheetControls fractionOf)", () => {
  const stops = [1, 2, 4, 8];
  it("puts each stop on one equal step, and a value between two stops between them", () => {
    expect(fractionOf(stops, 1)).toBe(0);
    expect(fractionOf(stops, 2)).toBeCloseTo(1 / 3);
    expect(fractionOf(stops, 3)).toBeCloseTo(0.5);
    expect(fractionOf(stops, 8)).toBe(1);
    expect(fractionOf(stops, 50)).toBe(1);
    expect(fractionOf(stops, 0.5)).toBe(0);
  });
  it("has no place for a mixed value", () => {
    expect(fractionOf(stops, null)).toBeNull();
    expect(fractionOf([3], 3)).toBeNull();
  });
});

describe("a typed size", () => {
  it("is clamped and rounded", () => {
    expect(normalizeSheetSize("200", 1, 150)).toBe(150);
    expect(normalizeSheetSize("0", 1, 150)).toBe(1);
    expect(normalizeSheetSize("2.46", 1, 150, 1)).toBe(2.5);
    expect(normalizeSheetSize("", 6, 144)).toBe(6);
  });
  it("commits on Enter and leaves a mixed field alone when left empty", () => {
    const onCommit = vi.fn();
    const { rerender } = render(<SheetSizeField label="Width" value={4} min={1} max={150} onCommit={onCommit} />);
    const field = screen.getByRole("textbox", { name: "Width" }) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "300" } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.blur(field);
    expect(onCommit).toHaveBeenCalledWith(150);
    onCommit.mockClear();
    rerender(<SheetSizeField label="Width" value={null} mixed min={1} max={150} onCommit={onCommit} />);
    const mixed = screen.getByRole("textbox", { name: "Width" }) as HTMLInputElement;
    expect(mixed.placeholder).toBe("Mixed");
    fireEvent.blur(mixed);
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("the size slider", () => {
  it("steps through the presets with the arrow keys and commits each step", () => {
    const onRelease = vi.fn();
    render(<SheetScaleSlider ariaLabel="Line width" stops={[1, 2, 4]} value={2} unit="pt" onRelease={onRelease} />);
    const slider = screen.getByRole("slider", { name: "Line width" });
    expect(slider.getAttribute("aria-valuetext")).toBe("2 pt");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onRelease).toHaveBeenLastCalledWith(4);
    fireEvent.keyDown(slider, { key: "Home" });
    expect(onRelease).toHaveBeenLastCalledWith(1);
  });
  it("reads Mixed with no thumb when the picked marks differ", () => {
    render(<SheetScaleSlider ariaLabel="Line width" stops={[1, 2]} value={null} />);
    const slider = screen.getByRole("slider", { name: "Line width" });
    expect(slider.getAttribute("aria-valuetext")).toBe("Mixed");
    expect(slider.querySelector(".phone-tool-sheet__thumb")).toBeNull();
  });
});

describe("the colour row", () => {
  it("is Survey's eight presets and the custom cell", () => {
    render(
      <SheetSwatchRow value="#ff0000" ariaLabel="Color" swatchLabel={(c) => `Set color ${c}`} customLabel="Open color picker" onPick={() => {}} onCustom={() => {}} />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(SHEET_COLORS.length + 1);
    expect(screen.getByRole("button", { name: "Set color #FF0000" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Open color picker" }).dataset.selected).toBe("false");
  });
  it("shows a colour that is no preset in the custom cell", () => {
    const onCustom = vi.fn();
    render(
      <SheetSwatchRow value="#123456" ariaLabel="Color" swatchLabel={(c) => `Set color ${c}`} customLabel="Open color picker" onPick={() => {}} onCustom={onCustom} />,
    );
    const custom = screen.getByRole("button", { name: "Open color picker" });
    expect(custom.dataset.selected).toBe("true");
    fireEvent.click(custom);
    expect(onCustom).toHaveBeenCalled();
    expect(isPresetColour(SHEET_COLORS, "#F00")).toBe(true);
    expect(isPresetColour(SHEET_COLORS, "#123456")).toBe(false);
  });
});

describe("the preview", () => {
  it("draws Survey's dash runs", () => {
    expect(previewDash("dashed", 2)).toBe("6 4");
    expect(previewDash("solid", 2)).toBeUndefined();
  });
  it("draws a cloud as arcs round a closed ring", () => {
    const d = cloudPreviewPath([[0, 0], [40, 0], [40, 20], [0, 20]], 10);
    expect(d.startsWith("M0.00 0.00")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect((d.match(/A/g) ?? []).length).toBe(12);
    expect(cloudPreviewPath([[0, 0], [1, 1]])).toBe("");
  });
  it("draws what each tool will draw", () => {
    const base = { color: "#ff0000", opacity: 1, widthPx: 4 };
    expect(sheetPreviewFor({ ...base, tool: "pen" }, "shape").kind).toBe("stroke");
    // The sample draws the heads picked, not one stock head (KAL-1073).
    expect(sheetPreviewFor({ ...base, tool: "shape-arrow", startArrowhead: "openCircle", endArrowhead: "slash" }, "shape"))
      .toMatchObject({ kind: "line", ends: { start: "openCircle", end: "slash" }, width: 3 });
    expect(sheetPreviewFor({ ...base, tool: "shape-cloud" }, "shape")).toMatchObject({ kind: "shape", lineStyle: "cloud" });
    expect(sheetPreviewFor({ ...base, tool: "shape-ellipse", fillColor: "#00ff00" }, "shape")).toMatchObject({ shape: "ellipse", fill: "#00ff00" });
    expect(sheetPreviewFor({ ...base, tool: "text", textFormat: { bold: true } }, "text")).toMatchObject({ kind: "text", text: { fontWeight: 700 } });
    expect(sheetPreviewFor({ ...base, tool: "eraser", eraser: { radiusPx: 8, mode: "partial" } }, "shape")).toMatchObject({ kind: "eraser", width: 16 });
  });
});

describe("which rows a tool gets", () => {
  it("sorts tools into Survey's sheet layouts", () => {
    expect(toolSheetKind("eraser")).toBe("eraser");
    expect(toolSheetKind("callout")).toBe("text");
    expect(toolSheetKind("highlighter")).toBe("stroke");
    expect(toolSheetKind("measure-length")).toBe("line");
    expect(toolSheetKind("shape-polyline")).toBe("polyline");
    expect(toolSheetKind("shape-polygon")).toBe("shape");
  });
  it("offers Fill / Border only where there is a fill, and cloud only where a cloud draws", () => {
    expect(toolSheetHasFill("shape-rect")).toBe(true);
    expect(toolSheetHasFill("shape-line")).toBe(false);
    expect(toolSheetLineStyles("shape-rect")).toContain("cloud");
    expect(toolSheetLineStyles("shape-line")).not.toContain("cloud");
    expect(toolSheetLineStyles("shape-rect", true)).not.toContain("cloud");
  });
});

describe("the shared picker's change", () => {
  it("writes a text box's fill and border into its format", () => {
    expect(pickerChange("text-fill", { fillColor: "none" })).toEqual({ text: { fillColor: "transparent" } });
    expect(pickerChange("text-border", { color: "#ABCDEF", opacity: 1 })).toEqual({ text: { borderColor: "#abcdef", borderOpacity: 1 } });
  });
  it("writes a mark's colour as the desk picker does", () => {
    expect(pickerChange("fill", { fillColor: "#00FF00", fillOpacity: 0.5 })).toEqual({ patch: { fillColor: "#00ff00", fillOpacity: 0.5 } });
    expect(pickerChange("color", { color: "#FF0000", opacity: 0.4 })).toEqual({ patch: { color: "#ff0000", opacity: 0.4 } });
  });
});

describe("a picked mark's sheet", () => {
  it("marks a moving slider as a preview, and sends one request per change", () => {
    const apply = vi.fn();
    const binding = pickedToolSheetBinding({ kind: "pen", color: "#000000", widthPx: 4, textKind: "text", fontSizePx: 16 }, "text", apply, true);
    expect(binding.values.widthPx).toBe(16);
    binding.set({ opacity: 0.5 }, { phase: "preview" });
    expect(apply).toHaveBeenLastCalledWith({ opacity: 0.5 }, { phase: "preview" });
    binding.set({ widthPx: 20 });
    expect(apply).toHaveBeenLastCalledWith({ fontSizePx: 20 }, undefined);
    binding.setText({ bold: true });
    expect(apply).toHaveBeenLastCalledWith({ textFormat: { bold: true } }, undefined);
  });
  it("keeps a pen's type and drops a hatch of none", () => {
    const apply = vi.fn();
    const pen = pickedToolSheetBinding({ kind: "pen", color: "#000", widthPx: 2, penType: "pro" }, "pen", apply, true);
    expect(pen.values.penType).toBe("pro");
    const rect = pickedToolSheetBinding({ kind: "pen", color: "#000", widthPx: 2, shapeKind: "rect", hatch: "none" }, "shape-rect", apply, true);
    expect(rect.values.hatch).toBeUndefined();
    expect(rect.values.penType).toBeUndefined();
    rect.set({ widthPx: 6 });
    expect(apply).toHaveBeenLastCalledWith({ widthPx: 6 }, undefined);
  });
});

describe("where the words sit, on the phone", () => {
  const rows = (style: object) => {
    const onStyle = vi.fn();
    const binding = pickedToolSheetBinding(
      { kind: "pen", color: "#000000", widthPx: 1, textKind: "callout", fontSizePx: 16, ...style },
      "callout",
      onStyle,
      true,
    );
    render(<TextAlignRows binding={binding} />);
    return onStyle;
  };
  const button = (name: string) => screen.getByLabelText<HTMLButtonElement>(name);

  it("a callout has both rows, and a snug one can't move up or down", () => {
    const onStyle = rows({ textFormat: { verticalAlign: "middle" }, canMoveUpDown: false });
    expect(button("Align to the top").disabled).toBe(true);
    expect(button("Align to the middle").disabled).toBe(false);
    expect(button("Align to the bottom").disabled).toBe(true);
    fireEvent.click(button("Align right"));
    expect(onStyle).toHaveBeenCalledTimes(1);
    expect(onStyle.mock.calls[0]![0]).toEqual({ textFormat: { textAlign: "right" } });
  });

  it("goes by the box open for typing while there is one", () => {
    const Pair = () => (useMarkTextTyping(false), null);
    const { unmount } = render(<Pair />);
    rows({ textFormat: { verticalAlign: "middle" }, canMoveUpDown: true });
    expect(button("Align to the top").disabled).toBe(true);
    act(unmount);
    expect(button("Align to the top").disabled).toBe(false);
  });

  it("a taller one takes every spot", () => {
    const onStyle = rows({ textFormat: { verticalAlign: "middle" }, canMoveUpDown: true });
    fireEvent.click(button("Align to the top"));
    expect(onStyle.mock.calls[0]![0]).toEqual({ textFormat: { verticalAlign: "top" } });
  });
});
