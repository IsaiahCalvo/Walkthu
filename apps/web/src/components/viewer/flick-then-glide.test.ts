// @vitest-environment jsdom
// Review: a phone flick kept writing the view for ~2.3s; a zoom, fit or page
// button pressed during it did nothing (the glide saw a view it did not write
// and stopped), and a long page jump landed one screen short.

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installCanvasTouchNavigation } from "@walkthrough/shared";
import { PAGE_GLIDE_MS, createTransformGlider, pageGlideStart } from "./transform-glide";
import type { ViewerTransform } from "./viewer-transform";

let frames: FrameRequestCallback[] = [];
let clock = 1000;
let dispose: (() => void) | null = null;

beforeEach(() => {
  frames = [];
  clock = 1000;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});
afterEach(() => {
  dispose?.();
  dispose = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function paint(ms = 16) {
  clock += ms;
  const due = frames;
  frames = [];
  due.forEach((callback) => callback(clock));
}

function viewer() {
  const host = document.createElement("div");
  document.body.append(host);
  host.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 } as DOMRect);
  let view: ViewerTransform = { tx: 0, ty: 0, scale: 1 };
  const live = (next: ViewerTransform) => { view = next; };
  dispose = installCanvasTouchNavigation(host, {
    getTransform: () => view, applyTransform: (next) => live({ ...next }),
    minScale: 0.25, maxScale: 8, canPan: () => true, momentum: () => true,
  });
  const glider = createTransformGlider({ read: () => view, write: (next) => live(next), now: () => clock });
  const touch = (clientY: number) => ({ identifier: 1, clientX: 200, clientY, target: host }) as unknown as Touch;
  const send = (type: string, touches: Touch[], changed = touches) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      touches: { value: touches }, changedTouches: { value: changed },
      targetTouches: { value: touches }, timeStamp: { value: clock },
    });
    host.dispatchEvent(event);
  };
  const flick = () => {
    send("touchstart", [touch(600)]);
    for (let i = 1; i <= 5; i += 1) {
      clock += 20;
      send("touchmove", [touch(600 - i * 60)]);
      paint(0);
    }
    send("touchend", [], [touch(300)]);
    paint();
  };
  return { glider, flick, get: () => view };
}

it("a zoom button pressed during a flick stops the flick and glides to its step", () => {
  const v = viewer();
  v.flick();
  const target = { ...v.get(), scale: 1.25 };
  v.glider.glideTo(target);
  for (let i = 0; i < 30; i += 1) paint();
  expect(v.get()).toEqual(target);
  expect(frames.length).toBe(0);
});

it("a long page jump during a flick lands on the page, not one screen short", () => {
  const v = viewer();
  v.flick();
  const target = { tx: 0, ty: -9000, scale: 1 };
  v.glider.glideTo(target, { durationMs: PAGE_GLIDE_MS, start: pageGlideStart(v.get(), target, 800) });
  for (let i = 0; i < 30; i += 1) paint();
  expect(v.get()).toEqual(target);
});
