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
