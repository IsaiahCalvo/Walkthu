// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SWIPE_ACTION_WIDTH,
  releaseVelocity,
  settleSwipe,
  swipeIntent,
  swipeOffset,
} from "./swipe-actions";
import { SwipeActionsRow, type SwipeAction } from "./swipe-actions-row";

afterEach(cleanup);

describe("swipe rules (Survey's swipeActions)", () => {
  it("takes the gesture only after a clear sideways move", () => {
    expect(swipeIntent(4, 2)).toBeNull();
    expect(swipeIntent(-12, 3)).toBe("swipe");
    expect(swipeIntent(5, 14)).toBe("scroll");
  });

  it("slides left only, and past the actions it follows the finger less", () => {
    expect(swipeOffset(0, 30, 256)).toBe(0);
    expect(swipeOffset(0, -100, 256)).toBe(-100);
    expect(swipeOffset(-256, 40, 256)).toBe(-216);
    const past = swipeOffset(0, -356, 256, 360);
    expect(past).toBeLessThan(-256);
    expect(past).toBeGreaterThan(-356);
  });

  it("opens past half the actions, or on a flick", () => {
    expect(settleSwipe(-140, 0, 256)).toBe("open");
    expect(settleSwipe(-100, 0, 256)).toBe("shut");
    expect(settleSwipe(-20, -1200, 256)).toBe("open");
    expect(settleSwipe(-250, 1200, 256)).toBe("shut");
    expect(releaseVelocity([{ x: 100, t: 0 }, { x: 60, t: 50 }])).toBe(-800);
    expect(releaseVelocity([{ x: 100, t: 0 }, { x: 60, t: 2 }])).toBe(0);
    expect(releaseVelocity([{ x: 1, t: 0 }])).toBe(0);
  });
});

function actions(run = vi.fn()): SwipeAction[] {
  return [
    { key: "share", label: "Share", icon: null, run },
    { key: "delete", label: "Delete", icon: null, danger: true, reason: "Not yours to delete", run },
  ];
}

/** A pointer event at a set time, so speed is the test's, not the machine's. */
function at(kind: "pointerDown" | "pointerMove" | "pointerUp", row: HTMLElement, time: number, init: PointerEventInit) {
  const event = createEvent[kind](row, init);
  Object.defineProperty(event, "timeStamp", { value: time });
  fireEvent(row, event);
}

/** A slow drag: 100ms between moves. */
function swipe(row: HTMLElement, to: number, pointerId = 1, dy = 1) {
  at("pointerDown", row, 0, { pointerId, button: 0, clientX: 300, clientY: 20 });
  at("pointerMove", row, 100, { pointerId, clientX: 290, clientY: 20 + dy });
  at("pointerMove", row, 200, { pointerId, clientX: 300 + to, clientY: 20 + dy });
  at("pointerUp", row, 300, { pointerId, clientX: 300 + to, clientY: 20 + dy });
}

describe("SwipeActionsRow", () => {
  it("opens on a left swipe, runs an action and shuts", () => {
    const run = vi.fn();
    const onRowClick = vi.fn();
    render(
      <SwipeActionsRow actions={actions(run)}>
        <button type="button" onClick={onRowClick}>Row</button>
      </SwipeActionsRow>,
    );
    const row = document.querySelector("[data-swipe-row]") as HTMLElement;
    expect(screen.queryByTestId("swipe-actions")).toBeNull();
    swipe(row, -2 * SWIPE_ACTION_WIDTH);
    expect(row.getAttribute("data-swipe-open")).toBe("true");
    // The click that ends a swipe never reaches the row.
    fireEvent.click(screen.getByText("Row"));
    expect(onRowClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(row.getAttribute("data-swipe-open")).toBeNull();
  });

  it("leaves a drag handle's own gesture alone (Templates' Category tiles)", () => {
    render(
      <SwipeActionsRow actions={actions(vi.fn())}>
        <span>Row</span>
        <button type="button" data-no-swipe="">Drag</button>
      </SwipeActionsRow>,
    );
    const row = document.querySelector("[data-swipe-row]") as HTMLElement;
    swipe(screen.getByRole("button", { name: "Drag" }), -2 * SWIPE_ACTION_WIDTH);
    expect(row.getAttribute("data-swipe-open")).toBeNull();
  });

  it("explains an action that can't run instead of running it", () => {
    const run = vi.fn();
    const onExplain = vi.fn();
    render(
      <SwipeActionsRow actions={actions(run)} onExplain={onExplain}>
        <span>Row</span>
      </SwipeActionsRow>,
    );
    swipe(document.querySelector("[data-swipe-row]") as HTMLElement, -200);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(run).not.toHaveBeenCalled();
    expect(onExplain).toHaveBeenCalledWith("Not yours to delete");
  });

  it("shuts on a short swipe, on Escape, and leaves a scroll alone", () => {
    render(
      <SwipeActionsRow actions={actions()}>
        <span>Row</span>
      </SwipeActionsRow>,
    );
    const row = document.querySelector("[data-swipe-row]") as HTMLElement;
    swipe(row, -40);
    expect(row.getAttribute("data-swipe-open")).toBeNull();
    swipe(row, -200);
    expect(row.getAttribute("data-swipe-open")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(row.getAttribute("data-swipe-open")).toBeNull();
    // Down first: the list scrolls and the row stays shut.
    at("pointerDown", row, 0, { pointerId: 2, button: 0, clientX: 300, clientY: 20 });
    at("pointerMove", row, 100, { pointerId: 2, clientX: 298, clientY: 60 });
    at("pointerMove", row, 200, { pointerId: 2, clientX: 100, clientY: 70 });
    at("pointerUp", row, 300, { pointerId: 2, clientX: 100, clientY: 70 });
    expect(row.getAttribute("data-swipe-open")).toBeNull();
  });

  it("is just the row when off", () => {
    render(
      <SwipeActionsRow actions={actions()} disabled>
        <span>Row</span>
      </SwipeActionsRow>,
    );
    expect(document.querySelector("[data-swipe-row]")).toBeNull();
  });
});
