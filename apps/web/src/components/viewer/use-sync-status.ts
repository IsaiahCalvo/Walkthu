"use client";

import { useEffect, useRef, useState } from "react";
import { countPendingMedia } from "@/lib/pending-media";
import {
  countPendingRecordings,
  requestPendingRecordingsRetry,
  subscribePendingRecordings,
} from "@/lib/pending-recordings";
import { SYNC_STALL_MS, syncStatusView, type SyncStatusView } from "@/lib/sync-status";
import { useSignedOut } from "@/lib/use-signed-out";
import { subscribeWaitingChanges } from "@/lib/waiting-changes";
import { pendingWalkthroughRenameCount } from "@/lib/walkthrough-rename-outbox";
import { pendingCommentCount } from "./comments/comments-store";
import { countDrafts } from "./pin-layer/draft-resend";
import { listPendingNodeChanges } from "./pin-layer/node-change-outbox";
import { listPendingNodes } from "./pin-layer/node-outbox";
import { listPendingMarkChanges, listPendingMarks } from "./stroke-layer/stroke-outbox";

// Reads the offline outboxes for one walkthrough. Node changes and typed notes
// say when one is kept or sent (lib/waiting-changes.ts), and so do recordings.
// The other outboxes tell no one, so the count is also read again every couple
// of seconds.

const ACTIVE_POLL_MS = 2_000;
const IDLE_POLL_MS = 30_000;
/** Lets a burst of changes, or a word being typed, count once. */
const CHANGE_SETTLE_MS = 150;

/** Every change kept on this device that hasn't reached the server yet. */
export async function countWaitingChanges(walkthroughId: string): Promise<number> {
  const local =
    listPendingNodes(walkthroughId).length +
    listPendingNodeChanges(walkthroughId).length +
    listPendingMarks(walkthroughId).length +
    listPendingMarkChanges(walkthroughId).length +
    pendingCommentCount(walkthroughId) +
    countDrafts(walkthroughId) +
    pendingWalkthroughRenameCount(walkthroughId);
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
  const signedOut = useSignedOut(enabled);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | null = null;

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNext = (delayMs: number) => {
      clearTimer();
      if (cancelled) return;
      timer = window.setTimeout(() => {
        timer = null;
        readIfVisible();
      }, delayMs);
    };

    const read = () => {
      clearTimer();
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
          scheduleNext(count > 0 || !isOnline ? ACTIVE_POLL_MS : IDLE_POLL_MS);
        });
    };
    const readIfVisible = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        clearTimer();
        return;
      }
      read();
    };
    readIfVisible();
    const unsubscribe = subscribePendingRecordings(read);
    let settle: number | null = null;
    const unsubscribeWaiting = subscribeWaitingChanges(() => {
      settle ??= window.setTimeout(() => {
        settle = null;
        readIfVisible();
      }, CHANGE_SETTLE_MS);
    });
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    window.addEventListener("storage", read);
    document.addEventListener("visibilitychange", readIfVisible);
    return () => {
      cancelled = true;
      clearTimer();
      unsubscribe();
      unsubscribeWaiting();
      if (settle !== null) window.clearTimeout(settle);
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

  return { status: syncStatusView({ online, waiting, stalled, signedOut }), retry };
}
