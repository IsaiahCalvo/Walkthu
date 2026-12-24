// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KeyboardShortcutsSheet } from "./keyboard-shortcuts-sheet";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
} from "./keyboard-shortcuts";
import { eventChord, remapKeyDown, resetShortcutsForTest } from "./shortcut-bindings";
import { resetToolKeysForTest } from "./tool-key-bindings";
import { VIEWER_TOOL_HOTKEYS, getViewerToolHotkey } from "./viewer-hotkeys";

beforeEach(() => {
  window.localStorage.clear();
  resetToolKeysForTest();
  resetShortcutsForTest();
});
afterEach(cleanup);

describe("keyboard shortcuts", () => {
  it("lists every tool key the viewer handles", () => {
    const tools = keyboardShortcutSections().find((s) => s.title === "Tools")!;
    for (const key of Object.keys(VIEWER_TOOL_HOTKEYS)) {
      expect(tools.rows.some((row) => row.tool && row.chords[0]?.chord === key)).toBe(true);
    }
  });

  it("opens with ? or Mod + /", () => {
    const base = { ctrlKey: false, metaKey: false, altKey: false };
    expect(isKeyboardShortcutsKey({ ...base, key: "?" })).toBe(true);
    expect(isKeyboardShortcutsKey({ ...base, key: "/", metaKey: true })).toBe(true);
    expect(isKeyboardShortcutsKey({ ...base, key: "/" })).toBe(false);
    expect(isKeyboardShortcutsKey({ ...base, key: "?", altKey: true })).toBe(false);
  });

  it("toggles with ?, ignores ? typed in a text box, and closes with Esc", () => {
    render(
      <>
        <input aria-label="notes" />
        <KeyboardShortcutsSheet />
      </>,
    );
    fireEvent.keyDown(screen.getByLabelText("notes"), { key: "?" });
    expect(screen.queryByTestId("keyboard-shortcuts-sheet")).toBeNull();
    fireEvent.keyDown(window, { key: "?" });
    expect(screen.getByTestId("keyboard-shortcuts-sheet")).toBeTruthy();
    expect(screen.getByText("Undo")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("keyboard-shortcuts-sheet")).toBeNull();
    act(() => {
      window.dispatchEvent(new Event(OPEN_KEYBOARD_SHORTCUTS_EVENT));
    });
    expect(screen.getByTestId("keyboard-shortcuts-sheet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("keyboard-shortcuts-sheet")).toBeNull();
  });

  it("changes a tool key from the list without switching tools", () => {
    let toolKeysSeenByWindow = 0;
    const onWindowKey = () => {
      toolKeysSeenByWindow += 1;
    };
    render(<KeyboardShortcutsSheet />);
    fireEvent.keyDown(window, { key: "?" });
    window.addEventListener("keydown", onWindowKey);
    const penKey = screen.getByRole("button", { name: "Shortcut for Pen" });
    expect(penKey.textContent).toBe("P");
    fireEvent.click(penKey);
    expect(penKey.textContent).toBe("Press keys…");
    fireEvent.keyDown(penKey, { key: "h" });
    expect(screen.getByRole("alert").textContent).toBe("This key is already used by Highlighter.");
    fireEvent.keyDown(penKey, { key: "j" });
    window.removeEventListener("keydown", onWindowKey);
    expect(toolKeysSeenByWindow).toBe(0);
    expect(penKey.textContent).toBe("J");
    expect(getViewerToolHotkey("j")).toBe("pen");
    expect(screen.getByTestId("keyboard-shortcuts-sheet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset shortcut for Pen" }));
    expect(screen.getByRole("button", { name: "Shortcut for Pen" }).textContent).toBe("P");
    expect(screen.getByRole("button", { name: "Shortcut for Cloud" }).textContent).toBe("Add key");
  });

  it("changes a key that is not a tool's, keeps it on the device, and puts it back with Reset", () => {
    render(<KeyboardShortcutsSheet />);
    fireEvent.keyDown(window, { key: "?" });
    const box = () => screen.getByRole("button", { name: /^Shortcut for Duplicate: / });
    expect(box().textContent).toBe("Ctrl + D");
    fireEvent.click(box());
    fireEvent.keyDown(box(), { key: "z", code: "KeyZ", ctrlKey: true });
    expect(screen.getByRole("alert").textContent).toBe("This key is already used by Undo.");
    fireEvent.keyDown(box(), { key: "J", code: "KeyJ", ctrlKey: true, shiftKey: true });
    expect(box().textContent).toBe("Ctrl + Shift + J");
    resetShortcutsForTest();
    expect(JSON.parse(window.localStorage.getItem("walkthrough.shortcutKeys")!)).toEqual({ "mod+d": "mod+shift+j" });

    const heard: string[] = [];
    const listen = (event: KeyboardEvent) => heard.push(eventChord(event) ?? "");
    window.addEventListener("keydown", remapKeyDown, true);
    window.addEventListener("keydown", listen);
    fireEvent.keyDown(document.body, { key: "J", code: "KeyJ", ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(document.body, { key: "d", code: "KeyD", ctrlKey: true });
    window.removeEventListener("keydown", remapKeyDown, true);
    window.removeEventListener("keydown", listen);
    // The new key reaches the app as the old one; the old one does nothing.
    expect(heard).toEqual(["mod+d"]);

    fireEvent.click(screen.getByRole("button", { name: "Reset shortcut for Duplicate" }));
    expect(box().textContent).toBe("Ctrl + D");
    expect(JSON.parse(window.localStorage.getItem("walkthrough.shortcutKeys")!)).toEqual({});
  });

  it("refuses the browser's own keys, and leaves mouse and named keys fixed", () => {
    render(<KeyboardShortcutsSheet />);
    fireEvent.keyDown(window, { key: "?" });
    const box = screen.getByRole("button", { name: /^Shortcut for Search text: / });
    fireEvent.click(box);
    fireEvent.keyDown(box, { key: "w", code: "KeyW", ctrlKey: true });
    expect(screen.getByRole("alert").textContent).toBe("This key is used by your browser.");
    expect(screen.queryByRole("button", { name: /^Shortcut for Hold to pan/ })).toBeNull();
    expect(screen.getByText("Hold to pan")).toBeTruthy();
  });

  it("no tool takes a key another shortcut was given", () => {
    render(<KeyboardShortcutsSheet />);
    fireEvent.keyDown(window, { key: "?" });
    const box = screen.getByRole("button", { name: /^Shortcut for Print: / });
    fireEvent.click(box);
    fireEvent.keyDown(box, { key: "j", code: "KeyJ" });
    const pen = screen.getByRole("button", { name: "Shortcut for Pen" });
    fireEvent.click(pen);
    fireEvent.keyDown(pen, { key: "j", code: "KeyJ" });
    expect(screen.getByRole("alert").textContent).toBe("This key is already used by Print.");
    expect(getViewerToolHotkey("j")).toBeNull();
  });
});
