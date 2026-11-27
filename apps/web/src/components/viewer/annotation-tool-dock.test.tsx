// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveStamps = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/account-actions", () => ({ saveCustomStampsAction: saveStamps }));
import { AnnotationToolDock } from "./annotation-tool-dock";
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
    fireEvent.click(screen.getByRole("button", { name: "Words in middle" }));
    expect(store.getState().callout.textFormat).toEqual({ verticalAlign: "middle" });
    fireEvent.click(screen.getByRole("button", { name: "Words at top" }));
    fireEvent.click(screen.getByRole("button", { name: "Font" }));
    fireEvent.click(screen.getByRole("option", { name: "Times New Roman" }));
    expect(store.getState().callout.textFormat).toEqual({ fontFamily: "Times New Roman" });

    fireEvent.click(screen.getByRole("button", { name: "Box fill and border" }));
    fireEvent.click(screen.getByRole("option", { name: "Box fill #FFF340" }));
    fireEvent.click(screen.getByRole("option", { name: "No border" }));
    expect(store.getState().callout.textFormat).toEqual({
      fontFamily: "Times New Roman",
      fillColor: "#fff340",
      borderOpacity: 0,
    });
    // No border: the width choice is off until a border comes back.
    expect((screen.getByRole("button", { name: "Border width 2" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Default border" }));
    fireEvent.click(screen.getByRole("button", { name: "Border width 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Default fill" }));
    expect(store.getState().callout.textFormat).toEqual({ fontFamily: "Times New Roman", borderWidth: 2 });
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
    const { setCustomStamps, getStampChoice } = await import("./stroke-layer/stamp-tool");
    setCustomStamps([]);
    saveStamps.mockResolvedValue({ ok: true, preferences: {} });
    render(<AnnotationToolDock activeTool="stamp" />);
    fireEvent.click(screen.getByTestId("stamp-picker-button"));
    fireEvent.change(screen.getByRole("textbox", { name: "New stamp words" }), {
      target: { value: "  Card reader " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(saveStamps).toHaveBeenCalledWith(["Card reader"]);
    expect(getStampChoice().text).toBe("Card reader");
    expect(screen.getByRole("option", { name: "Card reader" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove stamp Card reader" }));
    expect(saveStamps).toHaveBeenLastCalledWith([]);
    expect(screen.queryByRole("option", { name: "Card reader" })).toBeNull();
  });

  it("puts the list back when the save fails", async () => {
    const { setCustomStamps } = await import("./stroke-layer/stamp-tool");
    setCustomStamps([]);
    saveStamps.mockResolvedValue({ ok: false, reason: "offline" });
    render(<AnnotationToolDock activeTool="stamp" />);
    fireEvent.click(screen.getByTestId("stamp-picker-button"));
    fireEvent.change(screen.getByRole("textbox", { name: "New stamp words" }), {
      target: { value: "NVR" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.queryByRole("option", { name: "NVR" })).toBeNull();
  });
});
