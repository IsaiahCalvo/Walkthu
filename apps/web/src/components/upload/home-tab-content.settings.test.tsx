// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { HomeTabContent } from "./home-tab-content";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("section=settings"),
}));
vi.mock("./home/settings-view", () => ({
  SettingsView: () => <div>Settings content</div>,
}));
vi.mock("./templates-panel", () => ({
  TemplatesPanel: () => null,
}));
vi.mock("./home/home-index", () => ({
  HomeIndex: () => null,
}));
vi.mock("./upload-progress-overlay", () => ({
  UploadProgressOverlay: () => null,
}));
vi.mock("@/components/viewer/share-modal", () => ({
  ShareModal: () => null,
}));
vi.mock("@/lib/walkthrough-events", () => ({
  addWalkthroughEventListener: () => () => undefined,
  dispatchWalkthroughEvent: vi.fn(),
  walkthroughHomeStatDeltaEventTypes: [],
}));

describe("HomeTabContent settings layout", () => {
  afterEach(() => {
    cleanup();
  });

  it("keeps scrolling on the outer page instead of the settings panel", () => {
    render(
      <HomeTabContent
        user={{
          id: "user-1",
          email: "owner@example.com",
          displayName: "Owner",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "free",
          billingPlanId: "free",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{
          hasNextPage: false,
          nextCursor: null,
        }}
        templates={[]}
        initialWorkspace={null}
      />,
    );

    const settingsPanel = screen.getByText("Settings content").closest("main");
    const settingsSection = settingsPanel?.parentElement;
    const homePage = screen.getByTestId("home-tab-content");
    const homeNavigation = screen.getByRole("navigation", {
      name: "Home navigation",
    });

    expect(homePage.classList.contains("overflow-y-scroll")).toBe(true);
    expect(homeNavigation.className).toMatch(/\bsticky\b/);
    expect(homeNavigation.className).toMatch(/\btop-0\b/);
    expect(homeNavigation.className).not.toMatch(/overflow-y-(?:auto|scroll)/);
    expect(settingsPanel?.className).not.toMatch(/overflow-y-(?:auto|scroll)/);
    expect(settingsSection?.className).not.toMatch(/overflow-y-(?:auto|scroll)/);
    expect(homePage.style.scrollbarGutter).toBe("");
    expect(settingsPanel?.style.scrollbarGutter).toBe("");
    expect(settingsSection?.style.scrollbarGutter).toBe("");
  });
});
