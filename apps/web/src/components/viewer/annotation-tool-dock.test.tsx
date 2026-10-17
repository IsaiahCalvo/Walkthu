// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

  it("changes pen color, width, and opacity", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="pen" />);

    fireEvent.click(screen.getByRole("button", { name: "Color" }));
    fireEvent.click(screen.getByRole("button", { name: "#FF0000" }));
    expect(store.getState().pen.color).toBe("#FF0000");

    fireEvent.click(screen.getByRole("button", { name: "Width: 2 pt" }));
    fireEvent.click(screen.getByRole("option", { name: "6 pt" }));
    expect(store.getState().pen.widthPx).toBe(6);

    fireEvent.click(screen.getByRole("button", { name: "Color" }));
    fireEvent.keyDown(screen.getByRole("slider", { name: "Opacity" }), { key: "ArrowLeft" });
    expect(store.getState().pen.opacity).toBeLessThan(1);

    fireEvent.change(
      screen.getByRole("textbox", { name: "Opacity percentage" }),
      { target: { value: "65" } },
    );
    expect(store.getState().pen.opacity).toBe(0.65);
  });

  it("changes eraser mode and size", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="eraser" />);

    fireEvent.click(screen.getByRole("button", { name: "Whole erase" }));
    expect(store.getState().eraser.mode).toBe("entire");
    fireEvent.click(screen.getByRole("button", { name: "Eraser size: 12 pt" }));
    fireEvent.click(screen.getByRole("option", { name: "24 pt" }));
    expect(store.getState().eraser.radiusPx).toBe(24);
  });

  it("uses pen settings for shapes", () => {
    render(<AnnotationToolDock activeTool="shape-arrow" />);
    expect(screen.getByRole("button", { name: "Color" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Style" })).toBeTruthy();
  });
});
