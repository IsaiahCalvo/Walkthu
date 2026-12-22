// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RotationHandle } from "./rotation-handle";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

/** A phone page with a 100px mark whose frame starts at `top`, and the pick bar at y 641. */
function page(top: number, { group = false, phone = true } = {}) {
  const frame = rect(100, top, 100, 100);
  return (
    <>
      <div data-testid="viewer-viewport">
        <div data-page-key="p1">
          {/* In a group pick the first mark's own frame is there too. */}
          <svg data-stroke-selection="a"><rect data-box={group ? "0,0,10,10" : boxOf(frame)} /></svg>
          {group ? <svg data-stroke-group-selection=""><rect data-box={boxOf(frame)} /></svg> : null}
          <RotationHandle
            angle={0}
            onAngle={() => {}}
            aria-label="Rotate"
            placeKey={`${top}`}
            styleAt={(above) => ({ top: above ? top - 36 : top + 136 })}
            {...(group ? { "data-group-selection-handle": "" } : {})}
          />
        </div>
      </div>
      <div data-selection-quick-bar="" data-phone={phone ? "true" : undefined} data-box="60,641,270,48" />
    </>
  );
}
const boxOf = (r: DOMRect) => [r.left, r.top, r.width, r.height].join();

describe("the turn handle's side", () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this instanceof HTMLElement && this.dataset.testid === "viewer-viewport") return rect(0, 100, 393, 640);
      if (this.getAttribute("aria-label") === "Rotate") {
        // A 28px circle, centred on the place it was given.
        return rect(136, Number.parseFloat((this as HTMLElement).style.top) - 14, 28, 28);
      }
      const box = this.getAttribute("data-box")?.split(",").map(Number);
      return box ? rect(box[0], box[1], box[2], box[3]) : rect(0, 0, 0, 0);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const side = () => screen.getByLabelText("Rotate").getAttribute("data-rotate-side");

  it("hangs below the mark while that spot is free", () => {
    render(page(300));
    expect(side()).toBe("below");
  });

  it("goes above when the phone's pick bar covers any part of it, and comes back", () => {
    // Centre at y 638, 3px above the bar: its lower half was under Duplicate.
    const { rerender } = render(page(502));
    expect(side()).toBe("above");
    rerender(page(300));
    expect(side()).toBe("below");
  });

  it("does the same for several picked marks, by the group's own frame", () => {
    render(page(502, { group: true }));
    expect(side()).toBe("above");
  });

  it("stays below on a desk, where the pick bar moves aside", () => {
    render(page(502, { phone: false }));
    expect(side()).toBe("below");
  });
});
