import { describe, expect, it } from "vitest";
import { isClickOutsideDialog } from "./share-modal-behavior";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";
import { VIEWER_TOOLS } from "./viewer-toolbar";
import { FIT_OPTIONS, normalizePageNumberInput } from "./zoom-controls";
import {
  VIEWER_TOOL_HOTKEYS,
  getViewerToolHotkey,
  isSelectAllHotkey,
  isSpacePanHotkey,
} from "./viewer-hotkeys";

describe("viewer toolbar icon contract", () => {
  it("uses the approved tool order and icons", () => {
    expect(VIEWER_TOOLS.map((tool) => [tool.id, tool.label, tool.icon])).toEqual([
      ["select", "Select", "survey-select"],
      ["pan", "Pan", "survey-pan"],
      ["place-node", "Node", "record-node"],
      ["pen", "Pen", "survey-pen"],
      ["highlighter", "Highlighter", "survey-highlighter"],
      ["eraser", "Eraser", "survey-eraser-ccw"],
      ["shape-rect", "Rectangle", "shape-rect"],
      ["shape-ellipse", "Ellipse", "shape-ellipse"],
      ["shape-polygon", "Polygon", "shape-polygon"],
      ["shape-cloud", "Cloud", "shape-cloud"],
      ["shape-polyline", "Polyline", "shape-polyline"],
      ["shape-line", "Line", "shape-line"],
      ["shape-arrow", "Arrow", "shape-arrow"],
      ["measure-length", "Length", "measure-length"],
      ["measure-area", "Area", "measure-area"],
      ["measure-perimeter", "Perimeter", "measure-perimeter"],
      ["measure-angle", "Angle", "measure-angle"],
      ["text", "Text", "survey-text"],
      ["callout", "Callout", "survey-callout"],
      ["stamp", "Stamp", "stamp"],
      ["text-highlight", "Highlight text", "text-highlight"],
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
      m: "pan",
      v: "select",
      n: "place-node",
      p: "pen",
      h: "highlighter",
      e: "eraser",
      r: "shape-rect",
      o: "shape-ellipse",
      g: "shape-polygon",
      k: "shape-polyline",
      l: "shape-line",
      a: "shape-arrow",
      t: "text",
      q: "callout",
    });
    expect(getViewerToolHotkey("V")).toBe("select");
    expect(getViewerToolHotkey("n")).toBe("place-node");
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
