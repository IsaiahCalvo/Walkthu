// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

describe("walk renames reach this browser's other tabs (#514)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("shows another tab's rename here and sends this tab's rename out", async () => {
    const channels: FakeChannel[] = [];
    class FakeChannel extends EventTarget {
      constructor(readonly name: string) {
        super();
        channels.push(this);
      }
      postMessage(data: unknown) {
        for (const other of channels) {
          if (other !== this && other.name === this.name) {
            other.dispatchEvent(new MessageEvent("message", { data }));
          }
        }
      }
    }
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    const sync = await import("./walkthrough-rename-sync");
    const renamed = vi.fn();
    window.addEventListener("walkthrough.renamed", (event) =>
      renamed((event as CustomEvent).detail),
    );
    const stop = sync.listenForWalkthroughRenamesInOtherTabs();

    const otherTab = new FakeChannel("walkthru-walk-renamed");
    const sent = vi.fn();
    otherTab.addEventListener("message", (event) => sent((event as MessageEvent).data));

    otherTab.postMessage({ walkthroughId: "wt-1", name: "Tab B name" });
    expect(renamed).toHaveBeenLastCalledWith({ walkthroughId: "wt-1", name: "Tab B name" });

    sync.announceWalkthroughRename("wt-1", "Tab A name");
    expect(sent).toHaveBeenLastCalledWith({ walkthroughId: "wt-1", name: "Tab A name" });
    stop();
  });
});

// Walkthru #1095: after a rename inside the walk, Documents was handed a list
// read before the rename and showed the old name until opened again.
describe("a list read before a rename shows the new name", () => {
  afterEach(() => {
    vi.resetModules();
    vi.useRealTimers();
  });

  it("covers the old name until the list catches up", async () => {
    const sync = await import("./walkthrough-rename-sync");
    sync.clearRecentWalkthroughRenamesForTests();
    sync.announceWalkthroughRename("wt-1", "New name");

    const stale = [
      { id: "wt-1", name: "Old name" },
      { id: "wt-2", name: "Other" },
    ];
    expect(sync.withRecentWalkthroughRenames(stale).map((w) => w.name)).toEqual(["New name", "Other"]);

    // The server's list now has the new name: nothing is covered any more,
    // so a later rename somewhere else shows as it comes.
    sync.withRecentWalkthroughRenames([{ id: "wt-1", name: "New name" }]);
    expect(sync.withRecentWalkthroughRenames([{ id: "wt-1", name: "Renamed elsewhere" }])[0].name).toBe(
      "Renamed elsewhere",
    );
  });

  it("stops covering after a few minutes", async () => {
    const sync = await import("./walkthrough-rename-sync");
    sync.clearRecentWalkthroughRenamesForTests();
    sync.announceWalkthroughRename("wt-1", "New name");
    const later = Date.now() + 6 * 60_000;
    expect(sync.withRecentWalkthroughRenames([{ id: "wt-1", name: "Old name" }], later)[0].name).toBe("Old name");
  });
});
