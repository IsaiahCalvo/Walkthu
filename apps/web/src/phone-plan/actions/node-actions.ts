// The phone plan page's stand-in for @/app/actions/node-actions (KAL-953
// step 2, aliased in vite.phone-plan.config.ts): Nodes are placed, moved,
// erased and brought back by native's offline store over the bridge.
import type * as Server from "@/app/actions/node-actions";
import { NODE_DELETE_TIMEOUT_MS, type BridgeNode } from "@walkthrough/shared";
import { phonePlanBridge } from "../bridge";
import { failed, NODE_KEPT, notOnPhonePlan } from "./shim-result";

export type * from "@/app/actions/node-actions";

export const createNodeAction: typeof Server.createNodeAction = async (input) => {
  const reply = await phonePlanBridge().request("node.place", {
    floorId: input.floorId,
    pageIndex: input.pageIndex,
    xPct: input.xPct,
    yPct: input.yPct,
    nodeTypeId: input.nodeTypeId ?? null,
    clientId: input.clientId ?? "",
  });
  if (!reply.ok) return failed(reply);
  const node = reply.value as BridgeNode;
  return {
    ok: true,
    node: {
      id: node.id,
      title: node.title,
      pageIndex: node.pageIndex,
      xPct: node.xPct,
      yPct: node.yPct,
      floorId: node.floorId,
      walkthroughId: input.walkthroughId,
      nodeTypeId: node.nodeTypeId,
      updatedAt: node.updatedAt,
      createdDuringRecordingId: null,
    },
  };
};

export const updateNodeAction: typeof Server.updateNodeAction = async (input) => {
  // On the phone plan a Node only moves; its name, Category and place are
  // edited in native's Node sheet.
  if (typeof input.xPct !== "number" || typeof input.yPct !== "number") {
    return notOnPhonePlan();
  }
  const reply = await phonePlanBridge().request("node.move", {
    nodeId: input.nodeId,
    floorId: input.floorId,
    pageIndex: input.pageIndex,
    xPct: input.xPct,
    yPct: input.yPct,
  });
  if (!reply.ok) return failed(reply);
  const node = reply.value as Partial<BridgeNode> | null;
  return { ok: true, updatedAt: node?.updatedAt ?? new Date().toISOString() };
};

export const deleteNodeAction: typeof Server.deleteNodeAction = async (input) => {
  // Native may ask the person first; their answer isn't held to a save's time.
  const reply = await phonePlanBridge().request("node.delete", { nodeId: input.nodeId }, NODE_DELETE_TIMEOUT_MS);
  if (!reply.ok) return failed(reply);
  // They kept it: not an error, the Node just stays.
  if ((reply.value as { deleted?: boolean } | null)?.deleted === false) return { ok: false, reason: NODE_KEPT };
  return { ok: true };
};

export const restoreNodeAction: typeof Server.restoreNodeAction = async (input) => {
  const reply = await phonePlanBridge().request("node.restore", { nodeId: input.nodeId });
  if (!reply.ok) return failed(reply);
  const node = reply.value as Partial<BridgeNode> | null;
  return { ok: true, updatedAt: node?.updatedAt ?? new Date().toISOString() };
};

// Notes are typed in native's Node sheet and Audio screen, never on this page.
export const upsertNodeNotesAction: typeof Server.upsertNodeNotesAction = async () => notOnPhonePlan();
export const upsertWalkthroughNotesAction: typeof Server.upsertWalkthroughNotesAction = async () => notOnPhonePlan();
