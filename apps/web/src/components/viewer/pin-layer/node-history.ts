import type { NodePlace } from "@/lib/node-change-conflict";
import type { AnnotationHistoryCommand } from "../stroke-layer/annotation-history";

/**
 * Undo/redo steps for nodes. Each side of a command lists the operations to
 * run; the two sides line up by index so a half-applied step can be put back.
 */
export type NodeHistoryFields = NodePlace & {
  title?: string;
  nodeTypeId?: string | null;
};

export type NodeHistoryOp =
  | { type: "delete"; nodeId: string }
  | { type: "restore"; nodeId: string }
  | { type: "update"; nodeId: string; fields: NodeHistoryFields };

export type NodeHistoryPayload = { ops: NodeHistoryOp[] };

export type NodeHistoryCommand = AnnotationHistoryCommand<NodeHistoryPayload>;

export function nodeCreateCommand(
  walkthroughId: string,
  nodeId: string,
): NodeHistoryCommand {
  return {
    walkthroughId,
    undo: { ops: [{ type: "delete", nodeId }] },
    redo: { ops: [{ type: "restore", nodeId }] },
  };
}

export function nodeDeleteCommand(
  walkthroughId: string,
  nodeIds: readonly string[],
): NodeHistoryCommand | null {
  if (nodeIds.length === 0) return null;
  return {
    walkthroughId,
    undo: { ops: nodeIds.map((nodeId) => ({ type: "restore", nodeId })) },
    redo: { ops: nodeIds.map((nodeId) => ({ type: "delete", nodeId })) },
  };
}

/** Returns null when nothing in `after` differs from `before`. */
export function nodeUpdateCommand(
  walkthroughId: string,
  nodeId: string,
  before: NodeHistoryFields,
  after: NodeHistoryFields,
): NodeHistoryCommand | null {
  const undoFields: NodeHistoryFields = {};
  const redoFields: NodeHistoryFields = {};
  let changed = false;
  for (const key of Object.keys(after) as Array<keyof NodeHistoryFields>) {
    if (after[key] === undefined) continue;
    const previous = before[key];
    if (previous === undefined) continue;
    const differs = previous !== after[key];
    if (!differs && !((after.floorId || after.pageIndex !== undefined) &&
      (key === "xPct" || key === "yPct" || key === "floorId" || key === "pageIndex"))) continue;
    changed ||= differs;
    (undoFields as Record<string, unknown>)[key] = previous;
    (redoFields as Record<string, unknown>)[key] = after[key];
  }
  if (!changed) return null;
  return {
    walkthroughId,
    undo: { ops: [{ type: "update", nodeId, fields: undoFields }] },
    redo: { ops: [{ type: "update", nodeId, fields: redoFields }] },
  };
}

export function isNodeHistoryCommand(
  command: AnnotationHistoryCommand<unknown>,
): command is NodeHistoryCommand {
  const isPayload = (value: unknown) =>
    !!value &&
    typeof value === "object" &&
    Array.isArray((value as { ops?: unknown }).ops);
  return isPayload(command.undo) && isPayload(command.redo);
}
