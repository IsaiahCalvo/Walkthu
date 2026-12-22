// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabStrip } from "./tab-strip";
import type { TabActions, TabId } from "./tab-state";

const TEST_USER = {
  id: "user-1",
  email: "tester@example.com",
  displayName: "QA Tester",
};

function makeTabs(count: number): TabId[] {
  return [
    { kind: "home" },
    ...Array.from({ length: count }, (_, i) => ({
      kind: "walkthrough" as const,
      walkthroughId: `wt-${i + 1}`,
      name: `Pass${149 + i} South Amboy Floor ${i + 1}`,
    })),
  ];
}

function createTouchEvent(
  type: "touchstart" | "touchmove" | "touchend",
  clientX: number,
  clientY: number,
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const touchPoint = { identifier: 1, clientX, clientY, pageX: clientX, pageY: clientY };
  const activeTouches = type === "touchend" ? [] : [touchPoint];
  Object.defineProperty(event, "touches", { value: activeTouches });
  Object.defineProperty(event, "targetTouches", { value: activeTouches });
  Object.defineProperty(event, "changedTouches", { value: [touchPoint] });
  return event;
}

function renderStrip(overrides?: {
  tabCount?: number;
  activeIndex?: number;
  isNightly?: boolean;
}) {
  const actions: TabActions = {
    openWalkthrough: vi.fn(),
    closeTab: vi.fn(),
    setActive: vi.fn(),
    reorderTabs: vi.fn(),
  };
  const onActivateHome = vi.fn();
  const onActivateWalkthrough = vi.fn();
  const tabCount = overrides?.tabCount ?? 4;
  const activeIndex = overrides?.activeIndex ?? 0;

  render(
    <TabStrip
      state={{ tabs: makeTabs(tabCount), activeIndex }}
      actions={actions}
      user={TEST_USER}
      isNightly={overrides?.isNightly ?? true}
      onActivateHome={onActivateHome}
      onActivateWalkthrough={onActivateWalkthrough}
    />,
  );

  const strip = screen.getByTestId("tab-strip");
  const scroller = strip.children[0] as HTMLElement;
  return { strip, scroller, actions, onActivateHome, onActivateWalkthrough };
}

afterEach(() => {
  cleanup();
});

describe("TabStrip touch swipe and desktop wheel scrolling (#554)", () => {
  it("allows horizontal touch swipes and vertical scroll chaining on the scroller and idle tabs while keeping the Nightly badge fixed outside", () => {
    const { strip, scroller } = renderStrip({ tabCount: 4, activeIndex: 1, isNightly: true });
    const badge = screen.getByTestId("nightly-tab-badge");
    const avatar = screen.getByTestId("avatar-menu");

    expect(Array.from(strip.children)).toEqual([scroller, badge, avatar]);
    expect(scroller.contains(badge)).toBe(false);
    expect(badge.className).toContain("shrink-0");

    expect(scroller.className).toContain("overflow-x-auto");
    expect(scroller.className).toContain("overflow-y-hidden");
    expect(scroller.className).toContain("overscroll-x-contain");
    expect(scroller.className).toContain("touch-manipulation");
    expect(scroller.className).not.toContain("touch-none");

    for (const pill of screen.getAllByTestId("tab-pill-walkthrough")) {
      expect(pill.className).toContain("touch-manipulation");
      expect(pill.className).not.toContain("touch-none");
      expect(pill.className).not.toContain("touch-pan-x");
    }
  });

  it("does not block native horizontal or vertical touch swipes starting on a tab title or empty space", () => {
    const { scroller, actions, onActivateWalkthrough } = renderStrip({
      tabCount: 4,
      activeIndex: 0,
    });
    const firstTabButton = screen.getByRole("button", {
      name: "Pass149 South Amboy Floor 1",
    });

    // Horizontal swipe starting on a tab title moves past the 5px TouchSensor
    // tolerance before the 160ms hold delay, so dnd-kit cancels without
    // calling preventDefault and leaves scrolling to the browser.
    const hStart = createTouchEvent("touchstart", 220, 22);
    const hMove = createTouchEvent("touchmove", 120, 22);
    const hEnd = createTouchEvent("touchend", 120, 22);
    firstTabButton.dispatchEvent(hStart);
    firstTabButton.dispatchEvent(hMove);
    firstTabButton.dispatchEvent(hEnd);

    expect(hStart.defaultPrevented).toBe(false);
    expect(hMove.defaultPrevented).toBe(false);
    expect(actions.reorderTabs).not.toHaveBeenCalled();
    expect(onActivateWalkthrough).not.toHaveBeenCalled();

    // Vertical swipe starting on a tab title also stays unblocked so page
    // scrolling still works.
    const vStart = createTouchEvent("touchstart", 180, 22);
    const vMove = createTouchEvent("touchmove", 180, 140);
    const vEnd = createTouchEvent("touchend", 180, 140);
    firstTabButton.dispatchEvent(vStart);
    firstTabButton.dispatchEvent(vMove);
    firstTabButton.dispatchEvent(vEnd);

    expect(vStart.defaultPrevented).toBe(false);
    expect(vMove.defaultPrevented).toBe(false);

    // Horizontal swipe starting on empty space inside the scroll lane.
    const emptyStart = createTouchEvent("touchstart", 260, 22);
    const emptyMove = createTouchEvent("touchmove", 100, 22);
    const emptyEnd = createTouchEvent("touchend", 100, 22);
    scroller.dispatchEvent(emptyStart);
    scroller.dispatchEvent(emptyMove);
    scroller.dispatchEvent(emptyEnd);

    expect(emptyStart.defaultPrevented).toBe(false);
    expect(emptyMove.defaultPrevented).toBe(false);
  });

  it("still activates a walkthrough tab on tap", () => {
    const { actions, onActivateWalkthrough } = renderStrip({
      tabCount: 4,
      activeIndex: 0,
    });
    const fourthTabButton = screen.getByRole("button", {
      name: "Pass152 South Amboy Floor 4",
    });

    fireEvent.click(fourthTabButton);

    expect(actions.setActive).toHaveBeenCalledWith(4);
    expect(onActivateWalkthrough).toHaveBeenCalledWith("wt-4", 4);
  });

  it("keeps desktop mouse-wheel scrolling unblocked on the tab strip and tab titles", () => {
    const { scroller } = renderStrip({ tabCount: 4, activeIndex: 1 });
    const firstTabButton = screen.getByRole("button", {
      name: "Pass149 South Amboy Floor 1",
    });

    const wheelOnScroller = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaX: 140,
      deltaY: 0,
    });
    scroller.dispatchEvent(wheelOnScroller);
    expect(wheelOnScroller.defaultPrevented).toBe(false);

    const wheelOnTab = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaX: 140,
      deltaY: 0,
    });
    firstTabButton.dispatchEvent(wheelOnTab);
    expect(wheelOnTab.defaultPrevented).toBe(false);
  });
});

describe("TabStrip on a phone's Home", () => {
  it("hides while Home is the only tab and comes in with the first walkthrough", () => {
    const { strip } = renderStrip({ tabCount: 0 });
    expect(strip.className).toContain("phone:data-home-only:hidden");
    expect(strip.hasAttribute("data-home-only")).toBe(true);
    cleanup();
    expect(renderStrip({ tabCount: 1 }).strip.hasAttribute("data-home-only")).toBe(false);
  });
});
