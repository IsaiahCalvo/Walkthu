// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { registerKeyboardPan, releaseKeyboardRoom, revealAboveKeyboard, revealFocusedField, visibleBottomPx } from "./keyboard-reveal";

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

describe("keyboard room", () => {
  function room(): HTMLDivElement {
    const el = document.createElement("div");
    el.setAttribute("data-keyboard-room", "");
    document.body.appendChild(el);
    return el;
  }

  it("lifts the room when the plan can't scroll, and lowers it when the keyboard goes", () => {
    const plan = room();
    const box = field(600, 680);
    plan.appendChild(box);
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(256);
    expect(plan.style.transform).toBe("translateY(-256px)");
    releaseKeyboardRoom(document);
    expect(plan.style.transform).toBe("");
    plan.remove();
  });

  it("reads the keyboard from native's inset when the web page can't see it", () => {
    const plan = room();
    const box = field(600, 680);
    plan.appendChild(box);
    expect(visibleBottomPx(win(800, 800), 360)).toBe(440);
    expect(revealAboveKeyboard(box, { win: win(800, 800), marginPx: 16, nativeInset: 360 })).toBe(256);
    expect(plan.style.transform).toBe("translateY(-256px)");
    // Keyboard down: the room comes back.
    revealAboveKeyboard(box, { win: win(800, 800), marginPx: 16, nativeInset: 0 });
    expect(plan.style.transform).toBe("");
    plan.remove();
  });

  it("never stacks a second lift on one already shown", () => {
    const plan = room();
    const box = field(600 - 256, 680 - 256);
    plan.appendChild(box);
    plan.style.transform = "translateY(-256px)";
    plan.style.setProperty("--keyboard-room-lift", "256");
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(0);
    expect(plan.style.transform).toBe("translateY(-256px)");
    plan.remove();
  });

  it("pans a plan that moves by a transform, then pans back what it took (KAL-970)", () => {
    const plan = document.createElement("div");
    const box = field(600, 680);
    plan.appendChild(box);
    document.body.appendChild(plan);
    const pans: number[] = [];
    const unregister = registerKeyboardPan(plan, { panBy: (dy) => (pans.push(dy), dy), pending: () => 0 });
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(256);
    expect(pans).toEqual([256]);
    releaseKeyboardRoom();
    expect(pans).toEqual([256, -256]);
    releaseKeyboardRoom();
    expect(pans).toEqual([256, -256]);
    unregister();
    plan.remove();
  });

  it("counts a pan still gliding as done, so a second call adds nothing", () => {
    const plan = document.createElement("div");
    const box = field(600, 680);
    plan.appendChild(box);
    document.body.appendChild(plan);
    const pans: number[] = [];
    const unregister = registerKeyboardPan(plan, { panBy: (dy) => (pans.push(dy), dy), pending: () => 256 });
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(0);
    expect(pans).toEqual([]);
    unregister();
    plan.remove();
  });
});

describe("revealFocusedField", () => {
  it("keeps a form's submit button above the keyboard with its field", () => {
    const page = scroller(3000, 800);
    const form = document.createElement("form");
    form.getBoundingClientRect = () => ({ top: 300, bottom: 520, left: 0, right: 100, width: 100, height: 220, x: 0, y: 300, toJSON() {} }) as DOMRect;
    const input = document.createElement("input");
    input.getBoundingClientRect = () => ({ top: 380, bottom: 420, left: 0, right: 100, width: 100, height: 40, x: 0, y: 380, toJSON() {} }) as DOMRect;
    form.appendChild(input);
    page.appendChild(form);
    document.body.appendChild(page);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", { height: 440, offsetTop: 0 });
    input.focus();
    // The form's foot (520) moves to 16px above the keyboard (440).
    expect(revealFocusedField()).toBe(520 + 16 - 440);
    expect(page.scrollTop).toBe(96);
    vi.unstubAllGlobals();
    page.remove();
  });

  it("leaves buttons and checkboxes alone", () => {
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();
    expect(revealFocusedField()).toBe(0);
    button.remove();
  });
});
