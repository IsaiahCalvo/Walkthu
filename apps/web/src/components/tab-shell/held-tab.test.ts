// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heldTab, watchLostEnd } from "./held-tab";

const touch = { type: "touchstart" } as Event;

describe("heldTab", () => {
  const still = { activatorEvent: touch, delta: { x: 1, y: 2 } };
  it("opens after a slow tap and shows the menu after a hold", () => {
    expect(heldTab(still, 100)).toBe("open");
    expect(heldTab(still, 400)).toBe("menu");
  });
  it("counts from where the list lifts", () => {
    expect(heldTab(still, 40, 300)).toBe("open");
    expect(heldTab(still, 100, 300)).toBe("menu");
  });
  it("leaves a pull and a mouse alone", () => {
    expect(heldTab({ ...still, delta: { x: 20, y: 0 } }, 10)).toBeNull();
    expect(heldTab({ ...still, activatorEvent: { type: "mousedown" } as Event }, 10)).toBeNull();
  });
});

describe("watchLostEnd", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("speaks up once when the finger is up and the lift never ended", () => {
    const lost = vi.fn();
    watchLostEnd({ activatorEvent: touch }, () => false, lost);
    vi.runAllTimers();
    expect(lost).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("touchend"));
    window.dispatchEvent(new Event("touchend"));
    vi.runAllTimers();
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("keeps quiet when the lift ended as it should, and for a mouse", () => {
    const lost = vi.fn();
    let ended = false;
    watchLostEnd({ activatorEvent: touch }, () => ended, lost);
    window.addEventListener("touchend", () => { ended = true; }, { once: true });
    window.dispatchEvent(new Event("touchend"));
    watchLostEnd({ activatorEvent: { type: "mousedown" } as Event }, () => false, lost);
    window.dispatchEvent(new Event("touchend"));
    vi.runAllTimers();
    expect(lost).not.toHaveBeenCalled();
  });
});
