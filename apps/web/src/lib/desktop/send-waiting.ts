import { createNodeAction } from "@/app/actions/node-actions";
import { sendWaitingBookmarks } from "@/components/viewer/bookmarks/bookmarks-store";
import { sendFormValues } from "@/components/viewer/form-fields/form-values-store";
import { getLayersSnapshot, layersWaiting, startLayers } from "@/components/viewer/layers/layers-store";
import { getCommentsSnapshot, keepComments, startComments, stopComments } from "@/components/viewer/comments/comments-store";
import { confirmPlacedNode } from "@/components/viewer/pin-layer/confirm-placed-node";
import { resendDrafts } from "@/components/viewer/pin-layer/draft-resend";
import { flushPendingGlobalMedia } from "@/components/viewer/pin-layer/global-media-outbox";
import { flushPendingMedia } from "@/components/viewer/pin-layer/media-upload-or-keep";
import { flushPendingNodeChanges } from "@/components/viewer/pin-layer/node-change-outbox";
import { onNodeChangeRefused } from "@/components/viewer/pin-layer/node-change-refusals";
import { flushPendingNodes } from "@/components/viewer/pin-layer/node-outbox";
import {
  flushPendingMarkChanges,
  flushPendingMarks,
  keepPendingMark,
  keepPendingMarkChange,
  countMarksToSend,
} from "@/components/viewer/stroke-layer/stroke-outbox";
import { countWaitingChanges } from "@/components/viewer/use-sync-status";
import {
  createAnnotationAction,
  mutateSavedAnnotationsAction,
  throwIfNoAnswer,
} from "@/lib/device-walkthrough/annotation-saves";
import { flushPendingRecordings } from "@/lib/pending-recordings";
import { tellWorkRefused } from "@/lib/refused-work";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { areMarksShown, isViewerOpen } from "./marks-shown";

// Sends what was made offline in a walk that isn't open. An open walk sends
// its own (use-pending-nodes.ts, use-stroke-annotation-actions.ts); this runs
// the same outboxes in the same order for the others, so the work goes up
// after the app was closed offline, without opening each walk
// (desktop-offline.ts for kept walks, send-from-home.ts for the rest).

const nothing = () => {};
const COMMENTS_MS = 15_000;

function commentsWait(walkthroughId: string): boolean {
  try {
    return window.localStorage.getItem(`walkthru:comment-outbox:${walkthroughId}`) !== null;
  } catch {
    return false;
  }
}

/** How much of a walk the server doesn't have yet, also of one that isn't open. */
export async function countUnsent(walkthroughId: string): Promise<number> {
  getLayersSnapshot(walkthroughId);
  return (await countWaitingChanges(walkthroughId)) + (commentsWait(walkthroughId) ? 1 : 0);
}

async function sendNodes(walkthroughId: string) {
  await flushPendingNodes(walkthroughId, {
    create: createNodeAction,
    onConfirmed: (pending, node) => {
      confirmPlacedNode({ dispatch: nothing, walkthroughId, tempId: pending.tempId, node });
      // The walk may have been opened meanwhile, showing the stand-in: it goes
      // as it does when another tab sent it (pendingNodeGoneInOtherTab).
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: `walkthru:pending-nodes:${walkthroughId}#${pending.tempId}`,
          newValue: null,
        }),
      );
    },
    onRefused: (pending, reason) => {
      console.warn("[desktop] a waiting node was refused", pending.tempId, reason);
      tellWorkRefused(reason);
    },
  });
  await resendDrafts(walkthroughId);
  // The walk's own notice isn't on screen to say it.
  const stop = onNodeChangeRefused((event) => {
    if (event.walkthroughId === walkthroughId && !isViewerOpen(walkthroughId)) tellWorkRefused(event.reason);
  });
  await flushPendingNodeChanges(walkthroughId).finally(stop);
}

async function sendMarks(walkthroughId: string) {
  await flushPendingMarks(walkthroughId, {
    create: (input) => {
      if (areMarksShown(walkthroughId)) throw new TypeError("The viewer sends these now.");
      return throwIfNoAnswer(createAnnotationAction(input));
    },
    onSaved: (mark, saved) => {
      if (areMarksShown(walkthroughId)) {
        // Opened while it was on its way: the viewer sends it once more, which
        // the server takes as the same mark, and swaps its stand-in.
        keepPendingMark(walkthroughId, mark);
        return;
      }
      if (!mark.editedStroke) return;
      keepPendingMarkChange(walkthroughId, {
        mutationId: crypto.randomUUID(),
        operations: [
          { type: "update", annotationId: saved.id, expectedRevision: saved.revision, stroke: mark.editedStroke },
        ],
        patches: [{ annotationId: saved.id, stroke: mark.editedStroke, revision: saved.revision + 1 }],
      });
    },
    onRefused: (mark, reason) => {
      console.warn("[desktop] a waiting mark was refused", mark.tempId, reason);
      tellWorkRefused(reason);
    },
  });
  if (countMarksToSend(walkthroughId) > 0 || areMarksShown(walkthroughId)) return;
  await flushPendingMarkChanges(walkthroughId, {
    mutate: (input) => throwIfNoAnswer(mutateSavedAnnotationsAction(input as Parameters<typeof mutateSavedAnnotationsAction>[0])),
    onSaved: nothing,
    onRefused: (change, reason) => {
      console.warn("[desktop] a waiting mark edit was refused", change.mutationId, reason);
      // The viewer's words; this walk isn't open to say it itself.
      if (/unavailable|locked/i.test(reason)) tellWorkRefused(reason);
      else showToast("A change made with no connection wasn’t saved, because someone else changed that annotation first.", "warn");
    },
  });
}

/** Comments are sent by loading them, as opening the walk does. */
async function sendComments(walkthroughId: string) {
  startComments(walkthroughId);
  for (let waited = 0; waited < COMMENTS_MS && commentsWait(walkthroughId); waited += 500) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await keepComments(walkthroughId);
  if (!isViewerOpen(walkthroughId)) stopComments(walkthroughId);
}

/** Reads a walk's comments from the server, which keeps them here. */
export async function readComments(walkthroughId: string) {
  const isOpen = isViewerOpen(walkthroughId);
  startComments(walkthroughId);
  for (let waited = 0; waited < COMMENTS_MS && getCommentsSnapshot(walkthroughId).status === "loading"; waited += 250) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await keepComments(walkthroughId);
  if (!isOpen && !isViewerOpen(walkthroughId)) stopComments(walkthroughId);
}

/** Sends one walk's waiting work. Resolves with how much still waits. */
export async function sendWaiting(walkthroughId: string): Promise<number> {
  const before = await countUnsent(walkthroughId);
  if (before === 0) return 0;
  if (!areMarksShown(walkthroughId)) await sendMarks(walkthroughId);
  if (!isViewerOpen(walkthroughId)) {
    await sendNodes(walkthroughId);
    await flushPendingMedia(walkthroughId, nothing);
    await flushPendingGlobalMedia(walkthroughId);
    await flushPendingRecordings(walkthroughId);
    if (layersWaiting(walkthroughId)) startLayers(walkthroughId);
    await sendFormValues(walkthroughId);
    await sendWaitingBookmarks(walkthroughId);
    if (commentsWait(walkthroughId)) await sendComments(walkthroughId);
  }
  const left = await countUnsent(walkthroughId);
  // Opened while this ran: it shows what it loaded before the work landed.
  if (left < before && isViewerOpen(walkthroughId)) {
    dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId });
  }
  return left;
}
