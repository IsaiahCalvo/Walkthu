"use client";

import { useEffect, useRef } from "react";
import { followWalkRows, liveClientOrNull } from "@/lib/live-rows";
import { mapAnnotationsByPage, type RawAnnotation } from "@/lib/walkthrough-read-model/details-mappers";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { hasPendingMarkChangeFor, isPendingMarkId } from "./stroke-outbox";
import type { AnnotationMutationGate } from "./use-annotation-mutation-gate";

const LIVE_MARK_COLUMNS =
  "id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at, created_at, owner_id, deleted_at";
// The first look back starts a little before the walk was opened: this
// computer's clock and the database's differ.
const CLOCK_SLACK_MS = 5 * 60_000;

type LiveMarkRow = RawAnnotation & { deleted_at: string | null };
/** A mark as the database has it now; `record` is null once it is deleted. */
export type LiveMark = { id: string; record: AnnotationRecord | null };

const liveMark = (row: LiveMarkRow): LiveMark => ({
  id: row.id,
  record: row.deleted_at ? null : Object.values(mapAnnotationsByPage([row]))[0]?.[0] ?? null,
});

/**
 * Shows the marks other people draw, change or delete on an open walk
 * (KAL-1017), as Nodes and comments already do.
 *
 * This person's own saves come first: while one is on its way or in line, what
 * was read waits and is read again after it, so an older answer never lands on
 * top of a newer edit.
 */
export function useLiveMarks({
  walkthroughId,
  gate,
  isShown,
  onRead,
  enabled,
}: {
  walkthroughId: string;
  gate: AnnotationMutationGate;
  /** True when this screen already has that revision of a mark, or made it. */
  isShown: (id: string, revision: number) => boolean;
  onRead: (marks: LiveMark[]) => void;
  enabled: boolean;
}) {
  const latest = useRef({ isShown, onRead });
  useEffect(() => {
    latest.current = { isShown, onRead };
  }, [isShown, onRead]);

  useEffect(() => {
    if (!enabled) return;
    const client = liveClientOrNull();
    if (!client) return;
    const lookBackFrom = new Date(Date.now() - CLOCK_SLACK_MS).toISOString();
    let saves = 0;
    const stopCounting = gate.onRelease?.(() => { saves += 1; });
    const stopFollowing = followWalkRows<LiveMarkRow>({
      client,
      walkthroughId,
      table: "annotations",
      columns: LIVE_MARK_COLUMNS,
      since: () => lookBackFrom,
      quietSince: () => (gate.isBusy() || gate.hasWaiting() ? null : saves),
      alreadyHere: ({ id, version }) =>
        Boolean(id && version !== undefined && latest.current.isShown(id, version)),
      take: (rows) => {
        // What this person did with no connection, or what a slow save left on
        // this device, is still to be sent: that one shows.
        latest.current.onRead(rows
          .filter(({ id }) =>
            !hasPendingMarkChangeFor(walkthroughId, id) && !isPendingMarkId(walkthroughId, `optimistic-${id}`))
          .map(liveMark));
      },
    });
    return () => {
      stopCounting?.();
      stopFollowing();
    };
  }, [enabled, gate, walkthroughId]);
}
