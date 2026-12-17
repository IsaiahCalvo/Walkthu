"use client";

import { useEffect, useState, type Dispatch } from "react";
import { TOAST, TOAST_ACTION, TOAST_ERROR } from "@/components/toast-look";
import { StackedToast } from "@/components/toast-stack";
import { CloseIcon } from "@/components/ui/action-icons";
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
  // The last notice shown, so its words stay while it fades out.
  const [held, setHeld] = useState<Notice | null>(null);
  if (notice && notice !== held) setHeld(notice);

  useEffect(
    () =>
      onNodeChangeRefused((event) => {
        if (event.walkthroughId !== walkthroughId) return;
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
