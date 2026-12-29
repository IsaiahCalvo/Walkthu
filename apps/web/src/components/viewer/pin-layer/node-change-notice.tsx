"use client";

import { useEffect, useRef, useState, type Dispatch } from "react";
import { restoreNodeAction } from "@/app/actions/node-actions";
import { TOAST, TOAST_ACTION, TOAST_ERROR } from "@/components/toast-look";
import { StackedToast } from "@/components/toast-stack";
import { CloseIcon } from "@/components/ui/action-icons";
import { NODE_NOT_FOUND_REASON } from "@/lib/node-change-conflict";
import { orUnreachable } from "@/lib/server-reach";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { resendDrafts } from "./draft-resend";
import { deleteNodeKeepingOffline, saveNodeChange } from "./node-change-outbox";
import { announceNodeChangeRefused, onNodeChangeRefused, type NodeChangeRefused } from "./node-change-refusals";
import type { PinLayerAction } from "./pin-state";

type Notice = {
  text: string;
  trouble: boolean;
  action?: { label: string; run: () => void };
};

/**
 * Says so when a Node change was refused, whether it was made offline (#610)
 * or while someone else worked on the same Node (#1026), and puts the Node
 * back the way the server has it. A move, Tag or delete that lost to newer
 * work from another device offers to apply this one anyway.
 */
export function NodeChangeNotice({
  walkthroughId,
  dispatch,
  isShown,
}: {
  walkthroughId: string;
  dispatch: Dispatch<PinLayerAction>;
  /** Whether a Node is on this screen, so an old note of one long gone stays quiet. */
  isShown?: (nodeId: string) => boolean;
}) {
  const isShownRef = useRef(isShown);
  useEffect(() => {
    isShownRef.current = isShown;
  }, [isShown]);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The last notice shown, so its words stay while it fades out.
  const [held, setHeld] = useState<Notice | null>(null);
  if (notice && notice !== held) setHeld(notice);

  useEffect(
    () =>
      onNodeChangeRefused((event) => {
        if (event.walkthroughId !== walkthroughId) return;
        if (event.refusal?.note && isShownRef.current?.(event.change.nodeId) === false) return;
        const next = noticeFor(event, walkthroughId, dispatch, () => setNotice(null));
        if (next) setNotice(next);
      }),
    [dispatch, walkthroughId],
  );

  // A row of the one toast stack (toast-stack.tsx), never a spot of its
  // own that could cover another toast; on the shared clock (9s for trouble
  // or a choice to make, 3s for news) and paused under the mouse.
  const shown = notice ?? held;
  return (
    <StackedToast
      show={Boolean(notice)}
      kind={notice?.trouble ? "error" : notice?.action ? "warning" : "info"}
      clockKey={notice}
      onDone={() => setNotice(null)}
    >
      <div role="status" data-testid="node-change-notice" className={shown?.trouble ? TOAST_ERROR : TOAST}>
        <span>{shown?.text}</span>
        {shown?.action ? (
          <button type="button" className={TOAST_ACTION} onClick={shown.action.run}>
            {shown.action.label}
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Dismiss"
          className="grid h-5 w-5 shrink-0 cursor-pointer place-items-center text-[var(--ink-soft)] hover:text-[var(--ink)]"
          onClick={() => setNotice(null)}
        >
          <CloseIcon />
        </button>
      </div>
    </StackedToast>
  );
}
/** Puts the Node right on screen and words the notice; null to stay quiet. */
export function noticeFor(
  { change, reason, refusal }: NodeChangeRefused,
  walkthroughId: string,
  dispatch: Dispatch<PinLayerAction>,
  close: () => void,
): Notice | null {
  const nodeId = change.nodeId;
  if (refusal?.restore) {
    dispatch({ type: "NODE_DELETED", nodeId });
    return { text: `Undo couldn't bring the Node back. ${reason}`, trouble: true };
  }
  if (refusal?.movedTo) {
    const theirs = refusal.movedTo;
    dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId: nodeId, xPct: theirs.xPct, yPct: theirs.yPct });
    dispatch({ type: "NODE_CHANGE_SETTLED", nodeId, fields: theirs, updatedAt: null });
    const { pageIndex, xPct, yPct, floorId } = change.fields;
    if (typeof xPct !== "number" || typeof yPct !== "number") return { text: reason, trouble: false };
    return {
      text: reason,
      trouble: false,
      action: {
        label: "Use my move",
        run: () => {
          close();
          dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId: nodeId, xPct, yPct });
          void saveNodeChange(walkthroughId, nodeId, {
            xPct,
            yPct,
            ...(pageIndex !== undefined ? { pageIndex } : {}),
            ...(floorId ? { floorId } : {}),
          });
        },
      },
    };
  }
  if (refusal?.renamedTo !== undefined) {
    dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: refusal.renamedTo });
    dispatch({ type: "NODE_CHANGE_SETTLED", nodeId, fields: { title: refusal.renamedTo }, updatedAt: null });
    const mine = change.fields.title;
    if (mine === undefined) return { text: reason, trouble: false };
    return {
      text: reason,
      trouble: false,
      action: {
        label: "Use my Tag",
        run: () => {
          close();
          dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: mine });
          void saveNodeChange(walkthroughId, nodeId, { title: mine });
        },
      },
    };
  }
  if (change.deleted) {
    // Already gone on the server: what the delete wanted.
    if (reason === NODE_NOT_FOUND_REASON) return null;
    dispatch({ type: "NODE_RESTORED", nodeId });
    dispatchWalkthroughEvent("walkthrough.node.placed", { walkthroughId, nodeId });
    return {
      text: refusal?.changedSince ? reason : `The Node couldn't be deleted. ${reason}`,
      trouble: !refusal?.changedSince,
      action: {
        label: "Delete anyway",
        run: () => {
          close();
          dispatch({ type: "NODE_DELETED", nodeId });
          void deleteNodeKeepingOffline(walkthroughId, nodeId).then((result) => {
            if (result.ok) dispatchWalkthroughEvent("walkthrough.node.deleted", { walkthroughId, nodeId });
          });
        },
      },
    };
  }
  if (refusal?.note) {
    dispatch({ type: "NODE_DELETED", nodeId });
    return {
      text: "This Node was deleted on another device, so your note wasn't saved.",
      trouble: false,
      action: {
        label: "Bring it back",
        run: () => {
          close();
          void orUnreachable(restoreNodeAction({ nodeId })).then((result) => {
            if (!result.ok) {
              announceNodeChangeRefused({ walkthroughId, change: { nodeId, fields: {} }, reason: result.reason, refusal: { restore: true } });
              return;
            }
            dispatch({ type: "NODE_RESTORED", nodeId });
            dispatchWalkthroughEvent("walkthrough.node.placed", { walkthroughId, nodeId });
            // The note is still on this device: it goes up now.
            void resendDrafts(walkthroughId);
          });
        },
      },
    };
  }
  if (reason === NODE_NOT_FOUND_REASON) {
    dispatch({ type: "NODE_DELETED", nodeId });
    return { text: "This Node was deleted on another device, so your change wasn't saved.", trouble: false };
  }
  return { text: `A Node change wasn't saved. ${reason}`, trouble: true };
}
