// @vitest-environment jsdom

// The phone's settings drawer is Survey's own (KAL-1064); its rows, sliders and
// samples are tested in Survey. These check what each row saves in Walkthru.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PhoneToolSheet,
  pickedToolSheetBinding,
  toolSheetHasFill,
  toolSheetKind,
  toolSheetLineStyles,
  type ToolSheetTab,
  type ToolSheetValues,
} from "./phone-tool-sheet";
import { ENDING_NAMES, ptToPagePx } from "./markup-style-controls";
import { useMarkTextTyping } from "./text-typing-store";

afterEach(cleanup);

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

const spies = () => ({ set: vi.fn(), setText: vi.fn(), setEraser: vi.fn() });

function open(values: Partial<ToolSheetValues> & { tool: string }, tab: ToolSheetTab = "shape") {
  const to = spies();
  const binding = { values: { color: "#111111", opacity: 1, widthPx: ptToPagePx(4), ...values }, ...to };
  render(<PhoneToolSheet open onClose={vi.fn()} title="Tool" tab={tab} onTab={vi.fn()} binding={binding} />);
  return to;
}
/** A press, with the calls that go out together joined. */
const press = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const radio = (group: string, name: string | RegExp) => within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name });
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

describe("what each row saves", () => {
  it("a color, once, with no opacity of its own", async () => {
    const { set } = open({ tool: "pen", penType: "basic" });
    await press(within(screen.getByRole("group", { name: "Color" })).getAllByRole("button")[1]!);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.calls[0]![0]).toEqual({ color: expect.stringMatching(/^#[0-9a-f]{6}$/) });
  });

  it("a fill on a shape that had none comes in solid", async () => {
    const { set } = open({ tool: "shape-rect" });
    await press(screen.getByRole("tab", { name: "Fill color" }));
    await press(within(screen.getByRole("group", { name: "Fill color" })).getAllByRole("button")[1]!);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.calls[0]![0]).toEqual({ fillColor: expect.stringMatching(/^#/), fillOpacity: 1 });
  });

  it("a typed width, kept inside 1 to 150 pt", () => {
    const { set } = open({ tool: "shape-line" });
    type(screen.getByRole("textbox", { name: "Width" }), "300");
    expect(set).toHaveBeenCalledWith({ widthPx: ptToPagePx(150) });
  });

  it("a line style, and the bump size a cloud has", async () => {
    const { set } = open({ tool: "shape-rect", lineStyle: "cloud", cloudIntensity: 2 });
    expect(screen.getByRole("slider", { name: /bump/i })).toBeTruthy();
    await press(radio("Stroke style", "Dashed"));
    expect(set).toHaveBeenCalledWith({ lineStyle: "dashed" });
  });

  it("a polyline's curve", async () => {
    const { set } = open({ tool: "shape-polyline" });
    await press(screen.getByRole("button", { name: /curve/i }));
    expect(set).toHaveBeenCalledWith({ curved: true });
  });

  it("each end of a line on its own", async () => {
    const { set } = open({ tool: "shape-arrow", startArrowhead: "none", endArrowhead: "solidTriangle" });
    const side = (name: string) => within(screen.getByRole("group", { name })).getByRole("button", { name: ENDING_NAMES.openCircle });
    await press(side("End ending"));
    expect(set).toHaveBeenLastCalledWith({ endArrowhead: "openCircle" });
    await press(within(screen.getByRole("group", { name: "Which end" })).getAllByRole("button")[0]!);
    await press(side("Start ending"));
    expect(set).toHaveBeenLastCalledWith({ startArrowhead: "openCircle" });
  });

  it("the eraser's mode and size", async () => {
    const { setEraser } = open({ tool: "eraser", eraser: { radiusPx: 8, mode: "partial" } });
    await press(radio("Eraser mode", /full/i));
    expect(setEraser).toHaveBeenCalledWith({ mode: "entire" });
    type(screen.getByRole("textbox", { name: /size/i }), "24");
    expect(setEraser).toHaveBeenLastCalledWith({ radiusPx: 12 });
  });

  it("a text box's border in its own format, and its words' look", async () => {
    const { setText } = open({ tool: "text", textFormat: {} }, "text");
    await press(screen.getByRole("button", { name: "Bold" }));
    expect(setText.mock.calls[0]![0]).toEqual({ bold: true });
    await press(screen.getByRole("button", { name: "Right horizontal alignment" }));
    expect(setText.mock.lastCall![0]).toEqual({ textAlign: "right" });
  });
});

describe("the pen types (KAL-1064): Basic and Pressure, for the Pen and the Highlighter", () => {
  it.each(["pen", "highlighter"])("the %s offers both and saves the pick", async (tool) => {
    const { set } = open({ tool, penType: "basic" });
    const group = screen.getByRole("radiogroup", { name: /type/i });
    expect(within(group).getAllByRole("radio").map((each) => each.textContent)).toEqual(["Basic", "Pressure"]);
    expect(within(group).getByRole("radio", { name: "Basic" }).getAttribute("aria-checked")).toBe("true");
    await press(within(group).getByRole("radio", { name: "Pressure" }));
    expect(set).toHaveBeenCalledWith({ penType: "pro" });
  });
});

describe("where the words sit, on the phone", () => {
  const top = () => screen.getByRole<HTMLButtonElement>("button", { name: "Top vertical alignment" });
  const callout = (canMoveUpDown: boolean) => open({ tool: "callout", textFormat: { verticalAlign: "middle" }, canMoveUpDown }, "text");

  it("a snug callout can't move its words up or down", () => {
    callout(false);
    expect(top().disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Center vertical alignment" }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Bottom vertical alignment" }).disabled).toBe(true);
  });

  it("goes by the box open for typing while there is one", () => {
    const Pair = () => (useMarkTextTyping(false), null);
    const { unmount } = render(<Pair />);
    callout(true);
    expect(top().disabled).toBe(true);
    act(unmount);
    expect(top().disabled).toBe(false);
  });

  it("a taller one takes every spot", async () => {
    const { setText } = callout(true);
    await press(top());
    expect(setText.mock.calls[0]![0]).toEqual({ verticalAlign: "top" });
  });
});
