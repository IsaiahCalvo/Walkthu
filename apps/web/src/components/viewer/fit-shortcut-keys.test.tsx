// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fitShortcutFor, useFitShortcutKeys, zoomShortcutFor } from "./fit-shortcut-keys";
import { keyboardShortcutSections } from "./keyboard-shortcuts";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

const handlers = () => ({ onFitPage: vi.fn(), onFitWidth: vi.fn(), onFitHeight: vi.fn() });

function Harness(props: { enabled: boolean; onZoomIn?: () => void; onZoomOut?: () => void } & ReturnType<typeof handlers>) {
  useFitShortcutKeys(props);
  return (
    <div>
      <input aria-label="field" />
      <textarea aria-label="notes" />
      <div aria-label="editor" contentEditable suppressContentEditableWarning />
    </div>
  );
}

function press(target: EventTarget, key: string, init: KeyboardEventInit = { ctrlKey: true }) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe("fit keys (Nightly suite-match)", () => {
  it("reads ⌘/Ctrl+0, 1, 2 as Survey does, and nothing else", () => {
    const base = { ctrlKey: false, metaKey: false, altKey: false };
    expect(fitShortcutFor({ ...base, key: "0", ctrlKey: true })).toBe("fit-page");
    expect(fitShortcutFor({ ...base, key: "1", metaKey: true })).toBe("fit-width");
    expect(fitShortcutFor({ ...base, key: "2", ctrlKey: true })).toBe("fit-height");
    expect(fitShortcutFor({ ...base, key: "3", ctrlKey: true })).toBeNull();
    expect(fitShortcutFor({ ...base, key: "0" })).toBeNull();
    expect(fitShortcutFor({ ...base, key: "0", ctrlKey: true, altKey: true })).toBeNull();
  });

  it("reads ⌘/Ctrl with = + or - as one zoom step, as Survey does", () => {
    const base = { ctrlKey: false, metaKey: false, altKey: false };
    expect(zoomShortcutFor({ ...base, key: "=", metaKey: true })).toBe("zoom-in");
    expect(zoomShortcutFor({ ...base, key: "+", ctrlKey: true })).toBe("zoom-in");
    expect(zoomShortcutFor({ ...base, key: "-", ctrlKey: true })).toBe("zoom-out");
    expect(zoomShortcutFor({ ...base, key: "0", ctrlKey: true })).toBe("fit-page");
    expect(zoomShortcutFor({ ...base, key: "-" })).toBeNull();
    expect(zoomShortcutFor({ ...base, key: "=", ctrlKey: true, altKey: true })).toBeNull();
  });

  it("zooms one step in and out and takes the key from the browser", () => {
    const h = { ...handlers(), onZoomIn: vi.fn(), onZoomOut: vi.fn() };
    render(<Harness enabled {...h} />);
    expect(press(document.body, "=", { metaKey: true }).defaultPrevented).toBe(true);
    expect(h.onZoomIn).toHaveBeenCalledTimes(1);
    expect(press(document.body, "-").defaultPrevented).toBe(true);
    expect(h.onZoomOut).toHaveBeenCalledTimes(1);
  });

  it("fits and takes the key from the browser", () => {
    const h = handlers();
    render(<Harness enabled {...h} />);
    const zero = press(document.body, "0");
    expect(h.onFitPage).toHaveBeenCalledTimes(1);
    expect(zero.defaultPrevented).toBe(true);
    expect(press(document.body, "1", { metaKey: true }).defaultPrevented).toBe(true);
    expect(h.onFitWidth).toHaveBeenCalledTimes(1);
    press(document.body, "2");
    expect(h.onFitHeight).toHaveBeenCalledTimes(1);
  });

  it("leaves the keys alone while typing in a field, a text box or editable text", () => {
    const h = handlers();
    const { getByLabelText } = render(<Harness enabled {...h} />);
    for (const label of ["field", "notes", "editor"]) {
      const target = getByLabelText(label);
      (target as HTMLElement).focus();
      const event = press(target, "1");
      expect(event.defaultPrevented).toBe(false);
    }
    expect(h.onFitWidth).not.toHaveBeenCalled();
  });

  it("leaves the keys to an open modal", () => {
    const h = handlers();
    render(<Harness enabled {...h} />);
    const modal = document.createElement("div");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    expect(press(document.body, "0").defaultPrevented).toBe(false);
    expect(h.onFitPage).not.toHaveBeenCalled();
  });

  it("flag off (or a viewer kept behind): no fit keys", () => {
    const h = handlers();
    render(<Harness enabled={false} {...h} />);
    fireEvent.keyDown(window, { key: "0", ctrlKey: true });
    expect(press(document.body, "1").defaultPrevented).toBe(false);
    expect(h.onFitPage).not.toHaveBeenCalled();
    expect(h.onFitWidth).not.toHaveBeenCalled();
  });

  it("lists the keys in the shortcut sheet only with the flag", () => {
    const rows = (fitKeys: boolean) =>
      keyboardShortcutSections({ fitKeys })
        .find((s) => s.title === "View")!
        .rows.map((r) => `${r.chords[0].chord} ${r.label}`);
    expect(rows(true)).toEqual(expect.arrayContaining(["mod+0 Fit page", "mod+1 Fit width", "mod+2 Fit height"]));
    expect(rows(false).some((r) => r.includes(" Fit "))).toBe(false);
    expect(keyboardShortcutSections()).toEqual(keyboardShortcutSections({ fitKeys: true }));
  });
});
