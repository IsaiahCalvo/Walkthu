// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assignToolKey,
  clearToolKey,
  isDefaultToolKey,
  resetToolKey,
  resetToolKeysForTest,
  toolKeyFor,
} from "./tool-key-bindings";
import { getViewerToolHotkey } from "./viewer-hotkeys";

beforeEach(() => {
  window.localStorage.clear();
  resetToolKeysForTest();
});
afterEach(() => window.localStorage.clear());

describe("tool keys", () => {
  it("starts with the default keys", () => {
    expect(getViewerToolHotkey("P")).toBe("pen");
    expect(toolKeyFor("shape-polyline")).toBeNull();
  });

  it("gives a tool a new key and frees its old one", () => {
    expect(assignToolKey("pen", "q")).toBeNull();
    expect(getViewerToolHotkey("q")).toBe("pen");
    expect(getViewerToolHotkey("p")).toBeNull();
    expect(isDefaultToolKey("pen")).toBe(false);
  });

  it("gives a keyless tool a key and remembers it after reload", () => {
    expect(assignToolKey("shape-polyline", "y")).toBeNull();
    resetToolKeysForTest();
    expect(getViewerToolHotkey("y")).toBe("shape-polyline");
  });

  it("refuses a key another tool uses, naming that tool", () => {
    expect(assignToolKey("pan", "p", (tool) => (tool === "pen" ? "Pen" : tool))).toBe(
      "P is already Pen.",
    );
    expect(getViewerToolHotkey("p")).toBe("pen");
    expect(assignToolKey("pan", "!")).toBe("Press a letter or a number.");
  });

  it("lets a freed default key go to another tool, then blocks the reset", () => {
    assignToolKey("pen", "q");
    expect(assignToolKey("shape-polyline", "p")).toBeNull();
    expect(getViewerToolHotkey("p")).toBe("shape-polyline");
    expect(resetToolKey("pen")).toMatch(/^P is now/);
    clearToolKey("shape-polyline");
    expect(resetToolKey("pen")).toBeNull();
    expect(getViewerToolHotkey("p")).toBe("pen");
    expect(getViewerToolHotkey("q")).toBeNull();
  });

  it("removes a default key and keeps it removed", () => {
    clearToolKey("eraser");
    expect(getViewerToolHotkey("e")).toBeNull();
    resetToolKeysForTest();
    expect(getViewerToolHotkey("e")).toBeNull();
    expect(resetToolKey("eraser")).toBeNull();
    expect(getViewerToolHotkey("e")).toBe("eraser");
  });

  it("ignores saved junk", () => {
    window.localStorage.setItem("walkthrough.toolKeys", JSON.stringify({ pen: "toolong", eraser: 4 }));
    resetToolKeysForTest();
    expect(getViewerToolHotkey("p")).toBe("pen");
    expect(getViewerToolHotkey("e")).toBe("eraser");
  });
});
