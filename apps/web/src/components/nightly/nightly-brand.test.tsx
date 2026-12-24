// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NightlyBrand, NightlyTabBadge } from "./nightly-brand";
import { TabStrip } from "@/components/tab-shell/tab-strip";
import type { TabActions, TabId } from "@/components/tab-shell/tab-state";

const TEST_USER = {
  id: "user-1",
  email: "tester@example.com",
  displayName: "QA Tester",
};

const NOOP_ACTIONS: TabActions = {
  openWalkthrough: vi.fn(),
  closeTab: vi.fn(),
  setActive: vi.fn(),
  reorderTabs: vi.fn(),
};

function makeTabs(count: number): TabId[] {
  const names = [
    "Pass149 South Amboy QA",
    "Pass151 South Amboy East",
    "Pass152 South Amboy West",
    "Pass153 South Amboy North",
  ];
  return [
    { kind: "home" },
    ...Array.from({ length: count }, (_, i) => ({
      kind: "walkthrough" as const,
      walkthroughId: `wt-${i + 1}`,
      name: names[i] ?? `Walk ${i + 1}`,
    })),
  ];
}

function renderTabStrip({
  tabCount,
  isNightly,
}: {
  tabCount: number;
  isNightly?: boolean;
}) {
  return render(
    <TabStrip
      state={{ tabs: makeTabs(tabCount), activeIndex: tabCount > 0 ? 1 : 0 }}
      actions={NOOP_ACTIONS}
      onCloseTabs={vi.fn()}
      user={TEST_USER}
      isNightly={isNightly}
      onActivateHome={vi.fn()}
      onActivateWalkthrough={vi.fn()}
    />,
  );
}

describe("NightlyBrand", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("keeps the top stripe visible everywhere and hides the centered pill over tabs on narrow screens (#426)", () => {
    const { container } = render(<NightlyBrand />);

    const stripe = container.querySelector('[aria-hidden="true"]');
    expect(stripe).not.toBeNull();
    expect(stripe?.className).toContain("h-[3px]");
    expect(stripe?.className).not.toContain("max-sm:hidden");
    expect(stripe?.className).not.toContain("max-md:hidden");

    const badge = screen.getByRole("note", { name: /nightly/i });
    expect(badge.textContent).toBe("Nightly");
    // Desktop centered placement remains intact.
    expect(badge.className).toContain("fixed");
    expect(badge.className).toContain("left-1/2");
    expect(badge.className).toContain("-translate-x-1/2");
    // Phone/narrow screens hide the centered pill when the tab strip or an open
    // walkthrough tab sits under the middle of the top bar.
    expect(badge.className).toContain(
      "max-sm:[html:has([data-testid=tab-strip])_&]:hidden",
    );
    expect(badge.className).toContain(
      "max-md:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden",
    );
    expect(badge.className).toContain(
      "[@media(max-height:640px)]:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden",
    );
  });

  it("hides the floating centered pill whenever the signed-in tab strip is present (#534)", () => {
    render(<NightlyBrand />);
    const badge = screen.getByRole("note", { name: /nightly/i });
    expect(badge.className).toContain("[html:has([data-testid=tab-strip])_&]:hidden");
  });

  it("renders NightlyTabBadge as a non-shrinking visible badge that never hides on narrow screens (#534)", () => {
    render(<NightlyTabBadge />);
    const badge = screen.getByTestId("nightly-tab-badge");
    expect(badge.getAttribute("role")).toBe("note");
    expect(badge.textContent).toBe("Nightly");
    expect(badge.className).toContain("shrink-0");
    expect(badge.className).toContain("pointer-events-none");
    expect(badge.classList.contains("hidden")).toBe(false);
    expect(badge.className).not.toContain("max-sm:hidden");
    expect(badge.className).not.toContain("max-md:hidden");
  });
});

describe("TabStrip Nightly badge slot (#534)", () => {
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: originalInnerWidth,
    });
    vi.unstubAllEnvs();
  });

  it("places the fixed Nightly slot between the scrollable tab strip and avatar on Nightly", () => {
    renderTabStrip({ tabCount: 2, isNightly: true });

    const strip = screen.getByTestId("tab-strip");
    const scroller = strip.children[0] as HTMLElement;
    const badge = screen.getByTestId("nightly-tab-badge");
    const avatar = screen.getByTestId("avatar-menu");

    expect(Array.from(strip.children)).toEqual([scroller, badge, avatar]);
    expect(scroller.className).toContain("min-w-0");
    expect(scroller.className).toContain("flex-1");
    expect(scroller.className).toContain("overflow-x-auto");
    expect(badge.className).toContain("shrink-0");
    expect(badge.textContent).toBe("Nightly");
  });

  it("renders nothing in the Nightly slot on Stable so the header is unchanged", () => {
    renderTabStrip({ tabCount: 2, isNightly: false });

    const strip = screen.getByTestId("tab-strip");
    const scroller = strip.children[0] as HTMLElement;
    const avatar = screen.getByTestId("avatar-menu");

    expect(screen.queryByTestId("nightly-tab-badge")).toBeNull();
    expect(Array.from(strip.children)).toEqual([scroller, avatar]);
  });

  it("defaults the Nightly slot from NEXT_PUBLIC_RELEASE_CHANNEL when isNightly prop is omitted", () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
    const { unmount } = renderTabStrip({ tabCount: 2 });
    expect(screen.getByTestId("nightly-tab-badge")).not.toBeNull();
    unmount();

    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "stable");
    renderTabStrip({ tabCount: 2 });
    expect(screen.queryByTestId("nightly-tab-badge")).toBeNull();
  });

  it("keeps the badge visible beside the avatar with 4 tabs at 1280px and 1024px", () => {
    for (const width of [1280, 1024]) {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: width,
      });
      const { unmount } = renderTabStrip({ tabCount: 4, isNightly: true });
      const strip = screen.getByTestId("tab-strip");
      const scroller = strip.children[0] as HTMLElement;
      const badge = screen.getByTestId("nightly-tab-badge");
      const avatar = screen.getByTestId("avatar-menu");

      expect(screen.getAllByTestId("tab-pill-walkthrough")).toHaveLength(4);
      expect(badge.classList.contains("hidden")).toBe(false);
      expect(scroller.contains(badge)).toBe(false);
      expect(avatar.contains(badge)).toBe(false);
      expect(Array.from(strip.children)).toEqual([scroller, badge, avatar]);
      unmount();
    }
  });

  it("keeps the badge visible with no overlap at 390px wide with 4 tabs", () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 390,
    });
    renderTabStrip({ tabCount: 4, isNightly: true });

    const strip = screen.getByTestId("tab-strip");
    const scroller = strip.children[0] as HTMLElement;
    const badge = screen.getByTestId("nightly-tab-badge");
    const avatar = screen.getByTestId("avatar-menu");

    // All 4 walkthrough tabs stay inside the horizontally scrollable region
    // while the badge stays visible in its own non-shrinking slot before avatar.
    expect(screen.getAllByTestId("tab-pill-walkthrough")).toHaveLength(4);
    expect(scroller.className).toContain("overflow-x-auto");
    expect(scroller.className).toContain("min-w-0");
    expect(scroller.className).toContain("flex-1");
    expect(badge.classList.contains("hidden")).toBe(false);
    expect(badge.className).not.toContain("max-sm:hidden");
    expect(badge.className).not.toContain("max-md:hidden");
    expect(badge.className).toContain("shrink-0");
    expect(scroller.contains(badge)).toBe(false);
    expect(Array.from(strip.children)).toEqual([scroller, badge, avatar]);
  });
});
