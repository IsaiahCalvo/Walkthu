"use client";

import { useCallback, useEffect, type Dispatch } from "react";
import {
  deleteMediaAction,
  restoreMediaAction,
} from "@/app/actions/media-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { MediaRecord } from "@/lib/walkthroughs";
import type { AnnotationHistoryCommand } from "../stroke-layer/annotation-history";
import { useIsReadonly } from "../viewer-mode";
import { useViewerActiveState } from "../viewer-active-state";
import { useViewerHistory } from "../viewer-history";
import type { PinLayerAction } from "./pin-state";

/** Undo/redo steps for deleting a photo, video or audio clip. */
export type MediaHistoryOp = {
  type: "delete" | "restore";
  record: MediaRecord;
};
export type MediaHistoryPayload = { ops: MediaHistoryOp[] };
export type MediaHistoryCommand = AnnotationHistoryCommand<MediaHistoryPayload>;

export function mediaDeleteCommand(
  walkthroughId: string,
  record: MediaRecord,
): MediaHistoryCommand {
  return {
    walkthroughId,
    undo: { ops: [{ type: "restore", record }] },
    redo: { ops: [{ type: "delete", record }] },
  };
}

function isMediaHistoryCommand(
  command: AnnotationHistoryCommand<unknown>,
): command is MediaHistoryCommand {
  const ok = (value: unknown) =>
    !!value &&
    typeof value === "object" &&
    Array.isArray((value as { ops?: unknown }).ops);
  return ok(command.undo) && ok(command.redo);
}

export function applyMediaHistoryOpLocally(
  op: MediaHistoryOp,
  dispatch: Dispatch<PinLayerAction>,
  walkthroughId: string,
): void {
  const pinId = op.record.node_id;
  if (!pinId) {
    dispatchWalkthroughEvent("walkthrough.globalMedia.visibility", {
      walkthroughId,
      mediaId: op.record.id,
      deleted: op.type === "delete",
    });
    return;
  }
  if (op.type === "delete") {
    dispatch({ type: "MEDIA_DELETED", pinId, mediaId: op.record.id });
  } else {
    dispatch({ type: "MEDIA_RESTORED", pinId, record: op.record });
  }
}

async function saveMediaHistoryOp(op: MediaHistoryOp): Promise<boolean> {
  try {
    const result =
      op.type === "delete"
        ? await deleteMediaAction({ mediaAssetId: op.record.id })
        : await restoreMediaAction({ mediaAssetId: op.record.id });
    return result.ok;
  } catch {
    return false;
  }
}

export async function replayMediaHistoryCommand(
  direction: "undo" | "redo",
  command: MediaHistoryCommand,
  dispatch: Dispatch<PinLayerAction>,
  save: (op: MediaHistoryOp) => Promise<boolean> = saveMediaHistoryOp,
): Promise<boolean> {
  const ops = command[direction].ops;
  const inverse = command[direction === "undo" ? "redo" : "undo"].ops;
  for (const op of ops)
    applyMediaHistoryOpLocally(op, dispatch, command.walkthroughId);
  for (let index = 0; index < ops.length; index += 1) {
    if (await save(ops[index]!)) continue;
    for (let done = index - 1; done >= 0; done -= 1) {
      const back = inverse[done];
      if (back) await save(back);
    }
    for (const back of inverse) {
      applyMediaHistoryOpLocally(back, dispatch, command.walkthroughId);
    }
    console.warn("[media-history] replay failed", { direction });
    return false;
  }
  return true;
}

export function useMediaHistoryHandler({
  walkthroughId,
  dispatch,
}: {
  walkthroughId: string;
  dispatch: Dispatch<PinLayerAction>;
}) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const { register } = useViewerHistory();
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return register("media", async (direction, command) => {
      if (
        !isMediaHistoryCommand(command) ||
        command.walkthroughId !== walkthroughId
      ) {
        return { ok: false };
      }
      const ok = await replayMediaHistoryCommand(direction, command, dispatch);
      return ok ? { ok: true, command } : { ok: false };
    });
  }, [dispatch, ownsActiveViewer, register, walkthroughId]);
}

/** Call after the server confirms a media delete. */
export function useRecordMediaDelete() {
  const { commit } = useViewerHistory();
  const walkthroughId = useViewerActiveState().walkthroughId;
  return useCallback(
    (record: MediaRecord) => {
      if (walkthroughId) {
        commit("media", mediaDeleteCommand(walkthroughId, record));
      }
    },
    [commit, walkthroughId],
  );
}
