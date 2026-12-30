// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoveGrip } from "./move-grip";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

/** A 100px mark on a page whose top left is the screen's, in a view from y 100. */
function page(top: number) {
  return (
    <div data-testid="viewer-viewport">
      <div data-page="">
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

describe("the grip of a pick that can't turn", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return rect(0, 100, 393, 640);
      if (this.hasAttribute("data-box-move-grip")) {
        const { left, top, width, height } = (this as HTMLElement).style;
        return rect(...([left, top, width, height].map(Number.parseFloat) as [number, number, number, number]));
      }
      return rect(0, 0, 393, 793);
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

  it("stands in the middle, 36px below the pick", () => {
    render(page(300));
    expect(spot()).toEqual([200, 436]);
  });

  it("goes above a pick at the foot of the view", () => {
    render(page(620));
    expect(spot()).toEqual([200, 584]);
  });

  it("goes above when a strip covers its lower half", () => {
    // Its middle is clear, at 436; its foot is not.
    const strip = document.body.appendChild(document.createElement("div"));
    document.elementsFromPoint = (_x, y) => (y > 445 && y < 500 ? [strip] : []);
    try {
      render(page(300));
      expect(spot()).toEqual([200, 264]);
    } finally {
      strip.remove();
      Reflect.deleteProperty(document, "elementsFromPoint");
    }
  });
});
