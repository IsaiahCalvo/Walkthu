// @vitest-environment jsdom

import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveStamps = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/account-actions", () => ({ saveCustomStampsAction: saveStamps }));
import type { HatchPattern } from "@/lib/markup-geometry/hatch";
import { StampPickerCard } from "./stamp-picker-card";
import { AnnotationToolDock, HatchControl } from "./annotation-tool-dock";
import { setTextFormattingShown } from "./text-tool-settings";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";

describe("AnnotationToolDock", () => {
  afterEach(cleanup);
  beforeEach(() => {
    const store = getStrokeStyleStore();
    store.setPenStyle({ color: "#000000", opacity: 1, widthPx: 2 });
    store.setHighlighterStyle({ color: "#fde047", opacity: 0.4, widthPx: 12 });
    store.setEraserSettings({ mode: "partial", radiusPx: 12 });
  });

  it("changes pen color and width with Survey's discs and size card", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="pen" />);

    fireEvent.click(screen.getByRole("button", { name: "Red" }));
    expect(store.getState().pen.color).toBe("#ff0000");

    fireEvent.click(screen.getByRole("button", { name: "Custom color" }));
    expect(screen.getByTestId("compact-color-picker")).toBeTruthy();

    // The card picks points, as Survey's does; marks keep page px (6 pt = 8 px).
    fireEvent.click(screen.getByRole("button", { name: /^Width: [\d.]+ pt$/ }));
    fireEvent.click(screen.getByRole("option", { name: "6" }));
    expect(store.getState().pen.widthPx).toBe(8);
  });

  it("changes eraser mode and size", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="eraser" />);

    fireEvent.click(screen.getByRole("button", { name: "Full Eraser" }));
    expect(store.getState().eraser.mode).toBe("entire");
    fireEvent.click(screen.getByRole("button", { name: /^Size: \d+ pt$/ }));
    fireEvent.click(screen.getByRole("option", { name: "48" }));
    expect(store.getState().eraser.radiusPx).toBe(24);
  });

  it("sets a line's ends from Survey's Endings card", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="shape-line" />);
    fireEvent.click(screen.getByRole("button", { name: /^Endings/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Square" }));
    expect(store.getState().shapes["shape-line"].startArrowhead).toBe("square");
    fireEvent.click(screen.getByRole("button", { name: "End" }));
    fireEvent.click(screen.getByRole("button", { name: "All endings" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Diamond" })[0]!);
    expect(store.getState().shapes["shape-line"].endArrowhead).toBe("diamond");
    // The pen's own style is untouched.
    expect(store.getState().pen.startArrowhead).toBeUndefined();
  });

  it("picks a text box's font, fill and border", () => {
    const store = getStrokeStyleStore();
    store.setCalloutStyle({ textFormat: undefined });
    render(<AnnotationToolDock activeTool="callout" />);
    // The box's look first; Aa swaps the row to the words, as Survey.
    fireEvent.click(screen.getByRole("button", { name: "Edit text" }));
    fireEvent.click(screen.getByRole("button", { name: "Font" }));
    fireEvent.click(screen.getByRole("option", { name: "Times New Roman" }));
    expect(store.getState().callout.textFormat).toEqual({ fontFamily: "Times New Roman" });
    // A callout fits its words, so there is no top, middle or bottom.
    expect(screen.queryByRole("button", { name: "Align to the middle" })).toBeNull();
    act(() => setTextFormattingShown(false));
    expect(screen.getByRole("button", { name: /^Style: / })).toBeTruthy();
    store.setCalloutStyle({ textFormat: undefined });
  });

  it("uses pen settings for shapes", () => {
    render(<AnnotationToolDock activeTool="shape-arrow" />);
    expect(screen.getByRole("group", { name: "Color" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Style: Solid" })).toBeTruthy();
  });
});

describe("Stamp picker: your own words", () => {
  afterEach(cleanup);
  it("adds a word, picks it, saves it to the account and can remove it", async () => {
    const { setCustomStamps, getPickedStamp } = await import("./stroke-layer/stamp-tool");
    setCustomStamps([]);
    saveStamps.mockResolvedValue({ ok: true, preferences: {} });
    render(<StampPickerCard walkthroughId="walk-a" onClose={() => {}} />);
    fireEvent.change(screen.getByRole("textbox", { name: "New stamp words" }), {
      target: { value: "  Card reader " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(saveStamps).toHaveBeenCalledWith(["Card reader"]);
    expect(getPickedStamp()).toBe("Card reader");
    expect(screen.getByRole("option", { name: "Card reader" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove stamp Card reader" }));
    expect(saveStamps).toHaveBeenLastCalledWith([]);
    expect(screen.queryByRole("option", { name: "Card reader" })).toBeNull();
  });

  it("puts the list back when the save fails", async () => {
    const { setCustomStamps } = await import("./stroke-layer/stamp-tool");
    setCustomStamps([]);
    saveStamps.mockResolvedValue({ ok: false, reason: "offline" });
    render(<StampPickerCard walkthroughId="walk-a" onClose={() => {}} />);
    fireEvent.change(screen.getByRole("textbox", { name: "New stamp words" }), {
      target: { value: "NVR" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.queryByRole("option", { name: "NVR" })).toBeNull();
  });
});

describe("markup style editing", () => {
  afterEach(cleanup);

  it("allows replacing a cloud bump size without inserting a leading 1 or saving a blank field", () => {
    const store = getStrokeStyleStore();
    store.setToolStyle("shape-rect", { lineStyle: "cloud", cloudIntensity: 8 });
    render(<AnnotationToolDock activeTool="shape-rect" />);
    const input = screen.getByLabelText<HTMLInputElement>("Cloud bump size");
    const size = () => store.getState().shapes["shape-rect"].cloudIntensity;
    fireEvent.change(input, { target: { value: "" } });
    expect(input.value).toBe("");
    expect(size()).toBe(8);
    fireEvent.change(input, { target: { value: input.value + "6" } });
    expect(size()).toBe(6);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(input.value).toBe("6");
    fireEvent.change(input, { target: { value: "25" } });
    expect(size()).toBe(20);
  });

  it("toggles text styles independently and keeps the current font size while changing both alignments", () => {
    const store = getStrokeStyleStore();
    store.setTextStyle({ widthPx: 16, textFormat: undefined });
    render(<AnnotationToolDock activeTool="text" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit text" }));
    const toggle = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    for (const name of ["Bold", "Italic", "Underline", "Strikethrough", "Align center", "Align to the bottom"]) toggle(name);
    expect(store.getState().text).toMatchObject({
      widthPx: 16,
      textFormat: { bold: true, italic: true, underline: true, strike: true, textAlign: "center", verticalAlign: "bottom" },
    });
    toggle("Italic");
    expect(store.getState().text.textFormat?.italic).toBeFalsy();
    expect(store.getState().text.textFormat?.bold).toBe(true);
    toggle("Align left");
    toggle("Align to the top");
    expect(store.getState().text.textFormat?.verticalAlign ?? "top").toBe("top");
    expect(store.getState().text.textFormat?.textAlign ?? "left").toBe("left");
    act(() => setTextFormattingShown(false));
  });

  it("can add and clear a hatch without changing the fill", () => {
    const store = getStrokeStyleStore();
    store.setToolStyle("shape-ellipse", { fillColor: "#ff0000", fillOpacity: 0.4 });
    const Hatch = () => {
      const [value, setValue] = useState<HatchPattern | "none">("none");
      return (
        <HatchControl
          value={value}
          onChange={(hatch) => {
            setValue(hatch);
            store.setToolStyle("shape-ellipse", { hatch: hatch === "none" ? undefined : hatch });
          }}
        />
      );
    };
    render(<Hatch />);
    for (const label of ["Crosshatch", "No hatch"]) {
      fireEvent.click(screen.getByRole("button", { name: /^Hatch:/ }));
      fireEvent.click(screen.getByRole("option", { name: label }));
      const shape = store.getState().shapes["shape-ellipse"];
      expect(shape.hatch).toBe(label === "Crosshatch" ? "crosshatch" : undefined);
      expect(shape).toMatchObject({ fillColor: "#ff0000", fillOpacity: 0.4 });
    }
  });

  it("switches a polyline between curved and straight paths", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="shape-polyline" />);
    const toggle = screen.getByRole("switch", { name: "Curve" });
    fireEvent.click(toggle);
    expect(store.getState().shapes["shape-polyline"].curved).toBe(true);
    fireEvent.click(toggle);
    expect(store.getState().shapes["shape-polyline"].curved).toBeFalsy();
  });
});
