import { describe, expect, it } from "vitest";
import { isClickOutsideDialog } from "./share-modal-behavior";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";
import { VIEWER_TOOLS } from "./viewer-toolbar";
import { FIT_OPTIONS, normalizePageNumberInput } from "./zoom-controls";
import {
  VIEWER_TOOL_HOTKEYS,
  getViewerToolHotkey,
  isRedoKeyEvent,
  isSelectAllHotkey,
  isSpacePanHotkey,
  isUndoKeyEvent,
  isUndoRedoKeyEvent,
} from "./viewer-hotkeys";

function keyEvent(
  overrides: Partial<{
    key: string;
    code: string;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  }>,
) {
  return {
    key: "z",
    code: "KeyZ",
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...overrides,
  };
}

describe("viewer toolbar icon contract", () => {
  it("uses the approved tool order and icons", () => {
    expect(VIEWER_TOOLS.map((tool) => [tool.id, tool.label, tool.icon])).toEqual([
      ["select", "Select", "select-option-1"],
      ["pan", "Pan", "pan-option-2"],
      ["place-node", "Node", "record-node"],
      ["pen", "Pen", "survey-pen"],
      ["highlighter", "Highlighter", "survey-highlighter"],
      ["eraser", "Eraser", "survey-eraser-ccw"],
      ["shape-rect", "Rectangle", "shape-rect"],
      ["shape-ellipse", "Ellipse", "shape-ellipse"],
      ["shape-line", "Line", "shape-line"],
      ["shape-arrow", "Arrow", "shape-arrow"],
    ]);
  });

  it("uses one fit dropdown with fit page as the default option", () => {
    expect(FIT_OPTIONS).toEqual([
      { id: "fit-page", label: "Fit Page" },
      { id: "fit-width", label: "Fit Width" },
      { id: "fit-height", label: "Fit Height" },
    ]);
  });

  it("keeps the page indicator input inside the available page range", () => {
    expect(normalizePageNumberInput("A12B", 20)).toBe("12");
    expect(normalizePageNumberInput("999", 20)).toBe("20");
    expect(normalizePageNumberInput("0", 20)).toBe("");
    expect(normalizePageNumberInput("", 20)).toBe("");
  });

  it("uses the requested viewer tool hotkeys", () => {
    expect(VIEWER_TOOL_HOTKEYS).toEqual({
      v: "select",
      n: "place-node",
      p: "pen",
      h: "highlighter",
      e: "eraser",
      r: "shape-rect",
      o: "shape-ellipse",
      l: "shape-line",
      a: "shape-arrow",
    });
    expect(getViewerToolHotkey("V")).toBe("select");
    expect(getViewerToolHotkey("n")).toBe("place-node");
    expect(getViewerToolHotkey("R")).toBe("shape-rect");
    expect(getViewerToolHotkey("o")).toBe("shape-ellipse");
    expect(getViewerToolHotkey("a")).toBe("shape-arrow");
    expect(isSpacePanHotkey(" ", "Space")).toBe(true);
  });

  it("recognizes ctrl/cmd+a as select all without stealing plain a", () => {
    expect(
      isSelectAllHotkey({ key: "a", ctrlKey: true, metaKey: false, altKey: false }),
    ).toBe(true);
    expect(
      isSelectAllHotkey({ key: "A", ctrlKey: false, metaKey: true, altKey: false }),
    ).toBe(true);
    expect(
      isSelectAllHotkey({ key: "a", ctrlKey: false, metaKey: false, altKey: false }),
    ).toBe(false);
    expect(
      isSelectAllHotkey({ key: "a", ctrlKey: true, metaKey: false, altKey: true }),
    ).toBe(false);
  });

  it("recognizes Cmd/Ctrl+Z as undo (no Shift, no Alt)", () => {
    expect(isUndoKeyEvent(keyEvent({ metaKey: true }))).toBe(true);
    expect(isUndoKeyEvent(keyEvent({ ctrlKey: true }))).toBe(true);
    // Shift makes it a redo, not an undo.
    expect(isUndoKeyEvent(keyEvent({ metaKey: true, shiftKey: true }))).toBe(false);
    // Alt disqualifies.
    expect(isUndoKeyEvent(keyEvent({ metaKey: true, altKey: true }))).toBe(false);
    // Bare Z is not undo.
    expect(isUndoKeyEvent(keyEvent({}))).toBe(false);
  });

  it("recognizes all four redo combos (Shift+Z and Y, both Cmd and Ctrl)", () => {
    expect(isRedoKeyEvent(keyEvent({ metaKey: true, shiftKey: true }))).toBe(true);
    expect(isRedoKeyEvent(keyEvent({ ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(isRedoKeyEvent(keyEvent({ metaKey: true, key: "y", code: "KeyY" }))).toBe(true);
    expect(isRedoKeyEvent(keyEvent({ ctrlKey: true, key: "y", code: "KeyY" }))).toBe(true);
    // Plain undo is not redo.
    expect(isRedoKeyEvent(keyEvent({ metaKey: true }))).toBe(false);
  });

  it("uses event.code as a layout-stable fallback for the physical key", () => {
    // A layout that reports a different `key` but the physical Z is held.
    expect(isUndoKeyEvent(keyEvent({ metaKey: true, key: "Ω", code: "KeyZ" }))).toBe(true);
    expect(isUndoRedoKeyEvent(keyEvent({ metaKey: true, key: "Ω", code: "KeyZ" }))).toBe(true);
  });

  it("centers the share modal over the blurred viewer", () => {
    expect(SHARE_MODAL_CLASS).toContain("fixed");
    expect(SHARE_MODAL_CLASS).toContain("left-1/2");
    expect(SHARE_MODAL_CLASS).toContain("top-1/2");
    expect(SHARE_MODAL_CLASS).toContain("-translate-x-1/2");
    expect(SHARE_MODAL_CLASS).toContain("-translate-y-1/2");
  });

  it("only treats clicks outside the share modal box as backdrop clicks", () => {
    const bounds = { left: 100, right: 500, top: 100, bottom: 400 };

    expect(isClickOutsideDialog(bounds, { clientX: 120, clientY: 120 })).toBe(false);
    expect(isClickOutsideDialog(bounds, { clientX: 300, clientY: 250 })).toBe(false);
    expect(isClickOutsideDialog(bounds, { clientX: 90, clientY: 250 })).toBe(true);
    expect(isClickOutsideDialog(bounds, { clientX: 300, clientY: 410 })).toBe(true);
  });
});
