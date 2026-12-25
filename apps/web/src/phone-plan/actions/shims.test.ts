import { afterEach, describe, expect, it, vi } from "vitest";
import { bridgeReply, parseWebToNative } from "@walkthrough/shared";
import { createPhonePlanBridge, setPhonePlanBridgeForTests } from "../bridge";
import { createAnnotationAction, mutateSavedAnnotationsAction } from "./annotation-actions";
import {
  createNodeAction,
  deleteNodeAction,
  restoreNodeAction,
  updateNodeAction,
  upsertNodeNotesAction,
  upsertWalkthroughNotesAction,
} from "./node-actions";
import { attachMediaAction } from "./media-actions";
import { createClient } from "./supabase-client";
import { NODE_KEPT, NOT_ON_PHONE_PLAN } from "./shim-result";

type Host = NonNullable<Parameters<typeof createPhonePlanBridge>[0]>;

function nativeAnswers(answer: (type: string, payload: unknown) => Parameters<typeof bridgeReply>[1]) {
  const host: Host = {};
  const bridge = createPhonePlanBridge(host);
  const seen: Array<{ type: string; payload: unknown }> = [];
  host.ReactNativeWebView = {
    postMessage(raw) {
      const message = parseWebToNative(raw)!;
      seen.push({ type: message.type, payload: message.payload });
      queueMicrotask(() => bridge.receive(bridgeReply(message.id!, answer(message.type, message.payload))));
    },
  };
  setPhonePlanBridgeForTests(bridge);
  return seen;
}

afterEach(() => setPhonePlanBridgeForTests(null));

describe("the phone page's server stand-ins", () => {
  it("places a Node through native and reads back the saved Node", async () => {
    const seen = nativeAnswers(() => ({
      ok: true,
      value: { id: "n1", floorId: "f", pageIndex: 0, xPct: 0.4, yPct: 0.5, title: "Node 3", nodeTypeId: "c", updatedAt: "t" },
    }));
    const result = await createNodeAction({
      walkthroughId: "w",
      floorId: "f",
      pageIndex: 0,
      xPct: 0.4,
      yPct: 0.5,
      nodeTypeId: "c",
      clientId: "k",
    });
    expect(seen[0]).toEqual({
      type: "node.place",
      payload: { floorId: "f", pageIndex: 0, xPct: 0.4, yPct: 0.5, nodeTypeId: "c", clientId: "k" },
    });
    expect(result).toMatchObject({ ok: true, node: { id: "n1", title: "Node 3", walkthroughId: "w", createdDuringRecordingId: null } });
  });

  it("moves, erases and brings back a Node; other Node edits stay in native's sheet", async () => {
    const seen = nativeAnswers((type) => ({ ok: true, value: type === "node.delete" ? { deleted: true } : { updatedAt: "u" } }));
    await expect(updateNodeAction({ nodeId: "n", xPct: 0.1, yPct: 0.2, pageIndex: 3, floorId: "f" })).resolves.toEqual({
      ok: true,
      updatedAt: "u",
    });
    await expect(deleteNodeAction({ nodeId: "n" })).resolves.toEqual({ ok: true });
    await expect(restoreNodeAction({ nodeId: "n" })).resolves.toEqual({ ok: true, updatedAt: "u" });
    expect(seen.map((m) => m.type)).toEqual(["node.move", "node.delete", "node.restore"]);
    await expect(updateNodeAction({ nodeId: "n", title: "x" })).resolves.toEqual({ ok: false, reason: NOT_ON_PHONE_PLAN });
    // The page's Node code carries the note resend, so the page needs these too (KAL-1005).
    await expect(upsertNodeNotesAction({ nodeId: "n", text: "x" })).resolves.toEqual({ ok: false, reason: NOT_ON_PHONE_PLAN });
    await expect(upsertWalkthroughNotesAction({ walkthroughId: "w", text: "x" })).resolves.toEqual({
      ok: false,
      reason: NOT_ON_PHONE_PLAN,
    });
  });

  it("waits on native's question for a Node delete, and takes Keep as no error", async () => {
    vi.useFakeTimers();
    try {
      const host: Host = {};
      const bridge = createPhonePlanBridge(host);
      let id = "";
      host.ReactNativeWebView = { postMessage: (raw) => void (id = parseWebToNative(raw)!.id!) };
      setPhonePlanBridgeForTests(bridge);
      const pending = deleteNodeAction({ nodeId: "n" });
      // Past a save's 20 s the person may still be reading the question.
      await vi.advanceTimersByTimeAsync(60_000);
      bridge.receive(bridgeReply(id, { ok: true, value: { deleted: false } }));
      await expect(pending).resolves.toEqual({ ok: false, reason: NODE_KEPT });
    } finally {
      vi.useRealTimers();
    }
  });

  it("never reports a failed save as offline (the web's own queue isn't on the phone)", async () => {
    nativeAnswers(() => ({ ok: false, reason: "This walkthrough is no longer available to edit.", unreachable: true }));
    const result = await deleteNodeAction({ nodeId: "n" });
    expect(result).toEqual({ ok: false, reason: "This walkthrough is no longer available to edit." });
  });

  it("saves marks through native", async () => {
    const seen = nativeAnswers((type) =>
      type === "marks.create"
        ? { ok: true, value: { id: "m", floorId: "f", pageIndex: 1, kind: "pen", stroke: { points: [] }, revision: 1, updatedAt: "t" } }
        : { ok: true, value: { mutationId: "mu", annotations: [{ id: "m", revision: 2, updatedAt: "t2", deletedAt: null }] } },
    );
    const created = await createAnnotationAction({
      walkthroughId: "w",
      floorId: "f",
      pageIndex: 1,
      kind: "pen",
      stroke: { points: [], color: "#000", widthPx: 2, opacity: 1 } as never,
    });
    expect(created).toMatchObject({ ok: true, annotation: { id: "m", walkthroughId: "w", revision: 1 } });
    const mutated = await mutateSavedAnnotationsAction({
      walkthroughId: "w",
      mutationId: "mu",
      operations: [{ type: "delete", annotationId: "m", expectedRevision: 1 }],
    });
    expect(mutated).toEqual({ ok: true, mutationId: "mu", annotations: [{ id: "m", revision: 2, updatedAt: "t2", deletedAt: null }] });
    expect(seen.map((m) => m.type)).toEqual(["marks.create", "marks.mutate"]);
    await expect(mutateSavedAnnotationsAction({ nope: true })).resolves.toMatchObject({ ok: false });
  });

  it("answers the calls the page doesn't make with a plain refusal", async () => {
    await expect(attachMediaAction({} as never)).resolves.toEqual({ ok: false, reason: NOT_ON_PHONE_PLAN });
    const client = createClient();
    await expect(client.auth.getSession()).resolves.toMatchObject({ data: { session: null } });
    await expect(client.from("annotation_comments").select("*").eq("x", 1) as unknown as Promise<unknown>).resolves.toMatchObject({
      data: null,
    });
  });
});
