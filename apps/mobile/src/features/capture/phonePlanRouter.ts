// Native's side of the phone plan bridge (KAL-953 step 2): what each message
// from the page does, and the reply it gets. Pure of React Native, so it is
// tested on its own; EnginePlanView wires it to the WebView.
import {
  bridgePagePoint,
  bridgePageTap,
  bridgeReply,
  bridgeVersionSupported,
  parseWebToNative,
  type BridgeMark,
  type BridgeNode,
  type WebToNativePayloads,
} from "@walkthrough/shared";

export type PhonePlanHandlers = {
  ready: (payload: WebToNativePayloads["ready"], supported: boolean) => void;
  opened?: (payload: WebToNativePayloads["walk.opened"]) => void;
  firstPaint?: (payload: WebToNativePayloads["page.firstPaint"]) => void;
  view?: (payload: WebToNativePayloads["view.changed"]) => void;
  tapNode: (nodeId: string) => void;
  placeNode: (point: { floorId: string; pageIndex: number; xPct: number; yPct: number; nodeTypeId: string | null }) =>
    Promise<BridgeNode>;
  moveNode: (move: { nodeId: string; xPct: number; yPct: number; floorId?: string; pageIndex?: number }) => Promise<BridgeNode>;
  /** False when the person kept the Node at native's question (an answer, not an error). */
  deleteNode: (nodeId: string) => Promise<boolean>;
  restoreNode?: (nodeId: string) => Promise<BridgeNode>;
  mutateMarks: (mutation: WebToNativePayloads["marks.mutate"]) => Promise<{ mutationId: string; annotations: unknown[] }>;
  comment?: (target: { annotationId: string; floorId?: string; pageIndex?: number }) => void;
  /** The marks picked on the page. */
  marksSelected?: (annotationIds: string[]) => void;
  /** A tap on a page while native's Counter is the tool. */
  pageTap?: (tap: { floorId: string; pageIndex: number; xPct: number; yPct: number; widthPx: number; heightPx: number }) => void;
  history?: (state: WebToNativePayloads["history.state"]) => void;
  haptic?: (kind: WebToNativePayloads["haptic"]["kind"]) => void;
  error?: (payload: WebToNativePayloads["error"]) => void;
};

const fraction = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

function refusal(error: unknown) {
  return { ok: false as const, reason: error instanceof Error && error.message ? error.message : "The app could not save that." };
}

/**
 * Runs one message from the page. Returns the reply to send back (a request
 * gets one whatever happens), or null for a message that wants none.
 */
export async function routePhonePlanMessage(raw: unknown, on: PhonePlanHandlers): Promise<string | null> {
  const message = parseWebToNative(raw);
  if (!message) return null;
  const { id } = message;
  const answer = async (work: () => Promise<unknown>) => {
    if (!id) return null;
    try {
      return bridgeReply(id, { ok: true, value: (await work()) ?? null });
    } catch (error) {
      return bridgeReply(id, refusal(error));
    }
  };
  switch (message.type) {
    case "ready":
      on.ready(message.payload, bridgeVersionSupported(message.payload));
      return null;
    case "walk.opened":
      on.opened?.(message.payload);
      return null;
    case "page.firstPaint":
      on.firstPaint?.(message.payload);
      return null;
    case "view.changed":
      on.view?.(message.payload);
      return null;
    case "node.tap":
      if (typeof message.payload.nodeId === "string") on.tapNode(message.payload.nodeId);
      return null;
    case "node.place":
      return answer(async () => {
        const point = bridgePagePoint(message.payload);
        if (!point) throw new Error("Invalid place on the page.");
        const nodeTypeId = typeof message.payload.nodeTypeId === "string" ? message.payload.nodeTypeId : null;
        return on.placeNode({ ...point, nodeTypeId });
      });
    case "node.move":
      return answer(async () => {
        const { nodeId, xPct, yPct, floorId, pageIndex } = message.payload;
        if (typeof nodeId !== "string" || !fraction(xPct) || !fraction(yPct)) throw new Error("Invalid place on the page.");
        return on.moveNode({
          nodeId,
          xPct,
          yPct,
          ...(typeof floorId === "string" ? { floorId } : {}),
          ...(Number.isSafeInteger(pageIndex) ? { pageIndex } : {}),
        });
      });
    case "node.delete":
      return answer(async () => {
        if (typeof message.payload.nodeId !== "string") throw new Error("Node not found.");
        return { deleted: await on.deleteNode(message.payload.nodeId) };
      });
    case "node.restore":
      return answer(async () => {
        if (!on.restoreNode) throw new Error("Undo for a deleted Node isn't on the phone yet.");
        if (typeof message.payload.nodeId !== "string" || !message.payload.nodeId) throw new Error("Node not found.");
        return on.restoreNode(message.payload.nodeId);
      });
    case "marks.create":
      return answer(async () => {
        const create = message.payload;
        if (!create.annotationId) throw new Error("Missing annotation id.");
        const result = await on.mutateMarks({
          walkthroughId: create.walkthroughId,
          mutationId: create.mutationId ?? create.annotationId,
          operations: [
            {
              type: "create",
              annotationId: create.annotationId,
              floorId: create.floorId || null,
              pageIndex: create.pageIndex,
              kind: create.kind,
              stroke: create.stroke,
            },
          ],
        });
        const row = result.annotations[0] as { id: string; revision: number; updatedAt: string; stroke?: unknown } | undefined;
        if (!row) throw new Error("The mark could not be saved.");
        const mark: BridgeMark = {
          id: row.id,
          floorId: create.floorId,
          pageIndex: create.pageIndex,
          kind: create.kind,
          stroke: row.stroke ?? create.stroke,
          revision: row.revision,
          updatedAt: row.updatedAt,
        };
        return mark;
      });
    case "marks.mutate":
      return answer(() => on.mutateMarks(message.payload));
    case "mark.comment": {
      const { annotationId, floorId, pageIndex } = message.payload;
      if (typeof annotationId !== "string" || !annotationId) return null;
      on.comment?.({
        annotationId,
        ...(typeof floorId === "string" && floorId ? { floorId } : {}),
        ...(Number.isSafeInteger(pageIndex) && (pageIndex as number) >= 0 ? { pageIndex } : {}),
      });
      return null;
    }
    case "marks.selected": {
      const ids = message.payload.annotationIds;
      if (Array.isArray(ids)) on.marksSelected?.(ids.filter((id): id is string => typeof id === "string" && id.length > 0));
      return null;
    }
    case "page.tap": {
      const tap = bridgePageTap(message.payload);
      if (tap) on.pageTap?.(tap);
      return null;
    }
    case "history.state":
      on.history?.(message.payload);
      return null;
    case "haptic":
      on.haptic?.(message.payload.kind);
      return null;
    case "error":
      on.error?.(message.payload);
      return null;
    default:
      return null;
  }
}

/**
 * Survey's engine in a WebView can lose its page process (memory on a big
 * drawing). Two losses within a minute and the plan screen goes back to
 * native for this visit.
 */
export function createCrashGate(limit = 2, windowMs = 60_000, now: () => number = Date.now) {
  const crashes: number[] = [];
  return {
    crashed(): boolean {
      const at = now();
      crashes.push(at);
      while (crashes.length && at - crashes[0]! > windowMs) crashes.shift();
      return crashes.length >= limit;
    },
  };
}
