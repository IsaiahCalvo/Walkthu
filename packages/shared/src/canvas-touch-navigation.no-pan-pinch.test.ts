// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { installCanvasTouchNavigation, type CanvasTouchTransform } from "./canvas-touch-navigation";

const disposals: (() => void)[] = [];

afterEach(() => {
  disposals.splice(0).forEach((dispose) => dispose());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("a pinch that starts on a no-pan surface (#652)", () => {
  it("zooms when the first finger began on a no-pan tool such as a lasso", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const host = document.createElement("div");
    const lasso = document.createElement("div");
    lasso.setAttribute("data-no-pan", "");
    host.append(lasso);
    document.body.append(host);
    host.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 500 }) as DOMRect;
    let transform: CanvasTouchTransform = { tx: 0, ty: 0, scale: 1 };
    const apply = vi.fn((next: CanvasTouchTransform) => {
      transform = next;
    });
    disposals.push(
      installCanvasTouchNavigation(host, {
        getTransform: () => transform,
        applyTransform: apply,
        minScale: 0.25,
        maxScale: 4,
        canPan: () => true,
        onPinchStart: () => {},
      }),
    );
    const point = (identifier: number, clientX: number) => ({ identifier, clientX, clientY: 200, target: lasso }) as Touch;
    const send = (type: string, touches: Touch[], changedTouches = touches) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, {
        touches: { value: touches },
        changedTouches: { value: changedTouches },
        targetTouches: { value: touches },
      });
      lasso.dispatchEvent(event);
      return event;
    };

    // One finger on the lasso: the canvas leaves it to the lasso.
    send("touchstart", [point(1, 200)]);
    expect(send("touchmove", [point(1, 260)]).defaultPrevented).toBe(false);
    // A second finger: the two pinch.
    send("touchstart", [point(1, 260), point(2, 360)], [point(2, 360)]);
    send("touchmove", [point(1, 260), point(2, 460)]);
    frames.splice(0).forEach((callback) => callback(0));
    expect(apply).toHaveBeenCalled();
    expect(transform.scale).toBe(2);
  });
});
