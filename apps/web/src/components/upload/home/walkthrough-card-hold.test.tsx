// @vitest-environment jsdom
// KAL-963 (Drawboard phone audit, 2026-12-21): press and hold a walk with a
// finger to open its menu where the finger is, as Drawboard's Dashboard and
// Survey's phone list do; and the list says how long ago a walk changed.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WalkthroughCard } from "./walkthrough-card";
import { relativeTime } from "./home-formatters";
import type { Walkthrough } from "./home-types";
import type { RowMenuAt } from "./home-row-menu";
import type { MouseEvent } from "react";

const walk: Walkthrough = {
  id: "w1",
  name: "Lobby",
  address: null,
  status: "draft",
  updated_at: "2026-12-11T09:00:00Z",
  thumbnail: null,
  size_bytes: 812,
} as unknown as Walkthrough;

function renderCard(over: { selectMode?: boolean } = {}) {
  const onOpenMenu = vi.fn<(at: RowMenuAt) => void>();
  const onClick = vi.fn<(event: MouseEvent<HTMLButtonElement>) => void>();
  const view = render(
    <WalkthroughCard w={walk} layout="list" selectMode={over.selectMode ?? false} selected={false} onClick={onClick} onOpenMenu={onOpenMenu} />,
  );
  const card = view.container.querySelector("[data-walkthrough-card='w1']") as HTMLButtonElement;
  return { card, onOpenMenu, onClick };
}

const touch = (x = 120, y = 300) => ({ pointerType: "touch", pointerId: 3, isPrimary: true, clientX: x, clientY: y });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("hold a walk for its menu (KAL-963)", () => {
  it("a finger held still opens the menu at the finger, and the lift does not open the walk", () => {
    const { card, onOpenMenu, onClick } = renderCard();
    fireEvent.pointerDown(card, touch());
    act(() => { vi.advanceTimersByTime(400); });
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
    expect(onOpenMenu.mock.calls[0][0]).toMatchObject({ x: 120, y: 300, touch: true });
    expect(onOpenMenu.mock.calls[0][0].trigger).toBe(card);
    fireEvent.pointerUp(card, touch());
    fireEvent.click(card);
    expect(onClick).not.toHaveBeenCalled();
    // Android's own long-press contextmenu right after does not open it again.
    fireEvent.contextMenu(card, { clientX: 120, clientY: 300 });
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
  });

  it("a quick tap still opens the walk", () => {
    const { card, onOpenMenu, onClick } = renderCard();
    fireEvent.pointerDown(card, touch());
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.pointerUp(window, touch());
    fireEvent.click(card);
    act(() => { vi.advanceTimersByTime(400); });
    expect(onOpenMenu).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("a press that moves (a scroll) opens nothing, and a mouse never holds", () => {
    const moved = renderCard();
    fireEvent.pointerDown(moved.card, touch());
    fireEvent.pointerMove(window, touch(120, 280));
    act(() => { vi.advanceTimersByTime(400); });
    expect(moved.onOpenMenu).not.toHaveBeenCalled();
    cleanup();
    const mouse = renderCard();
    fireEvent.pointerDown(mouse.card, { ...touch(), pointerType: "mouse" });
    act(() => { vi.advanceTimersByTime(400); });
    expect(mouse.onOpenMenu).not.toHaveBeenCalled();
  });

  it("Select mode has no hold", () => {
    const { card, onOpenMenu } = renderCard({ selectMode: true });
    fireEvent.pointerDown(card, touch());
    act(() => { vi.advanceTimersByTime(400); });
    expect(onOpenMenu).not.toHaveBeenCalled();
  });
});

describe("relative times read like Drawboard's phone list (KAL-963)", () => {
  it("counts weeks, then months, then shows the date past a year", () => {
    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const day = 86_400_000;
    expect(relativeTime(now - 3 * 60_000, now)).toBe("3 mins ago");
    expect(relativeTime(now - 7 * day, now)).toBe("1 week ago");
    expect(relativeTime(now - 22 * day, now)).toBe("3 weeks ago");
    expect(relativeTime(now - 40 * day, now)).toBe("1 month ago");
    expect(relativeTime(now - 200 * day, now)).toBe("6 months ago");
    expect(relativeTime(now - 400 * day, now)).toMatch(/2025/);
  });
});
