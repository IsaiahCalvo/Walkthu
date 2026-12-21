// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { revealAboveKeyboard, visibleBottomPx } from "./keyboard-reveal";

function scroller(scrollHeight: number, clientHeight: number): HTMLDivElement {
  const el = document.createElement("div");
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight });
  Object.defineProperty(el, "clientHeight", { value: clientHeight });
  el.style.overflowY = "auto";
  return el;
}

function field(top: number, bottom: number): HTMLTextAreaElement {
  const el = document.createElement("textarea");
  el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
  return el;
}

function win(innerHeight: number, vvHeight: number | null) {
  return {
    innerHeight,
    getComputedStyle: window.getComputedStyle.bind(window),
    visualViewport: vvHeight === null ? null : { height: vvHeight, offsetTop: 0 },
  };
}

describe("revealAboveKeyboard", () => {
  it("scrolls the plan so a box under the keyboard sits above it", () => {
    const plan = scroller(3000, 800);
    const box = field(600, 680);
    plan.appendChild(box);
    document.body.appendChild(plan);
    // Keyboard covers the bottom 360px of an 800px screen.
    const moved = revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 });
    expect(moved).toBe(680 + 16 - 440);
    expect(plan.scrollTop).toBe(256);
    plan.remove();
  });

  it("does nothing while the keyboard is down or the box is clear of it", () => {
    const plan = scroller(3000, 800);
    const box = field(100, 180);
    plan.appendChild(box);
    document.body.appendChild(plan);
    expect(revealAboveKeyboard(box, { win: win(800, null) })).toBe(0);
    expect(revealAboveKeyboard(box, { win: win(800, 440) })).toBe(0);
    expect(plan.scrollTop).toBe(0);
    plan.remove();
  });

  it("keeps a tall box's top in view", () => {
    const plan = scroller(3000, 800);
    const box = field(300, 900);
    plan.appendChild(box);
    document.body.appendChild(plan);
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(284);
    plan.remove();
  });

  it("reads the visible bottom from the visual viewport", () => {
    expect(visibleBottomPx(win(800, 440))).toBe(440);
    expect(visibleBottomPx(win(800, null))).toBe(800);
  });
});
