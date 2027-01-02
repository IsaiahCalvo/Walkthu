// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberLastDocument, writeStartAt } from "@/lib/start-at";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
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

  // Settings, "When the app opens" (KAL-1088).
  describe("the document to start with", () => {
    const LAST = { walkthroughId: "w9", name: "Level 9" };
    const start = (address = "/", ownerId = "me") => {
      window.history.replaceState(null, "", address);
      const opened = vi.fn();
      const stop = addWalkthroughEventListener("walkthrough.open", ({ detail }) => opened({ walkthroughId: detail.walkthroughId, name: detail.name }));
      const { unmount } = render(<HydrationHarness applyHydratedTabs={vi.fn()} ownerId={ownerId} />);
      stop();
      unmount();
      return opened.mock.calls.map(([one]) => one);
    };
    beforeEach(() => {
      window.sessionStorage.clear();
      window.localStorage.clear();
      rememberLastDocument("me", { id: "w9", name: "Level 9" });
    });

    it("stays on Home until somebody picks the last document, then opens it", () => {
      expect(start()).toEqual([]);
      writeStartAt("last");
      expect(start()).toEqual([LAST]);
    });

    it("leaves an address that asks for something, another person and a Home that was in front alone", () => {
      writeStartAt("last");
      expect(start("/?section=settings")).toEqual([]);
      expect(start("/walkthroughs/w1")).toEqual([]);
      expect(start("/", "you")).toEqual([]);
      rememberLastDocument("me", null);
      expect(start()).toEqual([]);
    });
  });
});

function HydrationHarness({
  applyHydratedTabs,
  ownerId,
}: {
  applyHydratedTabs: UseTabStateReturn["applyHydratedTabs"];
  ownerId?: string;
}) {
  useTabShellHydration({ applyHydratedTabs, ownerId });
  return null;
}
