// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabStrip } from "./tab-strip";
import type { TabId } from "./tab-state";

const callbacks: Array<(entries: unknown[]) => void> = [];
class FakeResizeObserver {
  constructor(callback: (entries: unknown[]) => void) {
    callbacks.push(callback);
  }
  observe() {}
  disconnect() {}
}

function size(el: HTMLElement, props: Record<string, number>) {
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(el, key, { configurable: true, value });
  }
}

const tabs: TabId[] = [
  { kind: "home" },
  { kind: "walkthrough", walkthroughId: "wt-1", name: "First walk" },
  { kind: "walkthrough", walkthroughId: "wt-2", name: "Chain-1202" },
];

// #642: at 360 wide the active tab's end and its close X sat under the
// Nightly badge, because the strip shrank after the tab was scrolled into view.
describe("TabStrip keeps the active tab in view when sizes change", () => {
  beforeEach(() => {
    callbacks.length = 0;
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("scrolls the active tab back into view after the strip gets narrower", () => {
    render(
      <TabStrip
        state={{ tabs, activeIndex: 2 }}
        actions={{ openWalkthrough: vi.fn(), closeTab: vi.fn(), setActive: vi.fn(), reorderTabs: vi.fn() }}
        onCloseTabs={vi.fn()}
        user={{ id: "u1", email: "tester@example.com", displayName: "QA Tester" }}
        isNightly
        onActivateHome={vi.fn()}
        onActivateWalkthrough={vi.fn()}
      />,
    );
    const scroller = screen.getByTestId("tab-strip").children[0] as HTMLElement;
    const active = scroller.querySelector<HTMLElement>('[data-active="true"]')!;
    expect(active).toBeTruthy();

    // The tab ends at 300px and the strip, once the menu fills in, shows 252px.
    size(active, { offsetLeft: 180, offsetWidth: 120 });
    size(scroller, { clientWidth: 252 });
    scroller.scrollLeft = 0;
    act(() => {
      for (const callback of callbacks) callback([]);
    });

    expect(scroller.scrollLeft).toBe(300 - 252);
  });

  // #714: at 360 wide with two walks open, Home scrolled off the left edge.
  it("pins Home at the left and brings a tab hidden under it back beside it", () => {
    render(
      <TabStrip
        state={{ tabs, activeIndex: 1 }}
        actions={{ openWalkthrough: vi.fn(), closeTab: vi.fn(), setActive: vi.fn(), reorderTabs: vi.fn() }}
        onCloseTabs={vi.fn()}
        user={{ id: "u1", email: "tester@example.com", displayName: "QA Tester" }}
        isNightly
        onActivateHome={vi.fn()}
        onActivateWalkthrough={vi.fn()}
      />,
    );
    const scroller = screen.getByTestId("tab-strip").children[0] as HTMLElement;
    const home = screen.getByTestId("tab-pill-home");
    expect(home.className).toMatch(/(^|\s)sticky(\s|$)/);
    expect(home.className).toMatch(/(^|\s)left-0(\s|$)/);

    const active = scroller.querySelector<HTMLElement>('[data-active="true"]')!;
    expect(active.dataset.walkthroughId).toBe("wt-1");
    size(home, { offsetLeft: 0, offsetWidth: 44 });
    size(active, { offsetLeft: 44, offsetWidth: 136 });
    size(scroller, { clientWidth: 248 });
    scroller.scrollLeft = 60;
    act(() => {
      for (const callback of callbacks) callback([]);
    });

    expect(scroller.scrollLeft).toBe(0);
  });

  it("gives the active tab room for its name on a phone", () => {
    render(
      <TabStrip
        state={{ tabs, activeIndex: 2 }}
        actions={{ openWalkthrough: vi.fn(), closeTab: vi.fn(), setActive: vi.fn(), reorderTabs: vi.fn() }}
        onCloseTabs={vi.fn()}
        user={{ id: "u1", email: "tester@example.com", displayName: "QA Tester" }}
        isNightly
        onActivateHome={vi.fn()}
        onActivateWalkthrough={vi.fn()}
      />,
    );
    const [first, second] = screen.getAllByTestId("tab-pill-walkthrough");
    expect(second.className).toContain("max-md:min-w-[136px]");
    expect(first.className).not.toContain("min-w-[136px]");
  });
});
