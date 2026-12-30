// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ createNode: vi.fn(), createMark: vi.fn(), other: vi.fn(async () => 0) }));
vi.mock("@/app/actions/node-actions", () => ({ createNodeAction: server.createNode }));
vi.mock("@/lib/device-walkthrough/annotation-saves", () => ({
  createAnnotationAction: server.createMark,
  mutateSavedAnnotationsAction: vi.fn(),
  throwIfNoAnswer: (answer: unknown) => answer,
}));
vi.mock("@/components/viewer/layers/layers-store", () => ({ getLayersSnapshot: vi.fn(), layersWaiting: () => false, startLayers: vi.fn() }));
vi.mock("@/components/viewer/comments/comments-store", () => ({ startComments: vi.fn(), stopComments: vi.fn() }));
vi.mock("@/components/viewer/pin-layer/draft-resend", () => ({ resendDrafts: server.other }));
vi.mock("@/components/viewer/pin-layer/global-media-outbox", () => ({ flushPendingGlobalMedia: server.other }));
vi.mock("@/components/viewer/pin-layer/media-upload-or-keep", () => ({ flushPendingMedia: server.other }));
vi.mock("@/components/viewer/pin-layer/confirm-placed-node", () => ({ confirmPlacedNode: vi.fn() }));
vi.mock("@/components/viewer/pin-layer/node-change-outbox", () => ({ flushPendingNodeChanges: server.other, dropPendingNodeChange: vi.fn() }));
vi.mock("@/lib/pending-recordings", () => ({ flushPendingRecordings: server.other }));
vi.mock("@/components/viewer/use-sync-status", async () => {
  const nodes = await import("@/components/viewer/pin-layer/node-outbox");
  const marks = await import("@/components/viewer/stroke-layer/stroke-outbox");
  return { countWaitingChanges: async (id: string) => nodes.listPendingNodes(id).length + marks.listPendingMarks(id).length };
});

import { keepPendingNode, listPendingNodes } from "@/components/viewer/pin-layer/node-outbox";
import { keepPendingMark, listPendingMarks, type PendingMark } from "@/components/viewer/stroke-layer/stroke-outbox";
import { noteMarksShown } from "./marks-shown";
import { countUnsent, sendWaiting } from "./send-waiting";

const node = {
  tempId: "optimistic-a1", clientId: "a1", walkthroughId: "w1", floorId: "f1", pageIndex: 0, xPct: 0.5, yPct: 0.5,
  nodeTypeId: null, title: "Node 1", placedAt: "2026-12-23T00:00:00.000Z",
};
const mark = {
  tempId: "temp-m1",
  input: { walkthroughId: "w1", floorId: "f1", pageIndex: 0, annotationId: "m1", mutationId: "x1", stroke: {} },
  record: { id: "temp-m1", stroke: {} },
} as unknown as PendingMark;

beforeEach(() => {
  window.__walkthroughPayloadRegistry = new Map();
  server.createNode.mockResolvedValue({ ok: true, node: { ...node, id: "real-1", updatedAt: "now", createdDuringRecordingId: null } });
  server.createMark.mockResolvedValue({ ok: true, annotation: { id: "m1", revision: 1, stroke: {} } });
  keepPendingNode(node);
  keepPendingMark("w1", mark);
});
afterEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe("sending what was made offline", () => {
  it("sends a walk that isn't open, once, under its own ids", async () => {
    expect(await countUnsent("w1")).toBe(2);
    expect(await sendWaiting("w1")).toBe(0);
    expect(await sendWaiting("w1")).toBe(0);
    expect(server.createNode).toHaveBeenCalledOnce();
    expect(server.createNode).toHaveBeenCalledWith(expect.objectContaining({ clientId: "a1" }));
    expect(server.createMark).toHaveBeenCalledOnce();
    expect(server.createMark).toHaveBeenCalledWith(expect.objectContaining({ annotationId: "m1", mutationId: "x1" }));
  });

  it("leaves an open walk to its own viewer", async () => {
    window.__walkthroughPayloadRegistry!.set("w1", {} as never);
    noteMarksShown("w1");
    expect(await sendWaiting("w1")).toBe(2);
    expect(server.createNode).not.toHaveBeenCalled();
    expect(server.createMark).not.toHaveBeenCalled();
  });

  it("says how much the server refused after the share was taken away (KAL-1018)", async () => {
    server.createNode.mockResolvedValue({ ok: false, reason: "Walkthrough not found." });
    server.createMark.mockResolvedValue({ ok: false, reason: "Walkthrough unavailable." });
    const said: string[] = [];
    const hear = (event: Event) => said.push((event as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener("app-toast", hear);
    expect(await sendWaiting("w1")).toBe(0);
    await vi.waitFor(() => expect(said).toEqual(["2 changes made with no connection weren’t saved, because you can’t edit this document any more."]), 2000);
    window.removeEventListener("app-toast", hear);
  });

  it("keeps the work when there is no answer", async () => {
    server.createNode.mockRejectedValue(new TypeError("Failed to fetch"));
    server.createMark.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await sendWaiting("w1")).toBe(2);
    expect([listPendingNodes("w1").length, listPendingMarks("w1").length]).toEqual([1, 1]);
  });
});
