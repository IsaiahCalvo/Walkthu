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

    fireEvent.click(screen.getByRole("button", { name: "Stroke color" }));
    fireEvent.click(screen.getByRole("option", { name: "#ef4444" }));
    expect(store.getState().pen.color).toBe("#ef4444");

    fireEvent.click(screen.getByRole("button", { name: "Stroke width" }));
    fireEvent.click(screen.getByRole("option", { name: "6" }));
    expect(store.getState().pen.widthPx).toBe(6);

    fireEvent.input(screen.getByRole("slider", { name: "Stroke opacity" }), {
      target: { value: "55" },
    });
    expect(store.getState().pen.opacity).toBe(0.55);

    fireEvent.change(
      screen.getByRole("spinbutton", { name: "Stroke opacity value" }),
      { target: { value: "65" } },
    );
    expect(store.getState().pen.opacity).toBe(0.65);
  });

  it("changes eraser mode and size", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="eraser" />);

    fireEvent.click(screen.getByRole("button", { name: "Whole erase mode" }));
    expect(store.getState().eraser.mode).toBe("entire");
    fireEvent.input(screen.getByRole("slider", { name: "Eraser size" }), {
      target: { value: "28" },
    });
    expect(store.getState().eraser.radiusPx).toBe(28);
  });

  it("uses pen settings for shapes", () => {
    render(<AnnotationToolDock activeTool="shape-arrow" />);
    expect(screen.getByText("Arrow")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stroke color" })).toBeTruthy();
  });
});
