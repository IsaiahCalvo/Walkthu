// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installCanvasTouchNavigation, type CanvasTouchTransform } from "./canvas-touch-navigation";

const frames = new Map<number, FrameRequestCallback>();
const disposals: (() => void)[] = [];
let sequence = 0;
const paint = () => { const current = [...frames.values()]; frames.clear(); current.forEach(callback => callback(0)); };

function fixture(canPan = false, rejectTouch?: (contact: { width?: number }) => boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  host.getBoundingClientRect = () => ({ left: 50, top: 100, width: 600, height: 500 } as DOMRect);
  let transform: CanvasTouchTransform = { tx: -300, ty: -200, scale: 1 };
  let active = true;
  const apply = vi.fn((next: CanvasTouchTransform) => { transform = next; });
  const cancel = vi.fn();
  const dispose = installCanvasTouchNavigation(host, {
    getTransform: () => transform, applyTransform: apply,
    minScale: .25, maxScale: 4, canPan: () => canPan,
    canNavigate: () => active, onPinchStart: cancel, rejectTouch,
  });
  disposals.push(dispose);
  const point = (identifier: number, clientX: number, clientY = 350) => ({ identifier, clientX, clientY, target: host } as Touch);
  const send = (type: string, touches: Touch[], changedTouches = touches) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, { touches: { value: touches }, changedTouches: { value: changedTouches }, targetTouches: { value: touches } });
    host.dispatchEvent(event);
    return event;
  };
  const start = () => { send("touchstart", [point(1, 300)]); send("touchstart", [point(1, 300), point(2, 400)], [point(2, 400)]); };
  return { host, apply, cancel, dispose, point, send, start, get: () => transform, deactivate: () => { active = false; } };
}

describe("canvas touch navigation", () => {
  beforeEach(() => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => { frames.set(++sequence, callback); return sequence; });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(id => { frames.delete(id); });
  });
  afterEach(() => { disposals.splice(0).forEach(dispose => dispose()); frames.clear(); document.body.replaceChildren(); vi.restoreAllMocks(); });

  it("zooms with one finger still and anchors the content under the moving midpoint", () => {
    const f = fixture(); f.start();
    const event = f.send("touchmove", [f.point(1, 300), f.point(2, 500)]);
    expect(event.defaultPrevented).toBe(true);
    expect(f.apply).not.toHaveBeenCalled(); paint();
    expect(f.get()).toEqual({ scale: 2, tx: -850, ty: -650 });
    expect((350 - f.get().tx) / f.get().scale).toBe(600);
    expect(f.cancel).toHaveBeenCalledOnce();
  });

  it("pans and zooms in a single two-finger movement, once per frame", () => {
    const f = fixture(); f.start();
    f.send("touchmove", [f.point(1, 400, 400), f.point(2, 500, 400)]);
    f.send("touchmove", [f.point(1, 400, 400), f.point(2, 600, 400)]); paint();
    expect(f.get()).toEqual({ scale: 2, tx: -750, ty: -600 });
    expect(f.apply).toHaveBeenCalledOnce();
  });

  it("bounds zoom and keeps the anchor at the limit", () => {
    const f = fixture(); f.start();
    f.send("touchmove", [f.point(1, 300), f.point(2, 1300)]); paint();
    expect(f.get().scale).toBe(4);
    f.send("touchmove", [f.point(1, 300), f.point(2, 310)]); paint();
    expect(f.get().scale).toBe(.25);
    expect(Number.isFinite(f.get().tx)).toBe(true);
  });

  it("leaves single-finger editing alone unless the pan tool is active", () => {
    const f = fixture();
    expect(f.send("touchstart", [f.point(1, 300)]).defaultPrevented).toBe(false);
    expect(f.send("touchmove", [f.point(1, 400)]).defaultPrevented).toBe(false); paint();
    expect(f.apply).not.toHaveBeenCalled();
    const pan = fixture(true);
    pan.send("touchstart", [pan.point(1, 300)]);
    pan.send("touchmove", [pan.point(1, 400, 400)]); paint();
    expect(pan.get()).toEqual({ tx: -200, ty: -150, scale: 1 });
  });

  it("keeps a rejected palm out of pan and pinch while a finger pans", () => {
    const f = fixture(true, ({ width }) => (width ?? 0) > 30);
    const finger = f.point(1, 300);
    const palm = { ...f.point(2, 400), radiusX: 20 } as Touch;
    f.send("touchstart", [finger]);
    f.send("touchstart", [finger, palm], [palm]);
    f.send("touchmove", [f.point(1, 400), palm]);
    paint();
    expect(f.get()).toEqual({ tx: -200, ty: -200, scale: 1 });
    expect(f.cancel).not.toHaveBeenCalled();
  });

  it("does not turn a remaining finger into a new pan or edit", () => {
    const f = fixture(true); f.start();
    f.send("touchmove", [f.point(1, 300), f.point(2, 500)]);
    f.send("touchend", [f.point(1, 300)], [f.point(2, 500)]);
    const after = f.get();
    f.send("touchmove", [f.point(1, 600)]); paint();
    expect(f.get()).toEqual(after);
    f.send("touchend", [], [f.point(1, 600)]);
    f.send("touchstart", [f.point(3, 300)]);
    f.send("touchmove", [f.point(3, 310)]); paint();
    expect(f.get().tx).toBe(after.tx + 10);
  });

  it("keeps Notes and the floor plan separate, including split-finger gestures", () => {
    const floor = fixture(), notes = fixture(); floor.start();
    floor.send("touchmove", [floor.point(1, 300), floor.point(2, 500)]); paint();
    expect(notes.apply).not.toHaveBeenCalled();
    floor.send("touchend", []);
    const a = floor.point(3, 300), b = notes.point(4, 500);
    floor.send("touchstart", [a], [a]); notes.send("touchstart", [a, b], [b]);
    notes.send("touchmove", [a, notes.point(4, 600)]); paint();
    expect(notes.apply).not.toHaveBeenCalled();
    expect(floor.apply).toHaveBeenCalledOnce();
  });

  it("drops a queued frame on cancel, suspend, or disposal", () => {
    for (const end of ["cancel", "suspend", "dispose"]) {
      const f = fixture(); f.start();
      f.send("touchmove", [f.point(1, 300), f.point(2, 500)]);
      if (end === "cancel") f.send("touchcancel", [], [f.point(1, 300), f.point(2, 500)]);
      if (end === "suspend") f.deactivate();
      if (end === "dispose") f.dispose();
      paint(); expect(f.apply).not.toHaveBeenCalled();
    }
  });

  it("does not cancel another surface when an unrelated touch is cancelled", () => {
    const f = fixture(); f.start();
    f.send("touchcancel", [f.point(1, 300), f.point(2, 400)], [f.point(9, 700)]);
    f.send("touchmove", [f.point(1, 300), f.point(2, 500)]); paint();
    expect(f.get().scale).toBe(2);
  });

  it("suppresses Safari gesture defaults without applying zoom twice", () => {
    const f = fixture(); f.start();
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      f.host.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
    }
    expect(f.apply).not.toHaveBeenCalled();
  });

  it("clears an interrupted pinch before the next primary touch starts", () => {
    const f = fixture(); f.start();
    f.send("touchmove", [f.point(1, 300), f.point(2, 500)]); paint();
    const event = new Event("pointerdown", { bubbles: true });
    Object.defineProperties(event, { pointerId: { value: 9 }, pointerType: { value: "touch" }, isPrimary: { value: true } });
    f.host.dispatchEvent(event);
    expect(f.send("touchstart", [f.point(9, 300)]).defaultPrevented).toBe(false);
    f.send("touchmove", [f.point(9, 450)]); paint();
    expect(f.apply).toHaveBeenCalledOnce();
  });

  it("blocks native drawing pointer moves after the second finger, including the first pointer", () => {
    const f = fixture();
    const native = vi.fn(); f.host.addEventListener("pointermove", native);
    const send = (type: string, id: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: "touch" }, isPrimary: { value: id === 1 } });
      f.host.dispatchEvent(event);
    };
    send("pointerdown", 1); send("pointermove", 1);
    expect(native).toHaveBeenCalledOnce();
    f.cancel.mockImplementation(() => { send("pointercancel", 1); });
    send("pointerdown", 2); send("pointermove", 1); send("pointermove", 2);
    expect(native).toHaveBeenCalledOnce(); expect(f.cancel).toHaveBeenCalledOnce();
  });
});
