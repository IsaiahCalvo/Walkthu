"use client";

import { useEffect, useRef, type Dispatch } from "react";
import { listenToRowNotes } from "@/lib/row-notes";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { NodeRecord } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/client";
import { LIVE_NODE_COLUMNS, liveNodeFromRow, type LiveNodeRow } from "./live-nodes";
import { listPendingNodes } from "./node-outbox";
import type { PinLayerAction } from "./pin-state";

const GATHER_MS = 80;
const RETRY_MS = 1_500;
const RETRIES = 3;
const READ_CHUNK = 100;
const HIDDEN_PAUSE_MS = 15_000;

// A build with no database set still opens a walk; it only isn't live.
function clientOrNull() {
  try {
    return createClient();
  } catch {
    return null;
  }
}

/**
 * Hears which Nodes of an open walk changed and reads only those rows (#827).
 * Whatever changed before it could hear (the walk came from this device's
 * copy, the connection dropped, the tab was hidden) is read once it can.
 */
export function useLiveNodes({
  walkthroughId,
  nodes,
  dispatch,
  enabled,
}: {
  walkthroughId: string;
  nodes: readonly NodeRecord[];
  dispatch: Dispatch<PinLayerAction>;
  enabled: boolean;
}) {
  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(
    () =>
      addWalkthroughEventListener("walkthrough.node.restored", ({ detail }) => {
        if (detail.walkthroughId === walkthroughId) dispatch({ type: "NODE_RESTORED", nodeId: detail.nodeId });
      }),
    [dispatch, walkthroughId],
  );

  useEffect(() => {
    if (!enabled) return;
    const supabase = clientOrNull();
    if (typeof supabase?.channel !== "function") return;
    let stopped = false;
    let stopNotes: (() => void) | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    let readTimer: ReturnType<typeof setTimeout> | undefined;
    let newest: string | null = null;
    let catchUp = false;
    let failures = 0;
    let waits = 0;
    const changed = new Set<string>();

    const since = () => {
      let latest = newest;
      for (const node of nodesRef.current) {
        if (!latest || Date.parse(node.updated_at) > Date.parse(latest)) latest = node.updated_at;
      }
      return latest;
    };

    const take = (rows: LiveNodeRow[]) => {
      for (const row of rows) if (!newest || Date.parse(row.updated_at) > Date.parse(newest)) newest = row.updated_at;
      // One this page is still placing shows as its stand-in; the save's own
      // answer swaps it. Both at once would draw it twice.
      const placing = new Set(listPendingNodes(walkthroughId).map((node) => node.clientId));
      const waiting = rows.filter((row) => row.client_id && placing.has(row.client_id));
      const live = rows.filter((row) => !waiting.includes(row)).map(liveNodeFromRow);
      if (live.length) dispatch({ type: "NODES_READ_LIVE", nodes: live });
      // Another tab of this browser may be the one placing it: look again.
      waits = waiting.length ? waits + 1 : 0;
      if (waiting.length && waits <= RETRIES) {
        for (const { id } of waiting) changed.add(id);
        readSoon(RETRY_MS);
      }
    };

    const readSoon = (wait = GATHER_MS) => {
      readTimer ??= setTimeout(() => {
        readTimer = undefined;
        void read();
      }, wait);
    };

    const read = async () => {
      const ids = [...changed].slice(0, READ_CHUNK);
      const all = catchUp;
      if (stopped || (!all && ids.length === 0)) return;
      catchUp = false;
      for (const id of ids) changed.delete(id);
      try {
        const from = since();
        const rowsOfWalk = () => supabase.from("nodes").select(LIVE_NODE_COLUMNS).eq("walkthrough_id", walkthroughId);
        const missed = () => (from ? rowsOfWalk().gt("updated_at", from) : rowsOfWalk().is("deleted_at", null));
        const answers = await Promise.all([
          ...(ids.length ? [rowsOfWalk().in("id", ids)] : []),
          ...(all ? [readCuePages((start, end) => missed().order("updated_at").order("id").range(start, end))] : []),
        ]);
        if (stopped) return;
        for (const { data, error } of answers) {
          if (error) throw error;
          take((data ?? []) as unknown as LiveNodeRow[]);
        }
        failures = 0;
        if (changed.size && waits === 0) readSoon();
      } catch {
        if (stopped) return;
        // A lost connection reads everything it missed when it is back.
        for (const id of ids) changed.add(id);
        catchUp ||= all;
        failures += 1;
        if (failures <= RETRIES) readSoon(RETRY_MS * failures);
      }
    };

    const attach = () => {
      stopNotes ??= listenToRowNotes(supabase, {
        scope: "walkthrough",
        id: walkthroughId,
        table: "nodes",
        onNote: ({ op, rows }) => {
          // Nodes are marked deleted, never removed, so a DELETE is the walk going.
          if (op === "DELETE") return;
          for (const { id } of rows) if (id) changed.add(id);
          failures = 0;
          readSoon();
        },
        onJoined: () => {
          catchUp = true;
          failures = 0;
          readSoon();
        },
      });
    };
    const detach = () => {
      stopNotes?.();
      stopNotes = null;
    };
    const onVisibility = () => {
      clearTimeout(hideTimer);
      if (document.visibilityState === "hidden") hideTimer = setTimeout(detach, HIDDEN_PAUSE_MS);
      else attach();
    };

    if (document.visibilityState !== "hidden") attach();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      clearTimeout(hideTimer);
      clearTimeout(readTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      detach();
    };
  }, [dispatch, enabled, walkthroughId]);
}
