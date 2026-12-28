// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assignShortcut, resetShortcut } from "./keyboard-shortcuts";
import { resetToolKey, resetToolKeysForTest, saveToolKey, toolForKeyEvent, toolKeyFor } from "./tool-key-bindings";
import type { ToolId } from "./viewer-toolbar";
import { getViewerToolHotkey } from "./viewer-hotkeys";

beforeEach(() => {
  window.localStorage.clear();
  resetToolKeysForTest();
});
afterEach(() => window.localStorage.clear());

const assignToolKey = (tool: ToolId, chord: string) => assignShortcut({ chord: "", tool }, chord);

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
  });

  it("gives a keyless tool a key and remembers it after reload", () => {
    expect(assignToolKey("shape-cloud", "y")).toBeNull();
    resetToolKeysForTest();
    expect(getViewerToolHotkey("y")).toBe("shape-cloud");
  });

  it("takes a key combination too, as in Survey", () => {
    expect(assignToolKey("shape-cloud", "mod+shift+k")).toBeNull();
    expect(toolForKeyEvent(new KeyboardEvent("keydown", { key: "K", code: "KeyK", ctrlKey: true, shiftKey: true }))).toBe("shape-cloud");
    expect(toolForKeyEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK" }))).toBe("shape-polyline");
  });

  it("refuses a key something else uses, a browser key and a key with no letter", () => {
    expect(assignToolKey("pan", "p")).toBe("This key is already used by Pen.");
    expect(assignToolKey("pan", "mod+z")).toBe("This key is already used by Undo.");
    expect(assignToolKey("pan", "mod+w")).toBe("This key is used by your browser.");
    expect(assignToolKey("pan", "!")).toBe("Press a letter or a key combination.");
    // Select's Shift key moves with it, and Shift + S is the snapping switch.
    expect(assignToolKey("select", "s")).toBe("This key is already used by Turn snapping on or off.");
    expect(getViewerToolHotkey("p")).toBe("pen");
  });

  it("lets a freed default key go to another tool, then blocks the reset", () => {
    assignToolKey("pen", "j");
    expect(assignToolKey("shape-cloud", "p")).toBeNull();
    expect(getViewerToolHotkey("p")).toBe("shape-cloud");
    expect(resetShortcut({ chord: "p", tool: "pen" })).toMatch(/^The default key is used/);
    resetToolKey("shape-cloud");
    expect(resetShortcut({ chord: "p", tool: "pen" })).toBeNull();
    expect(getViewerToolHotkey("p")).toBe("pen");
    expect(getViewerToolHotkey("j")).toBeNull();
  });

  it("keeps a key an earlier version removed", () => {
    saveToolKey("eraser", "");
    resetToolKeysForTest();
    expect(getViewerToolHotkey("e")).toBeNull();
    resetToolKey("eraser");
    expect(getViewerToolHotkey("e")).toBe("eraser");
  });

  it("ignores saved junk", () => {
    window.localStorage.setItem("walkthrough.toolKeys", JSON.stringify({ pen: "toolong", eraser: 4 }));
    resetToolKeysForTest();
    expect(getViewerToolHotkey("p")).toBe("pen");
    expect(getViewerToolHotkey("e")).toBe("eraser");
  });
});
