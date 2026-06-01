import { describe, expect, it, vi } from "vitest";
import {
  addWalkthroughEventListener,
  createWalkthroughEvent,
  dispatchWalkthroughEvent,
} from "./walkthrough-events";

describe("walkthrough browser events", () => {
  it("creates typed CustomEvents with stable names and payloads", () => {
    const event = createWalkthroughEvent("walkthrough.media.confirmed", {
      walkthroughId: "walk-1",
      nodeId: "node-1",
      mediaId: "media-1",
      kind: "photo",
      counted: true,
    });

    expect(event.type).toBe("walkthrough.media.confirmed");
    expect(event.detail.mediaId).toBe("media-1");
  });

  it("dispatches through the typed helper target", () => {
    const target = new EventTarget();
    const listener = vi.fn();
    target.addEventListener("walkthrough.notes.changed", listener);

    const dispatched = dispatchWalkthroughEvent(
      "walkthrough.notes.changed",
      {
        walkthroughId: "walk-1",
        scope: "walkthrough",
        id: "walk-1",
        delta: 1,
      },
      target as Window,
    );

    expect(dispatched).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0]?.[0] as CustomEvent).detail.delta).toBe(1);
  });

  it("removes typed listeners", () => {
    const target = new EventTarget();
    const listener = vi.fn();
    const remove = addWalkthroughEventListener(
      "walkthrough.tab.activated",
      listener,
      undefined,
      target as Window,
    );

    target.dispatchEvent(
      createWalkthroughEvent("walkthrough.tab.activated", {
        kind: "home",
        cached: true,
        path: "/",
      }),
    );
    remove();
    target.dispatchEvent(
      createWalkthroughEvent("walkthrough.tab.activated", {
        kind: "home",
        cached: false,
        path: "/",
      }),
    );

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
