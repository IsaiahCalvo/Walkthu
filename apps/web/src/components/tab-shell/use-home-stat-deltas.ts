"use client";

import { useEffect } from "react";
import {
  recordWalkthroughStatDelta,
  type WalkthroughStatEvent,
} from "@/components/upload/home-stats";
import {
  addWalkthroughEventListener,
  walkthroughHomeStatDeltaEventTypes,
  type WalkthroughHomeStatDeltaEvent,
  type WalkthroughHomeStatDeltaEventType,
} from "@/lib/walkthrough-events";

export function homeStatDeltaForEvent(
  event: WalkthroughHomeStatDeltaEvent,
  pathname: string,
): { walkthroughId: string; delta: WalkthroughStatEvent } | null {
  if (pathname === "/") return null;
  const walkthroughId = event.detail?.walkthroughId;
  if (!walkthroughId) return null;

  switch (event.type) {
    case "walkthrough.node.placed":
      return { walkthroughId, delta: { nodesDelta: 1 } };
    case "walkthrough.node.createFailed":
    case "walkthrough.node.deleted":
      return { walkthroughId, delta: { nodesDelta: -1 } };
    case "walkthrough.notes.changed":
      return event.detail?.delta
        ? { walkthroughId, delta: { notesDelta: event.detail.delta } }
        : null;
    case "walkthrough.media.started":
      return event.detail?.kind === "photo"
        ? { walkthroughId, delta: { photosDelta: 1 } }
        : null;
    case "walkthrough.media.confirmed":
      if (event.detail?.kind === "audio") {
        return event.detail.durationMs && event.detail.durationMs > 0
          ? {
              walkthroughId,
              delta: { audioMsDelta: event.detail.durationMs },
            }
          : null;
      }
      return event.detail?.kind === "photo" && !event.detail.counted
        ? { walkthroughId, delta: { photosDelta: 1 } }
        : null;
    case "walkthrough.media.failed":
      return event.detail?.kind === "photo" && event.detail.counted
        ? { walkthroughId, delta: { photosDelta: -1 } }
        : null;
    case "walkthrough.recording.completed":
      return event.detail?.durationMs
        ? {
            walkthroughId,
            delta: { audioMsDelta: event.detail.durationMs },
          }
        : null;
  }
}

export function useHomeStatDeltas() {
  useEffect(() => {
    function onHomeStatEvent(event: WalkthroughHomeStatDeltaEvent) {
      const result = homeStatDeltaForEvent(event, window.location.pathname);
      if (!result) return;
      recordWalkthroughStatDelta(result.walkthroughId, result.delta);
    }

    const removeListeners = walkthroughHomeStatDeltaEventTypes.map((eventType) =>
      addWalkthroughEventListener<WalkthroughHomeStatDeltaEventType>(
        eventType,
        onHomeStatEvent,
      ),
    );
    return () => {
      for (const removeListener of removeListeners) removeListener();
    };
  }, []);
}
