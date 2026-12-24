// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KeyboardShortcutsSheet } from "./keyboard-shortcuts-sheet";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
} from "./keyboard-shortcuts";
import "./shortcut-listener";
import { resetShortcutsForTest, saveShortcut } from "./shortcut-remap";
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
    const penKey = screen.getByRole<HTMLInputElement>("textbox", { name: "Shortcut for Pen" });
    expect(penKey.value).toBe("P");
    act(() => penKey.focus());
    expect(penKey.value).toBe("Press keys…");
    fireEvent.keyDown(penKey, { key: "h" });
    expect(screen.getByRole("alert").textContent).toBe("This key is already used (H).");
    fireEvent.keyDown(penKey, { key: "j" });
    window.removeEventListener("keydown", onWindowKey);
    expect(toolKeysSeenByWindow).toBe(0);
    expect(penKey.value).toBe("J");
    expect(getViewerToolHotkey("j")).toBe("pen");
    expect(screen.getByTestId("keyboard-shortcuts-sheet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset shortcut for Pen" }));
    expect(penKey.value).toBe("P");
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Shortcut for Cloud" }).value).toBe("Add key");
  });

  it("changes any other key: the new one does the job, the old one does nothing", () => {
    const seen: string[] = [];
    const onKey = (event: KeyboardEvent) => seen.push(`${event.ctrlKey ? "ctrl+" : ""}${event.key}`);
    window.addEventListener("keydown", onKey);
    render(<KeyboardShortcutsSheet initialOpen />);
    const undo = screen.getByRole<HTMLInputElement>("textbox", { name: "Shortcut for Undo" });
    expect(undo.value).toBe("Ctrl + Z");
    act(() => undo.focus());
    fireEvent.keyDown(undo, { key: "u", ctrlKey: true });
    expect(undo.value).toBe("Ctrl + U");
    fireEvent.keyDown(document.body, { key: "u", code: "KeyU", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "z", code: "KeyZ", ctrlKey: true });
    expect(seen).toEqual(["ctrl+z"]);
    window.removeEventListener("keydown", onKey);
    // Keys the app owns can't be changed.
    expect(screen.queryByRole("textbox", { name: "Shortcut for Nudge" })).toBeNull();
  });

  it("gives a drag its own key: hold it and drag, and the old keys stop", () => {
    render(<div data-testid="viewer-viewport" />);
    const page = screen.getByTestId("viewer-viewport");
    const seen: string[] = [];
    const onPress = (event: Event) => {
      const { ctrlKey, shiftKey } = event as MouseEvent;
      seen.push(`${ctrlKey ? "ctrl " : ""}${shiftKey ? "shift" : ""}`);
    };
    page.addEventListener("pointerdown", onPress);
    const press = (keys: MouseEventInit = {}) =>
      page.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, buttons: 1, ...keys }));
    press({ ctrlKey: true, shiftKey: true });
    saveShortcut("mod+shift+drag", "z");
    press({ ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(page, { key: "z", code: "KeyZ" });
    press();
    fireEvent.keyUp(page, { key: "z", code: "KeyZ" });
    press();
    expect(seen).toEqual(["ctrl shift", "", "ctrl shift", ""]);
  });
});
