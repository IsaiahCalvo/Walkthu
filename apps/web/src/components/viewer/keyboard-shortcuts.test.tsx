// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KeyboardShortcutsSheet } from "./keyboard-shortcuts-sheet";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
} from "./keyboard-shortcuts";
import { VIEWER_TOOL_HOTKEYS } from "./viewer-hotkeys";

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
});
