// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoveGrip } from "./move-grip";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

/** A 100px mark on a page whose top left is the screen's, in a view from y 100. */
function page(top: number, turnY: number | null) {
  return (
    <div data-testid="viewer-viewport">
      <div data-page="">
        {turnY === null ? null : <i data-selection-handle="rotate" data-y={turnY} />}
        <MoveGrip
          bounds={{ left: 150, top, width: 100, height: 100, angle: 0, cx: 200, cy: top + 50 }}
          scale={1}
          handleScale={1}
          phone
          hidden={false}
        />
      </div>
    </div>
  );
}

describe("the finger's move grip", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return rect(0, 100, 393, 640);
      const y = Number(this.getAttribute("data-y"));
      return y ? rect(188, y - 12, 24, 24) : rect(0, 0, 393, 793);
    });
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function (this: HTMLElement) {
      return this.parentElement;
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  /** The middle of the grip, after it has looked for its spot. */
  const spot = () => {
    act(() => void vi.advanceTimersByTime(400));
    const { left, top } = screen.getByRole("button", { name: "Move" }).style;
    return [Number.parseFloat(left) + 18, Number.parseFloat(top) + 18];
  };

  it("stands 36px above the pick", () => {
    render(page(300, 436));
    expect(spot()).toEqual([200, 264]);
  });

  it("goes beside the turn handle when the settings strip covers its top half", () => {
    // The strip lies over the first 35px of the view: the middle of the grip is clear, its top is not.
    const strip = document.body.appendChild(document.createElement("div"));
    document.elementsFromPoint = (_x, y) => (y < 135 ? [strip] : []);
    try {
      render(page(180, 316));
      expect(spot()).toEqual([244, 316]);
    } finally {
      strip.remove();
      Reflect.deleteProperty(document, "elementsFromPoint");
    }
  });

  it("steps aside when the turn handle has gone above", () => {
    render(page(300, 264));
    expect(spot()).toEqual([244, 264]);
  });

  it("goes below a pick at the top of the view", () => {
    render(page(110, null));
    expect(spot()).toEqual([200, 246]);
  });
});
