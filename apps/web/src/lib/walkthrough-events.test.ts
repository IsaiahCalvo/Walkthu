import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  WALKTHROUGH_NODE_DOCK_ORDER_CHANGED_EVENT,
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  addWalkthroughEventListener,
  addWalkthroughSignalListener,
  createWalkthroughEvent,
  createWalkthroughSignal,
  dispatchWalkthroughEvent,
  dispatchWalkthroughSignal,
  isWalkthroughPdfAnnotationSelectionPayload,
  type WalkthroughBrowserEventPayloads,
} from "./walkthrough-events";

describe("walkthrough browser events", () => {
  it("requires walkthrough identity on saved and imported PDF annotation events", () => {
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.annotations.selection.changed"]
    >().toMatchTypeOf<{ walkthroughId: string }>();
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.annotations.available.changed"]
    >().toMatchTypeOf<{ walkthroughId: string }>();
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.annotations.deleted"]
    >().toMatchTypeOf<{ walkthroughId: string }>();
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.pdfAnnotations.selection.changed"]
    >().toMatchTypeOf<{ walkthroughId: string }>();
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.stroke.style.requested"]
    >().toMatchTypeOf<{
      walkthroughId: string;
      patch: { color?: string; widthPx?: number };
    }>();
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.stroke.selectionStyle.changed"]
    >().toMatchTypeOf<{ walkthroughId: string; selection: object | null }>();
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.annotations.history.requested"]
    >().toMatchTypeOf<{ walkthroughId: string; direction: "undo" | "redo" }>();
    expectTypeOf<
      WalkthroughBrowserEventPayloads["walkthrough.annotations.history.state.changed"]
    >().toMatchTypeOf<{
      walkthroughId: string;
      canUndo: boolean;
      canRedo: boolean;
      busy: boolean;
    }>();

    const event = createWalkthroughEvent(
      "walkthrough.annotations.selection.changed",
      { walkthroughId: "walk-1", annotationIds: ["annotation-1"] },
    );
    expect(event.detail.walkthroughId).toBe("walk-1");

    const pdfEvent = createWalkthroughEvent(
      "walkthrough.pdfAnnotations.selection.changed",
      {
        walkthroughId: "walk-1",
        annotationIds: ["pdf-annotation-1"],
        pageKey: "floor-1:0",
      },
    );
    expect(pdfEvent.detail.walkthroughId).toBe("walk-1");
  });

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

  it("recognizes only well-formed imported PDF selection payloads", () => {
    expect(
      isWalkthroughPdfAnnotationSelectionPayload({
        walkthroughId: "walk-1",
        annotationIds: ["annotation-1"],
        pageKey: "floor-1:0",
        subtype: "Ink",
        selectionMode: "add",
      }),
    ).toBe(true);
    expect(
      isWalkthroughPdfAnnotationSelectionPayload({ walkthroughId: "walk-1" }),
    ).toBe(true);

    for (const malformed of [
      undefined,
      null,
      "walk-1",
      {},
      { walkthroughId: "" },
      { walkthroughId: "   " },
      { walkthroughId: 1 },
      { walkthroughId: "walk-1", annotationIds: "annotation-1" },
      { walkthroughId: "walk-1", annotationIds: [""] },
      { walkthroughId: "walk-1", pageKey: 1 },
      { walkthroughId: "walk-1", pageKey: "" },
      { walkthroughId: "walk-1", subtype: 1 },
      { walkthroughId: "walk-1", selectionMode: "toggle" },
    ]) {
      expect(isWalkthroughPdfAnnotationSelectionPayload(malformed)).toBe(false);
    }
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

  it("creates and dispatches typed payloadless signal events", () => {
    const target = new EventTarget();
    const listener = vi.fn();
    const remove = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      listener,
      undefined,
      target,
    );

    const event = createWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
    expect(event.type).toBe("walkthrough:viewer-interaction");

    expect(
      dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT, target),
    ).toBe(true);
    remove();
    expect(
      dispatchWalkthroughSignal(
        WALKTHROUGH_NODE_DOCK_ORDER_CHANGED_EVENT,
        target,
      ),
    ).toBe(true);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0]).toBeInstanceOf(Event);
  });
});
