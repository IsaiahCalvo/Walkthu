// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SWIPE_ACTION_WIDTH,
  fullSwipeThreshold,
  releaseVelocity,
  settleSwipe,
  splitSwipeSides,
  swipeOffset,
} from "@/vendor/survey-viewer/src/utils/swipeActions.js";
import { SwipeActionsRow, type SwipeAction } from "./swipe-actions-row";

afterEach(cleanup);

describe("swipe rules (Survey's swipeActions, KAL-907 round 5)", () => {
  it("keeps one action a side: Delete on the right, the lead on the left", () => {
    const list = [
      { key: "share" },
      { key: "duplicate" },
      { key: "move" },
      { key: "delete", danger: true },
    ];
    expect(splitSwipeSides(Object.assign([...list], { lead: "share" }))).toEqual({ leading: [{ key: "share" }], trailing: [{ key: "delete", danger: true }] });
    expect(splitSwipeSides(list).leading).toEqual([{ key: "duplicate" }]);
    // A blocked action never slides in from the left.
    expect(splitSwipeSides([{ key: "share", reason: "No" }]).leading).toEqual([]);
  });

  it("follows the finger to the whole row on a side that can full-swipe, else to one block", () => {
    const sides = { leading: [{ key: "share" }], trailing: [{ key: "delete", danger: true, reason: "No" }], rowWidth: 360 };
    expect(SWIPE_ACTION_WIDTH).toBe(76);
    expect(swipeOffset(200, sides)).toBe(200);
    const past = swipeOffset(-200, sides);
    expect(past).toBeLessThan(-76);
    expect(past).toBeGreaterThan(-200);
    expect(swipeOffset(-50, { leading: [{ key: "share" }], trailing: [] })).toBe(0);
    expect(fullSwipeThreshold(1, 360)).toBeCloseTo(201.6);
  });

  it("opens past half the block, runs on an armed full swipe or a hard throw", () => {
    const base = { count: 1, rowWidth: 360, full: true, armed: false };
    expect(settleSwipe({ ...base, offset: -50, velocity: 0 })).toBe("open");
    expect(settleSwipe({ ...base, offset: -30, velocity: 0 })).toBe("close");
    expect(settleSwipe({ ...base, offset: -230, velocity: 0, armed: true })).toBe("full");
    expect(settleSwipe({ ...base, offset: 120, velocity: 1500 })).toBe("full");
    expect(settleSwipe({ ...base, offset: -230, velocity: 0, armed: true, full: false })).toBe("open");
    expect(releaseVelocity([[0, 100], [50, 60]])).toBe(-800);
    expect(releaseVelocity([[0, 1]])).toBe(0);
  });
});

function actions(run = vi.fn()): SwipeAction[] {
  return [
    { key: "share", label: "Share", run },
    { key: "delete", label: "Delete", danger: true, reason: "Not yours to delete", run },
  ];
}

/** A pointer event at a set time, so speed is the test's, not the machine's. */
function at(kind: "pointerDown" | "pointerMove" | "pointerUp", row: HTMLElement, time: number, init: PointerEventInit) {
  const event = createEvent[kind](row, { isPrimary: true, pointerType: "touch", ...init });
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
  it("opens on a right swipe to Share, runs it and shuts", () => {
    const run = vi.fn();
    const onRowClick = vi.fn();
    render(
      <SwipeActionsRow actions={actions(run)} lead="share">
        <button type="button" onClick={onRowClick}>Row</button>
      </SwipeActionsRow>,
    );
    const row = document.querySelector("[data-swipe-row]") as HTMLElement;
    // At rest nobody can reach the blocks behind the row.
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    swipe(row, 60);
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
        <button type="button" data-drag-handle="">Drag</button>
      </SwipeActionsRow>,
    );
    const row = document.querySelector("[data-swipe-row]") as HTMLElement;
    swipe(screen.getByRole("button", { name: "Drag" }), -SWIPE_ACTION_WIDTH);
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
    swipe(document.querySelector("[data-swipe-row]") as HTMLElement, -60);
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
    swipe(row, -20);
    expect(row.getAttribute("data-swipe-open")).toBeNull();
    swipe(row, -60);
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

  it("puts the red Delete behind the row's own edge, moved with the row", () => {
    // Two copies of this row shared Survey's class names, and the older one's
    // Delete was left outside the row: a swipe showed an empty gap (KAL-1018).
    render(
      <SwipeActionsRow actions={[{ key: "delete", label: "Delete", danger: true, run: vi.fn() }]}>
        <span>Row</span>
      </SwipeActionsRow>,
    );
    const row = document.querySelector("[data-swipe-row]") as HTMLElement;
    at("pointerDown", row, 0, { pointerId: 1, button: 0, clientX: 300, clientY: 20 });
    at("pointerMove", row, 100, { pointerId: 1, clientX: 290, clientY: 21 });
    at("pointerMove", row, 200, { pointerId: 1, clientX: 230, clientY: 21 });
    const block = row.querySelector<HTMLElement>(':scope > .swipe-row__layer[data-side="trailing"]');
    expect(block?.dataset.tone).toBe("danger");
    expect(row.hasAttribute("data-swipe-revealed")).toBe(true);
    expect(block?.style.transform).toBe("translate3d(-60px, 0, 0)");
    expect(row.querySelector<HTMLElement>(".swipe-row__content")?.style.transform).toBe("translate3d(-60px, 0, 0)");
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
