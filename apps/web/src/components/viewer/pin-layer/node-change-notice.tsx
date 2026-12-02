"use client";

import { useEffect, useState, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { TOAST, TOAST_ACTION, TOAST_ERROR, TOAST_SPOT } from "@/components/toast-look";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { deleteNodeKeepingOffline, saveNodeChange } from "./node-change-outbox";
import { onNodeChangeRefused, type NodeChangeRefused } from "./node-change-refusals";
import type { PinLayerAction } from "./pin-state";

type Notice = {
  text: string;
  trouble: boolean;
  action?: { label: string; run: () => void };
};

const NODE_GONE = "Node not found.";

/**
 * Says so when a Node change made offline was refused as it went up, and
 * puts the Node back the way the server has it (#610). A move or delete that
 * lost to newer work from another device offers to apply this one anyway.
 */
export function NodeChangeNotice({
  walkthroughId,
  dispatch,
}: {
  walkthroughId: string;
  dispatch: Dispatch<PinLayerAction>;
}) {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(
    () =>
      onNodeChangeRefused((event) => {
        if (event.walkthroughId !== walkthroughId) return;
        const next = noticeFor(event, walkthroughId, dispatch, () => setNotice(null));
        if (next) setNotice(next);
      }),
    [dispatch, walkthroughId],
  );

  if (!notice || typeof document === "undefined") return null;
  // On the body, as Walkthru's other toasts: the pin layer sits inside the
  // zoomed page, whose transform made "fixed" follow the page, so the notice
  // landed below the visible plan where no pointer could reach it.
  return createPortal(
    <div className={TOAST_SPOT}>
      <div role="status" data-testid="node-change-notice" className={notice.trouble ? TOAST_ERROR : TOAST}>
        <span>{notice.text}</span>
        {notice.action ? (
          <button type="button" className={TOAST_ACTION} onClick={notice.action.run}>
            {notice.action.label}
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Dismiss"
          className="shrink-0 cursor-pointer text-[var(--ink-soft)] hover:text-[var(--ink)]"
          onClick={() => setNotice(null)}
        >
          ×
        </button>
      </div>
    </div>,
    document.body,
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
  if (change.deleted) {
    // Already gone on the server: what the delete wanted.
    if (reason === NODE_GONE) return null;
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
  if (reason === NODE_GONE) {
    dispatch({ type: "NODE_DELETED", nodeId });
    return { text: "This Node was deleted on another device, so your change wasn't saved.", trouble: false };
  }
  return { text: `A Node change wasn't saved. ${reason}`, trouble: true };
}
