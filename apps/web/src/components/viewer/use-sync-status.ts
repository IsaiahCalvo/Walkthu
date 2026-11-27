"use client";

import { useEffect, useRef, useState } from "react";
import { countPendingMedia } from "@/lib/pending-media";
import {
  countPendingRecordings,
  requestPendingRecordingsRetry,
  subscribePendingRecordings,
} from "@/lib/pending-recordings";
import { SYNC_STALL_MS, syncStatusView, type SyncStatusView } from "@/lib/sync-status";
import { pendingCommentCount } from "./comments/comments-store";
import { countDrafts } from "./pin-layer/draft-resend";
import { listPendingNodeChanges } from "./pin-layer/node-change-outbox";
import { listPendingNodes } from "./pin-layer/node-outbox";
import { listPendingMarkChanges, listPendingMarks } from "./stroke-layer/stroke-outbox";

// Reads the offline outboxes for one walkthrough. They keep their rows in
// localStorage and IndexedDB and tell no one when a row comes or goes, so the
// count is read again every couple of seconds, and at once when the
// connection or the kept recordings change.

const POLL_MS = 2_000;

/** Every change kept on this device that hasn't reached the server yet. */
export async function countWaitingChanges(walkthroughId: string): Promise<number> {
  const local =
    listPendingNodes(walkthroughId).length +
    listPendingNodeChanges(walkthroughId).length +
    listPendingMarks(walkthroughId).length +
    listPendingMarkChanges(walkthroughId).length +
    pendingCommentCount(walkthroughId) +
    countDrafts(walkthroughId);
  const [media, recordings] = await Promise.all([
    countPendingMedia(walkthroughId),
    countPendingRecordings(walkthroughId),
  ]);
  return local + media + recordings;
}

/** Asks every outbox to send what it keeps now (the card's Try again). */
export function retryWaitingChanges() {
  if (typeof window === "undefined") return;
  // The outboxes all send again when the connection comes back.
  window.dispatchEvent(new Event("online"));
  requestPendingRecordingsRetry();
}

function browserOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export function useSyncStatus(
  walkthroughId: string,
  enabled: boolean,
): { status: SyncStatusView; retry: () => void } {
  const [online, setOnline] = useState(true);
  const [waiting, setWaiting] = useState(0);
  const [stalled, setStalled] = useState(false);
  const waitingSinceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const read = () => {
      void countWaitingChanges(walkthroughId)
        .catch(() => 0)
        .then((count) => {
          if (cancelled) return;
          const isOnline = browserOnline();
          const now = Date.now();
          if (count === 0 || !isOnline) waitingSinceRef.current = null;
          else waitingSinceRef.current ??= now;
          const since = waitingSinceRef.current;
          setOnline(isOnline);
          setWaiting(count);
          setStalled(since !== null && now - since >= SYNC_STALL_MS);
        });
    };
    const readIfVisible = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      read();
    };
    read();
    const timer = window.setInterval(readIfVisible, POLL_MS);
    const unsubscribe = subscribePendingRecordings(read);
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    window.addEventListener("storage", read);
    document.addEventListener("visibilitychange", readIfVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      unsubscribe();
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
      window.removeEventListener("storage", read);
      document.removeEventListener("visibilitychange", readIfVisible);
    };
  }, [walkthroughId, enabled]);

  const retry = () => {
    // Back to "Saving…" while the outboxes try again.
    waitingSinceRef.current = null;
    setStalled(false);
    retryWaitingChanges();
  };

  return { status: syncStatusView({ online, waiting, stalled }), retry };
}
