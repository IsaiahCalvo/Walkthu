"use client";

import { useEffect, useRef, useState } from "react";
import { LOCAL_ROWS_ADDED_EVENT } from "@/lib/local-rows";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import { SAVES_IN_FLIGHT_EVENT, savesInFlight } from "@/lib/saves-in-flight";
import { formValuesWaiting } from "./form-fields/form-values-store";
import { layersWaiting } from "./layers/layers-store";
import { countPendingMedia } from "@/lib/pending-media";
import {
  countPendingRecordings,
  requestPendingRecordingsRetry,
  subscribePendingRecordings,
} from "@/lib/pending-recordings";
import { SYNC_STALL_MS, syncStatusView, type SyncStatusView } from "@/lib/sync-status";
import { useSignedOut } from "@/lib/use-signed-out";
import { pendingWalkthroughRenameCount } from "@/lib/walkthrough-rename-outbox";
import { pendingCommentCount } from "./comments/comments-store";
import { countDrafts } from "./pin-layer/draft-resend";
import { listPendingNodeChanges } from "./pin-layer/node-change-outbox";
import { listPendingNodes } from "./pin-layer/node-outbox";
import { listPendingMarkChanges, listPendingMarks } from "./stroke-layer/stroke-outbox";

// Reads the offline outboxes for one walkthrough. They keep their rows in
// localStorage and IndexedDB, so the count is read again every couple of
// seconds while anything waits, and at once when a change is kept
// (local-rows.ts), or the connection or the kept recordings change. Without
// that, a save that had just failed read "Up to date" for up to 30 s
// (Walkthu #1002).

const ACTIVE_POLL_MS = 2_000;
const IDLE_POLL_MS = 30_000;
/** A save that is answered sooner than this doesn't flash the dot. */
const SAVE_SHOWS_AFTER_MS = 400;

/** Every change kept on this device that hasn't reached the server yet. */
export async function countWaitingChanges(walkthroughId: string): Promise<number> {
  const local =
    listPendingNodes(walkthroughId).length +
    listPendingNodeChanges(walkthroughId).length +
    listPendingMarks(walkthroughId).length +
    listPendingMarkChanges(walkthroughId).length +
    pendingCommentCount(walkthroughId) +
    countDrafts(walkthroughId) +
    pendingWalkthroughRenameCount(walkthroughId) +
    (layersWaiting(walkthroughId) ? 1 : 0) +
    formValuesWaiting(walkthroughId) +
    (isNewWalk(walkthroughId) ? 1 : 0);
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
  const [sending, setSending] = useState(0);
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
          const onTheWay = savesInFlight(walkthroughId);
          const open = count + onTheWay;
          if (open === 0 || !isOnline) waitingSinceRef.current = null;
          else waitingSinceRef.current ??= now;
          const since = waitingSinceRef.current;
          setOnline(isOnline);
          setWaiting(count);
          setSending(onTheWay);
          setStalled(since !== null && now - since >= SYNC_STALL_MS);
          scheduleNext(open > 0 || !isOnline ? ACTIVE_POLL_MS : IDLE_POLL_MS);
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
    const onSaves = () => {
      if (savesInFlight(walkthroughId) > 0) scheduleNext(SAVE_SHOWS_AFTER_MS);
      else read();
    };
    readIfVisible();
    const unsubscribe = subscribePendingRecordings(read);
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    window.addEventListener("storage", read);
    window.addEventListener(LOCAL_ROWS_ADDED_EVENT, read);
    window.addEventListener(SAVES_IN_FLIGHT_EVENT, onSaves);
    document.addEventListener("visibilitychange", readIfVisible);
    return () => {
      cancelled = true;
      clearTimer();
      unsubscribe();
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
      window.removeEventListener("storage", read);
      window.removeEventListener(LOCAL_ROWS_ADDED_EVENT, read);
      window.removeEventListener(SAVES_IN_FLIGHT_EVENT, onSaves);
      document.removeEventListener("visibilitychange", readIfVisible);
    };
  }, [walkthroughId, enabled]);

  const retry = () => {
    // Back to "Saving…" while the outboxes try again.
    waitingSinceRef.current = null;
    setStalled(false);
    retryWaitingChanges();
  };

  return { status: syncStatusView({ online, waiting, sending, stalled, signedOut }), retry };
}
