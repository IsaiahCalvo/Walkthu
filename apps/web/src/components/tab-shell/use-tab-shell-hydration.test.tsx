// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEY, type TabId, type UseTabStateReturn } from "./tab-state";
import {
  buildTabShellHydration,
  useTabShellHydration,
  walkthroughIdFromPathname,
} from "./use-tab-shell-hydration";

describe("tab shell hydration", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    window.__walkthroughTabShellMounted = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("extracts a walkthrough id from deep-link paths", () => {
    expect(walkthroughIdFromPathname("/walkthroughs/wt-1")).toBe("wt-1");
    expect(walkthroughIdFromPathname("/walkthroughs/wt-1?tab=notes")).toBe(
      "wt-1",
    );
    expect(walkthroughIdFromPathname("/")).toBeNull();
  });

  it("keeps stored tabs for ordinary home hydration", () => {
    const storedTabs: TabId[] = [
      { kind: "home" },
      { kind: "walkthrough", walkthroughId: "wt-1", name: "Main" },
    ];

    expect(buildTabShellHydration(storedTabs, "/")).toEqual({
      tabs: storedTabs,
      urlActiveWalkthroughId: null,
    });
  });

  it("adds a missing deep-linked walkthrough tab without duplicating existing tabs", () => {
    const storedTabs: TabId[] = [
      { kind: "home" },
      { kind: "walkthrough", walkthroughId: "wt-1", name: "Main" },
    ];

    expect(buildTabShellHydration(storedTabs, "/walkthroughs/wt-2")).toEqual({
      tabs: [
        ...storedTabs,
        { kind: "walkthrough", walkthroughId: "wt-2", name: "Walkthrough" },
      ],
      urlActiveWalkthroughId: "wt-2",
    });
    expect(buildTabShellHydration(storedTabs, "/walkthroughs/wt-1")).toEqual({
      tabs: storedTabs,
      urlActiveWalkthroughId: "wt-1",
    });
  });

  it("recovers invalid storage and applies home-only hydration after mount", () => {
    window.localStorage.setItem(STORAGE_KEY, "{bad json");
    window.history.replaceState(null, "", "/");
    const applyHydratedTabs = vi.fn<UseTabStateReturn["applyHydratedTabs"]>();

    const { unmount } = render(
      <HydrationHarness applyHydratedTabs={applyHydratedTabs} />,
    );

    expect(applyHydratedTabs).toHaveBeenCalledWith([{ kind: "home" }], null);
    expect(window.__walkthroughTabShellMounted).toBe(true);

    unmount();
    expect(window.__walkthroughTabShellMounted).toBe(false);
  });
});

function HydrationHarness({
  applyHydratedTabs,
}: {
  applyHydratedTabs: UseTabStateReturn["applyHydratedTabs"];
}) {
  useTabShellHydration({ applyHydratedTabs });
  return null;
}
