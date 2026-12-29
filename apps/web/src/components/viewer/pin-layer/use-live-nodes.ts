"use client";

import { useEffect, useRef, type Dispatch } from "react";
import { followWalkRows, liveClientOrNull } from "@/lib/live-rows";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { NodeRecord } from "@/lib/walkthroughs";
import { LIVE_NODE_COLUMNS, liveNodeFromRow, type LiveNodeRow } from "./live-nodes";
import { nodeChangeInOtherTab } from "./node-change-outbox";
import { onNodeChangeRefused, onNodeChangeSaved } from "./node-change-refusals";
import { clientIdsNotSettled } from "./node-outbox";
import type { PinLayerAction } from "./pin-state";
import { showWaitingChange } from "./show-waiting-change";
import { isUnsavedNodeId } from "./smart-delete-behavior";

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

  // The tabs of this browser share one waiting change per Node, and any of
  // them may add to it or send it. Each shows it as it stands, and reads the
  // Node again once it is gone (KAL-1048).
  const maybeBackRef = useRef(new Set<string>());
  useEffect(() => {
    if (!enabled) return;
    const onOtherTab = (event: StorageEvent) => {
      const other = nodeChangeInOtherTab(walkthroughId, event);
      if (!other || isUnsavedNodeId(other.id)) return;
      const { id: nodeId, before, now } = other;
      if (now) {
        if (now.restore || (before?.deleted && !now.deleted)) dispatch({ type: "NODE_RESTORED", nodeId });
        showWaitingChange(dispatch, now);
        return;
      }
      if (before?.deleted) maybeBackRef.current.add(nodeId);
      else if (before) dispatch({ type: "NODE_CHANGE_SETTLED", nodeId, fields: before.fields, updatedAt: null });
      readAgainRef.current?.([nodeId]);
    };
    window.addEventListener("storage", onOtherTab);
    return () => window.removeEventListener("storage", onOtherTab);
  }, [dispatch, enabled, walkthroughId]);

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
        // A delete that waited in another tab and was refused.
        for (const { node, deleted } of live) {
          if (maybeBackRef.current.delete(node.id) && !deleted) dispatch({ type: "NODE_RESTORED", nodeId: node.id });
        }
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
