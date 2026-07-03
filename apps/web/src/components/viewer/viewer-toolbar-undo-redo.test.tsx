// @vitest-environment jsdom
//
// Undo/redo toolbar controls: buttons reflect availability published on the
// command bus and dispatch requests back through it. This is the toolbar half
// of the StrokeLayer↔toolbar bridge (they are siblings in walkthrough-viewer,
// so they talk over the window-scoped bus rather than props).

import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ViewerToolbar } from "./viewer-toolbar";
import {
  onUndoRedoRequest,
  publishUndoRedoState,
  type UndoRedoRequest,
} from "./stroke-layer/undo-command-bus";

describe("ViewerToolbar — undo/redo controls", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders undo/redo buttons disabled until the stack publishes availability", () => {
    render(<ViewerToolbar activeTool="select" onToolChange={() => {}} />);
    const undo = screen.getByRole("button", { name: "Undo" });
    const redo = screen.getByRole("button", { name: "Redo" });
    // Nothing committed yet → both disabled.
    expect(undo.getAttribute("data-disabled")).toBe("true");
    expect(redo.getAttribute("data-disabled")).toBe("true");

    act(() => publishUndoRedoState({ canUndo: true, canRedo: false }));
    expect(undo.getAttribute("data-disabled")).toBe("false");
    expect(redo.getAttribute("data-disabled")).toBe("true");
  });

  it("dispatches undo/redo requests on click", () => {
    render(<ViewerToolbar activeTool="select" onToolChange={() => {}} />);
    const requests: UndoRedoRequest[] = [];
    const off = onUndoRedoRequest((r) => requests.push(r));

    act(() => publishUndoRedoState({ canUndo: true, canRedo: true }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    off();

    expect(requests).toEqual(["undo", "redo"]);
  });

  it("does not dispatch when the button is disabled", () => {
    render(<ViewerToolbar activeTool="select" onToolChange={() => {}} />);
    const requests: UndoRedoRequest[] = [];
    const off = onUndoRedoRequest((r) => requests.push(r));

    // No availability published → disabled buttons ignore clicks.
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    off();
    expect(requests).toEqual([]);
  });
});
