// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  edgeSwipeCommitDistance,
  edgeSwipeSettleDuration,
  HOME_TAB_AGAIN_EVENT,
  isEdgeSwipeClaim,
  shouldCompleteEdgeSwipe,
  useEdgeSwipeBack,
} from "./use-edge-swipe-back";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("edge swipe back (Survey's useMobileEdgeSwipeBack, KAL-933)", () => {
  it("claims only a sideways swipe that starts at the left edge", () => {
    expect(isEdgeSwipeClaim({ startX: 10, startY: 100, x: 30, y: 104 })).toBe(true);
    expect(isEdgeSwipeClaim({ startX: 40, startY: 100, x: 70, y: 100 })).toBe(false);
    expect(isEdgeSwipeClaim({ startX: 10, startY: 100, x: 30, y: 130 })).toBe(false);
    expect(isEdgeSwipeClaim({ startX: 10, startY: 100, x: 18, y: 100 })).toBe(false);
  });

  it("goes back past the line or on a flick, else slides home", () => {
    expect(edgeSwipeCommitDistance(390)).toBeCloseTo(70.2);
    expect(edgeSwipeCommitDistance(1000)).toBe(96);
    expect(shouldCompleteEdgeSwipe({ distance: 80, viewportWidth: 390 })).toBe(true);
    expect(shouldCompleteEdgeSwipe({ distance: 30, viewportWidth: 390 })).toBe(false);
    expect(shouldCompleteEdgeSwipe({ distance: 30, velocityX: 0.6, viewportWidth: 390 })).toBe(true);
    expect(edgeSwipeSettleDuration({ distance: 390, viewportWidth: 390, complete: true })).toBe(0);
    expect(edgeSwipeSettleDuration({ distance: 100, viewportWidth: 390, complete: true })).toBe(540);
  });

  function Screen({ onBack }: { onBack: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useEdgeSwipeBack({ enabled: true, onBack, surfaceRef: ref });
    return <div ref={ref} data-testid="surface" />;
  }

  function touch(type: string, x: number, y: number, time: number) {
    const event = new Event(type, { bubbles: true, cancelable: true }) as Event & Record<string, unknown>;
    const point = { clientX: x, clientY: y };
    Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [point] });
    Object.defineProperty(event, "changedTouches", { value: [point] });
    Object.defineProperty(event, "timeStamp", { value: time });
    document.dispatchEvent(event);
  }

  it("goes back after a swipe in from the edge, and not after a scroll", () => {
    vi.useFakeTimers();
    const onBack = vi.fn();
    render(<Screen onBack={onBack} />);

    touch("touchstart", 200, 300, 0);
    touch("touchmove", 300, 300, 50);
    touch("touchend", 300, 300, 100);
    vi.runAllTimers();
    expect(onBack).not.toHaveBeenCalled();

    touch("touchstart", 8, 300, 200);
    touch("touchmove", 40, 302, 250);
    touch("touchmove", 160, 305, 300);
    touch("touchend", 160, 305, 320);
    vi.runAllTimers();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("goes back when the tab it is on is pressed again (KAL-1018)", () => {
    const onBack = vi.fn();
    const { unmount } = render(<Screen onBack={onBack} />);
    window.dispatchEvent(new Event(HOME_TAB_AGAIN_EVENT));
    expect(onBack).toHaveBeenCalledTimes(1);
    unmount();
    window.dispatchEvent(new Event(HOME_TAB_AGAIN_EVENT));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("leaves the swipe to a dialog or a menu open over the screen (KAL-931)", () => {
    vi.useFakeTimers();
    const onBack = vi.fn();
    render(<Screen onBack={onBack} />);
    for (const markup of [
      '<div role="dialog" aria-modal="true"></div>',
      '<div role="menu"></div>',
      "<dialog open></dialog>",
    ]) {
      const host = document.createElement("div");
      host.innerHTML = markup;
      document.body.appendChild(host);
      touch("touchstart", 8, 300, 0);
      touch("touchmove", 40, 302, 50);
      touch("touchmove", 160, 305, 100);
      touch("touchend", 160, 305, 120);
      vi.runAllTimers();
      expect(onBack).not.toHaveBeenCalled();
      host.remove();
    }
    // A plain dialog that isn't modal (a hint) doesn't stop it.
    touch("touchstart", 8, 300, 200);
    touch("touchmove", 40, 302, 250);
    touch("touchmove", 160, 305, 300);
    touch("touchend", 160, 305, 320);
    vi.runAllTimers();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
