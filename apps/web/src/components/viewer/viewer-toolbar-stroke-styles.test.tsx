// @vitest-environment jsdom
//
// Toolbar stroke-style flyout contract: pen/highlighter get color + width
// pickers, the eraser gets size + mode controls, and every control writes
// through to the shared stroke-style store the StrokeLayer reads.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_STROKE_STYLE_STATE,
  getStrokeStyleStore,
} from "./stroke-layer/stroke-style-store";
import { ViewerModeProvider } from "./viewer-mode";
import { ViewerToolbar } from "./viewer-toolbar";

function resetStore() {
  const store = getStrokeStyleStore();
  store.setPenStyle({ ...DEFAULT_STROKE_STYLE_STATE.pen });
  store.setHighlighterStyle({ ...DEFAULT_STROKE_STYLE_STATE.highlighter });
  store.setEraserSettings({ ...DEFAULT_STROKE_STYLE_STATE.eraser });
}

describe("ViewerToolbar stroke-style flyout", () => {
  afterEach(() => {
    cleanup();
    resetStore();
    window.localStorage.clear();
  });

  it("shows no panel for non-drawing tools", () => {
    render(<ViewerToolbar activeTool="select" onToolChange={() => {}} />);
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });

  it("pen panel writes color and width to the shared store", () => {
    render(<ViewerToolbar activeTool="pen" onToolChange={() => {}} />);
    const panel = screen.getByTestId("stroke-style-panel");
    expect(panel.getAttribute("data-panel-tool")).toBe("pen");

    fireEvent.click(screen.getByRole("button", { name: "Ink color #ef4444" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Stroke width 8 pixels" }),
    );

    expect(getStrokeStyleStore().getState().pen).toEqual({
      color: "#ef4444",
      widthPx: 8,
    });
    // Highlighter untouched.
    expect(getStrokeStyleStore().getState().highlighter).toEqual(
      DEFAULT_STROKE_STYLE_STATE.highlighter,
    );
  });

  it("highlighter panel writes to the highlighter style only", () => {
    render(<ViewerToolbar activeTool="highlighter" onToolChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Ink color #93c5fd" }));

    expect(getStrokeStyleStore().getState().highlighter.color).toBe("#93c5fd");
    expect(getStrokeStyleStore().getState().pen).toEqual(
      DEFAULT_STROKE_STYLE_STATE.pen,
    );
  });

  it("shape tools reuse the pen color + width store slot", () => {
    render(<ViewerToolbar activeTool="shape-rect" onToolChange={() => {}} />);
    const panel = screen.getByTestId("stroke-style-panel");
    expect(panel.getAttribute("data-panel-tool")).toBe("shape-rect");

    // Pen presets (#ef4444 + 8px) — proves the flyout routes shapes to the pen
    // slot, not the highlighter slot.
    fireEvent.click(screen.getByRole("button", { name: "Ink color #ef4444" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Stroke width 8 pixels" }),
    );

    expect(getStrokeStyleStore().getState().pen).toEqual({
      color: "#ef4444",
      widthPx: 8,
    });
    expect(getStrokeStyleStore().getState().highlighter).toEqual(
      DEFAULT_STROKE_STYLE_STATE.highlighter,
    );
  });

  it("eraser panel adjusts mode and radius", () => {
    render(<ViewerToolbar activeTool="eraser" onToolChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Whole erase mode" }));
    fireEvent.change(screen.getByTestId("eraser-radius-slider"), {
      target: { value: "24" },
    });

    expect(getStrokeStyleStore().getState().eraser).toEqual({
      radiusPx: 24,
      mode: "entire",
    });
  });

  it("never renders a style panel in readonly mode", () => {
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="pen" onToolChange={() => {}} />
      </ViewerModeProvider>,
    );
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });
});
