// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { canGlide, fadeIn, glideBy, glideFrom, playExitGhost, stopGlide } from "./layout-glide";
import { EASE_IN, EASE_OUT, MOTION_MS } from "./motion";

let fake: ReturnType<typeof installFakeAnimations>;

function at(node: HTMLElement, left: number, top: number, width = 100, height = 20) {
  node.getBoundingClientRect = () =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
}

beforeEach(() => {
  setReducedMotion(false);
  fake = installFakeAnimations();
  vi.useFakeTimers();
});

afterEach(() => {
  fake.restore();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("layout glides (KAL-865)", () => {
  it("slide a moved thing from its old spot home, translate only, on the collapse time and ease out", () => {
    const node = document.createElement("div");
    at(node, 10, 140);
    const anim = glideFrom(node, { left: 10, top: 100 });
    expect(anim).not.toBeNull();
    const [call] = fake.on(node);
    expect(call.keyframes).toEqual([{ translate: "0px -40px" }, { translate: "0px 0px" }]);
    expect(call.options).toMatchObject({ duration: MOTION_MS.collapse, easing: EASE_OUT });
  });

  it("skip a move under half a pixel", () => {
    const node = document.createElement("div");
    expect(glideBy(node, 0.2, -0.3)).toBeNull();
    expect(fake.calls).toHaveLength(0);
  });

  it("fade a new thing in on opacity only", () => {
    const node = document.createElement("div");
    fadeIn(node, MOTION_MS.panel);
    expect(fake.on(node)[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fake.on(node)[0].options.duration).toBe(MOTION_MS.panel);
  });

  it("end their own animations, and only those, when asked", () => {
    const node = document.createElement("div");
    glideBy(node, 0, 20);
    const other = node.animate([{ opacity: 1 }], { id: "someone-else" }) as unknown as { cancelled: boolean };
    stopGlide(node);
    expect(fake.on(node)).toHaveLength(1);
    expect(other.cancelled).toBe(false);
  });

  it("do nothing under Reduce motion, so the change lands at once", () => {
    setReducedMotion(true);
    const node = document.createElement("div");
    expect(canGlide(node)).toBe(false);
    expect(glideBy(node, 0, 40)).toBeNull();
    expect(fadeIn(node)).toBeNull();
    expect(fake.calls).toHaveLength(0);
  });

  it("do nothing without Web Animations (jsdom), so existing behaviour holds", () => {
    fake.restore();
    const node = document.createElement("div");
    expect(canGlide(node)).toBe(false);
    expect(glideBy(node, 0, 40)).toBeNull();
  });
});

describe("exit ghosts (KAL-865)", () => {
  it("lay a removed thing back where it was, lifeless and out of the flow, and drop it when it has faded", () => {
    const host = document.createElement("main");
    document.body.appendChild(host);
    at(host, 0, 50, 400, 600);
    const notice = document.createElement("div");
    notice.setAttribute("role", "alert");
    notice.setAttribute("data-testid", "notice");
    notice.innerHTML = '<button data-testid="retry">Retry</button>';

    const ghost = playExitGhost(notice, host, { left: 8, top: 70, width: 384, height: 36 });
    expect(ghost).toBe(notice);
    expect(notice.parentNode).toBe(host);
    expect(notice.getAttribute("aria-hidden")).toBe("true");
    expect(notice.hasAttribute("inert")).toBe(true);
    expect(notice.hasAttribute("role")).toBe(false);
    expect(notice.querySelector("[data-testid]")).toBeNull();
    expect(notice.hasAttribute("data-testid")).toBe(false);
    expect(notice.style.position).toBe("absolute");
    expect(notice.style.top).toBe("20px");
    expect(notice.style.left).toBe("8px");
    expect(notice.style.width).toBe("384px");
    expect(notice.style.pointerEvents).toBe("none");

    const [fade] = fake.on(notice);
    expect(fade.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(fade.options).toMatchObject({ duration: MOTION_MS.collapse, easing: EASE_IN });
    fade.finish();
    expect(notice.isConnected).toBe(false);
  });

  it("are dropped by a safety timer if the fade never ends", () => {
    const host = document.createElement("main");
    document.body.appendChild(host);
    const notice = document.createElement("div");
    playExitGhost(notice, host, { left: 0, top: 0, width: 10, height: 10 }, 120);
    vi.advanceTimersByTime(220);
    expect(notice.isConnected).toBe(false);
  });

  it("are never made under Reduce motion, or for a node still on the page", () => {
    const host = document.createElement("main");
    document.body.appendChild(host);
    const live = document.createElement("div");
    host.appendChild(live);
    expect(playExitGhost(live, host, { left: 0, top: 0, width: 1, height: 1 })).toBeNull();
    setReducedMotion(true);
    const removed = document.createElement("div");
    expect(playExitGhost(removed, host, { left: 0, top: 0, width: 1, height: 1 })).toBeNull();
    expect(removed.isConnected).toBe(false);
  });
});
