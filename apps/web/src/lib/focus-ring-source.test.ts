// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusSourceFromKey, installFocusRingSource } from "./focus-ring-source";

const key = (k: string, mods: Partial<KeyboardEventInit> = {}) =>
  new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods });

describe("focus ring source", () => {
  let stop: (() => void) | null = null;

  afterEach(() => {
    stop?.();
    stop = null;
    document.documentElement.removeAttribute("data-focus-ring");
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("reads Tab as keyboard, arrows as maybe, shortcuts as nothing", () => {
    expect(focusSourceFromKey(key("Tab"))).toBe("keyboard");
    expect(focusSourceFromKey(key("ArrowDown"))).toBe("maybe-keyboard");
    expect(focusSourceFromKey(key("v"))).toBeNull();
    expect(focusSourceFromKey(key("Escape"))).toBeNull();
    expect(focusSourceFromKey(key("Tab", { ctrlKey: true }))).toBeNull();
  });

  it("sets no attribute until the first input", () => {
    stop = installFocusRingSource(window);
    expect(document.documentElement.hasAttribute("data-focus-ring")).toBe(false);
  });

  it("a press turns rings off and a shortcut key leaves them off", () => {
    stop = installFocusRingSource(window);
    window.dispatchEvent(new Event("pointerdown"));
    expect(document.documentElement.getAttribute("data-focus-ring")).toBe("pointer");
    window.dispatchEvent(key("v"));
    window.dispatchEvent(key("Escape"));
    expect(document.documentElement.getAttribute("data-focus-ring")).toBe("pointer");
  });

  it("Tab turns rings on", () => {
    stop = installFocusRingSource(window);
    window.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(key("Tab"));
    expect(document.documentElement.getAttribute("data-focus-ring")).toBe("keyboard");
  });

  it("an arrow key counts only when it moves focus", () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<button id="a">A</button><button id="b">B</button>';
    const a = document.getElementById("a") as HTMLButtonElement;
    const b = document.getElementById("b") as HTMLButtonElement;
    stop = installFocusRingSource(window);
    window.dispatchEvent(new Event("pointerdown"));
    a.focus();

    window.dispatchEvent(key("ArrowDown"));
    vi.runAllTimers();
    expect(document.documentElement.getAttribute("data-focus-ring")).toBe("pointer");

    window.dispatchEvent(key("ArrowDown"));
    b.focus();
    vi.runAllTimers();
    expect(document.documentElement.getAttribute("data-focus-ring")).toBe("keyboard");
  });

  it("stops listening when asked", () => {
    stop = installFocusRingSource(window);
    stop();
    stop = null;
    window.dispatchEvent(new Event("pointerdown"));
    expect(document.documentElement.hasAttribute("data-focus-ring")).toBe(false);
  });
});
