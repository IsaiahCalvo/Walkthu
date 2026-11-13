"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deleteAudioRangeAction,
  restoreAudioRangeAction,
} from "@/app/actions/audio-actions";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AudioRangeRecord } from "@/lib/walkthroughs";
import type { AnnotationHistoryCommand } from "../stroke-layer/annotation-history";
import { useIsReadonly } from "../viewer-mode";
import { useViewerActiveState } from "../viewer-active-state";
import { useViewerHistory } from "../viewer-history";

/**
 * Undo/redo steps for audio range marks. Ranges are soft-deleted, so both
 * marking and deleting undo by flipping the same row's tombstone.
 */
export type AudioRangeHistoryOp = {
  type: "delete" | "restore";
  range: AudioRangeRecord;
};
export type AudioRangeHistoryPayload = { rangeOps: AudioRangeHistoryOp[] };
export type AudioRangeHistoryCommand =
  AnnotationHistoryCommand<AudioRangeHistoryPayload>;

export function audioRangeCreateCommand(
  walkthroughId: string,
  range: AudioRangeRecord,
): AudioRangeHistoryCommand {
  return {
    walkthroughId,
    undo: { rangeOps: [{ type: "delete", range }] },
    redo: { rangeOps: [{ type: "restore", range }] },
  };
}

export function audioRangeDeleteCommand(
  walkthroughId: string,
  range: AudioRangeRecord,
): AudioRangeHistoryCommand {
  return {
    walkthroughId,
    undo: { rangeOps: [{ type: "restore", range }] },
    redo: { rangeOps: [{ type: "delete", range }] },
  };
}

function isAudioRangeHistoryCommand(
  command: AnnotationHistoryCommand<unknown>,
): command is AudioRangeHistoryCommand {
  const ok = (value: unknown) =>
    !!value &&
    typeof value === "object" &&
    Array.isArray((value as { rangeOps?: unknown }).rangeOps);
  return ok(command.undo) && ok(command.redo);
}

/** Shows or hides a range in every open range list without a reload. */
export function showAudioRangeLocally(
  walkthroughId: string,
  range: AudioRangeRecord,
  deleted: boolean,
): void {
  dispatchWalkthroughEvent("walkthrough.audioRange.visibility", {
    walkthroughId,
    range,
    deleted,
  });
}

async function saveAudioRangeHistoryOp(
  op: AudioRangeHistoryOp,
): Promise<boolean> {
  try {
    const input = { rangeId: op.range.id };
    const result =
      op.type === "delete"
        ? await deleteAudioRangeAction(input)
        : await restoreAudioRangeAction(input);
    return result.ok;
  } catch {
    return false;
  }
}

export async function replayAudioRangeHistoryCommand(
  direction: "undo" | "redo",
  command: AudioRangeHistoryCommand,
  save: (op: AudioRangeHistoryOp) => Promise<boolean> = saveAudioRangeHistoryOp,
): Promise<boolean> {
  const ops = command[direction].rangeOps;
  const inverse = command[direction === "undo" ? "redo" : "undo"].rangeOps;
  const show = (op: AudioRangeHistoryOp) =>
    showAudioRangeLocally(command.walkthroughId, op.range, op.type === "delete");
  ops.forEach(show);
  for (let index = 0; index < ops.length; index += 1) {
    if (await save(ops[index]!)) continue;
    for (let done = index - 1; done >= 0; done -= 1) {
      const back = inverse[done];
      if (back) await save(back);
    }
    inverse.forEach(show);
    console.warn("[audio-range-history] replay failed", { direction });
    return false;
  }
  return true;
}

/**
 * The server list of ranges only changes on reload, so marks, deletes and
 * their undo steps are layered on top of it here.
 */
export function useLiveAudioRanges(
  walkthroughId: string,
  serverRanges: ReadonlyArray<AudioRangeRecord>,
): ReadonlyArray<AudioRangeRecord> {
  const [changes, setChanges] = useState<{
    shown: ReadonlyMap<string, AudioRangeRecord>;
    hidden: ReadonlySet<string>;
  }>(() => ({ shown: new Map(), hidden: new Set() }));

  useEffect(
    () =>
      addWalkthroughEventListener(
        "walkthrough.audioRange.visibility",
        (event) => {
          const { range, deleted } = event.detail;
          if (event.detail.walkthroughId !== walkthroughId) return;
          setChanges((current) => {
            const shown = new Map(current.shown);
            const hidden = new Set(current.hidden);
            if (deleted) {
              hidden.add(range.id);
            } else {
              hidden.delete(range.id);
              shown.set(range.id, range);
            }
            return { shown, hidden };
          });
        },
      ),
    [walkthroughId],
  );

  return useMemo(() => {
    const serverIds = new Set(serverRanges.map((range) => range.id));
    return [
      ...serverRanges,
      ...[...changes.shown.values()].filter((range) => !serverIds.has(range.id)),
    ].filter((range) => !changes.hidden.has(range.id));
  }, [changes, serverRanges]);
}

export function useAudioRangeHistoryHandler(walkthroughId: string) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const { register } = useViewerHistory();
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return register("audioRange", async (direction, command) => {
      if (
        !isAudioRangeHistoryCommand(command) ||
        command.walkthroughId !== walkthroughId
      ) {
        return { ok: false };
      }
      const ok = await replayAudioRangeHistoryCommand(direction, command);
      return ok ? { ok: true, command } : { ok: false };
    });
  }, [ownsActiveViewer, register, walkthroughId]);
}

/** Call after the server confirms a range was marked or deleted. */
export function useRecordAudioRangeHistory() {
  const { commit } = useViewerHistory();
  const walkthroughId = useViewerActiveState().walkthroughId;
  return useCallback(
    (kind: "create" | "delete", range: AudioRangeRecord) => {
      if (!walkthroughId) return;
      commit(
        "audioRange",
        kind === "create"
          ? audioRangeCreateCommand(walkthroughId, range)
          : audioRangeDeleteCommand(walkthroughId, range),
      );
    },
    [commit, walkthroughId],
  );
}
