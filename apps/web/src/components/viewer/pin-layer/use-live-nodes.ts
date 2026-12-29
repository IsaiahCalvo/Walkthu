"use client";

import { useEffect, useRef, type Dispatch } from "react";
import { followWalkRows, liveClientOrNull } from "@/lib/live-rows";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { NodeRecord } from "@/lib/walkthroughs";
import { LIVE_NODE_COLUMNS, liveNodeFromRow, type LiveNodeRow } from "./live-nodes";
import { onNodeChangeRefused, onNodeChangeSaved } from "./node-change-refusals";
import { clientIdsNotSettled } from "./node-outbox";
import type { PinLayerAction } from "./pin-state";

/** Shows the Nodes other people place, move, rename or delete on an open walk (#827). */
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

  // This person's own changes cover a Node until the database has them. The
  // next person may move it before this screen has read that, so the save's
  // answer says from when on the row is right.
  const readAgainRef = useRef<((ids: readonly string[]) => void) | null>(null);
  useEffect(() => {
    const stopSaved = onNodeChangeSaved(({ walkthroughId: walk, nodeId, fields, updatedAt }) => {
      if (walk === walkthroughId) dispatch({ type: "NODE_CHANGE_SETTLED", nodeId, fields, updatedAt });
    });
    const stopRefused = onNodeChangeRefused(({ walkthroughId: walk, change }) => {
      if (walk === walkthroughId) readAgainRef.current?.([change.nodeId]);
    });
    return () => {
      stopSaved();
      stopRefused();
    };
  }, [dispatch, walkthroughId]);

  useEffect(() => {
    if (!enabled) return;
    const client = liveClientOrNull();
    if (!client) return;
    const stop = followWalkRows<LiveNodeRow>({
      client,
      walkthroughId,
      table: "nodes",
      columns: LIVE_NODE_COLUMNS,
      since: () => {
        let latest: string | null = null;
        for (const node of nodesRef.current) {
          if (!latest || Date.parse(node.updated_at) > Date.parse(latest)) latest = node.updated_at;
        }
        return latest;
      },
      take: (rows) => {
        // One this page is still placing shows as its stand-in; the save's own
        // answer swaps it. Both at once would draw it twice. Another tab of this
        // browser may be the one placing it, so it is looked at again.
        const placing = clientIdsNotSettled(walkthroughId);
        const waiting = rows.filter((row) => row.client_id && placing.has(row.client_id));
        const live = rows.filter((row) => !waiting.includes(row)).map(liveNodeFromRow);
        if (live.length) dispatch({ type: "NODES_READ_LIVE", nodes: live });
        return waiting.map(({ id }) => id);
      },
      again: (read) => {
        readAgainRef.current = read;
      },
    });
    return () => {
      stop();
      readAgainRef.current = null;
    };
  }, [dispatch, enabled, walkthroughId]);
}
