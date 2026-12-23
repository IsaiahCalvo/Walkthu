// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KeyboardShortcutsSheet } from "./keyboard-shortcuts-sheet";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
} from "./keyboard-shortcuts";
import { resetToolKeysForTest } from "./tool-key-bindings";
import { VIEWER_TOOL_HOTKEYS, getViewerToolHotkey } from "./viewer-hotkeys";

beforeEach(() => {
  window.localStorage.clear();
  resetToolKeysForTest();
});
afterEach(cleanup);

describe("keyboard shortcuts", () => {
  it("lists every tool key the viewer handles", () => {
    const tools = keyboardShortcutSections().find((s) => s.title === "Tools")!;
    for (const key of Object.keys(VIEWER_TOOL_HOTKEYS)) {
      expect(tools.rows.some((row) => row.keys.join() === key.toUpperCase())).toBe(true);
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
    const penKey = screen.getByRole("button", { name: "Key for Pen" });
    expect(penKey.textContent).toBe("P");
    fireEvent.click(penKey);
    expect(penKey.textContent).toBe("Press a key…");
    fireEvent.keyDown(penKey, { key: "h" });
    expect(screen.getByRole("alert").textContent).toBe("H is already Highlighter.");
    fireEvent.keyDown(penKey, { key: "q" });
    window.removeEventListener("keydown", onWindowKey);
    expect(toolKeysSeenByWindow).toBe(0);
    expect(penKey.textContent).toBe("Q");
    expect(getViewerToolHotkey("q")).toBe("pen");
    expect(screen.getByTestId("keyboard-shortcuts-sheet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset the key for Pen" }));
    expect(screen.getByRole("button", { name: "Key for Pen" }).textContent).toBe("P");
    expect(screen.getByRole("button", { name: "Key for Polyline" }).textContent).toBe("Add key");
  });
});
