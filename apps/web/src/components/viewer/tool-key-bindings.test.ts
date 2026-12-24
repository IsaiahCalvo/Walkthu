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
    // Pan, Polygon, Polyline and Callout have Survey's keys.
    expect([toolKeyFor("pan"), toolKeyFor("shape-polygon"), toolKeyFor("shape-polyline"), toolKeyFor("callout")]).toEqual(["m", "g", "k", "q"]);
    expect(toolKeyFor("shape-cloud")).toBeNull();
  });

  it("gives a tool a new key and frees its old one", () => {
    expect(assignToolKey("pen", "j")).toBeNull();
    expect(getViewerToolHotkey("j")).toBe("pen");
    expect(getViewerToolHotkey("p")).toBeNull();
    expect(isDefaultToolKey("pen")).toBe(false);
  });

  it("gives a keyless tool a key and remembers it after reload", () => {
    expect(assignToolKey("shape-cloud", "y")).toBeNull();
    resetToolKeysForTest();
    expect(getViewerToolHotkey("y")).toBe("shape-cloud");
  });

  it("refuses a key another tool uses, naming that tool", () => {
    expect(assignToolKey("pan", "p", (tool) => (tool === "pen" ? "Pen" : tool))).toBe(
      "This key is already used by Pen.",
    );
    expect(getViewerToolHotkey("p")).toBe("pen");
    expect(assignToolKey("pan", "!")).toBe("Press a letter or a number.");
  });

  it("lets a freed default key go to another tool, then blocks the reset", () => {
    assignToolKey("pen", "j");
    expect(assignToolKey("shape-cloud", "p")).toBeNull();
    expect(getViewerToolHotkey("p")).toBe("shape-cloud");
    expect(resetToolKey("pen")).toMatch(/^The default key is used by /);
    clearToolKey("shape-cloud");
    expect(resetToolKey("pen")).toBeNull();
    expect(getViewerToolHotkey("p")).toBe("pen");
    expect(getViewerToolHotkey("j")).toBeNull();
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
