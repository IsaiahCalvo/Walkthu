import { describe, expect, it, vi } from "vitest";
import { encodeBridgeMessage, parseNativeToWeb } from "@walkthrough/shared";
import { createCrashGate, routePhonePlanMessage, type PhonePlanHandlers } from "./phonePlanRouter";
import {
  bridgeMarkOf,
  bridgeNodeOf,
  bridgeNodeTypeOf,
  bridgeToolOf,
  floorMarks,
  mergeSavedMarks,
  saveEngineMarks,
} from "./phonePlanData";

function handlers(overrides: Partial<PhonePlanHandlers> = {}): PhonePlanHandlers {
  return {
    ready: vi.fn(),
    tapNode: vi.fn(),
    placeNode: vi.fn(async (p) => ({ id: "n", title: "Node 1", updatedAt: "t", ...p })),
    moveNode: vi.fn(async (m) => ({ id: m.nodeId, floorId: "f", pageIndex: 0, title: "x", nodeTypeId: null, updatedAt: "u", ...m })),
    deleteNode: vi.fn(async () => true),
    mutateMarks: vi.fn(async (m) => ({
      mutationId: m.mutationId,
      annotations: [{ id: (m.operations[0] as { annotationId: string }).annotationId, revision: 1, updatedAt: "t", deletedAt: null }],
    })),
    ...overrides,
  };
}

const reply = (raw: string | null) => parseNativeToWeb(raw)!;

describe("routePhonePlanMessage", () => {
  it("checks the page's bridge version on ready", async () => {
    const on = handlers();
    await routePhonePlanMessage(encodeBridgeMessage("ready", { bridgeVersion: 1, engine: "survey", build: "b" }), on);
    await routePhonePlanMessage(encodeBridgeMessage("ready", { bridgeVersion: 2, engine: "survey", build: "b" }), on);
    expect(on.ready).toHaveBeenNthCalledWith(1, expect.anything(), true);
    expect(on.ready).toHaveBeenNthCalledWith(2, expect.anything(), false);
  });

  it("places a Node at a checked place and replies with it", async () => {
    const on = handlers();
    const raw = encodeBridgeMessage(
      "node.place",
      { floorId: "f", pageIndex: 2, xPct: 0.3, yPct: 0.4, nodeTypeId: "c", clientId: "k" },
      "w1",
    );
    const answer = reply(await routePhonePlanMessage(raw, on));
    expect(on.placeNode).toHaveBeenCalledWith({ floorId: "f", pageIndex: 2, xPct: 0.3, yPct: 0.4, nodeTypeId: "c" });
    expect(answer).toMatchObject({ type: "reply", id: "w1", payload: { ok: true, value: { id: "n" } } });

    const outside = encodeBridgeMessage("node.place", { floorId: "f", pageIndex: 2, xPct: 3, yPct: 0.4 }, "w2");
    expect(reply(await routePhonePlanMessage(outside, on)).payload).toEqual({ ok: false, reason: "Invalid place on the page." });
    expect(on.placeNode).toHaveBeenCalledTimes(1);
  });

  it("replies with the reason when a save fails, and never leaves a request unanswered", async () => {
    const on = handlers({
      deleteNode: vi.fn(async () => {
        throw new Error("Couldn’t delete node.");
      }),
    });
    expect(reply(await routePhonePlanMessage(encodeBridgeMessage("node.delete", { nodeId: "n" }, "w3"), on)).payload).toEqual({
      ok: false,
      reason: "Couldn’t delete node.",
    });
    expect(reply(await routePhonePlanMessage(encodeBridgeMessage("node.restore", { nodeId: "n" }, "w4"), on)).payload).toMatchObject({
      ok: false,
    });
  });

  it("answers a Node delete the person kept at the question as kept, not as an error", async () => {
    const kept = handlers({ deleteNode: vi.fn(async () => false) });
    expect(reply(await routePhonePlanMessage(encodeBridgeMessage("node.delete", { nodeId: "n" }, "w5"), kept)).payload).toEqual({
      ok: true,
      value: { deleted: false },
    });
    expect(reply(await routePhonePlanMessage(encodeBridgeMessage("node.delete", { nodeId: "n" }, "w6"), handlers())).payload).toEqual({
      ok: true,
      value: { deleted: true },
    });
  });

  it("saves a new mark as a one-operation mutation and replies with the saved mark", async () => {
    const on = handlers();
    const raw = encodeBridgeMessage(
      "marks.create",
      { walkthroughId: "w", annotationId: "a", mutationId: "m", floorId: "f", pageIndex: 1, kind: "pen", stroke: { points: [] } },
      "w5",
    );
    const answer = reply(await routePhonePlanMessage(raw, on));
    expect(on.mutateMarks).toHaveBeenCalledWith({
      walkthroughId: "w",
      mutationId: "m",
      operations: [{ type: "create", annotationId: "a", floorId: "f", pageIndex: 1, kind: "pen", stroke: { points: [] } }],
    });
    expect(answer.payload).toEqual({
      ok: true,
      value: { id: "a", floorId: "f", pageIndex: 1, kind: "pen", stroke: { points: [] }, revision: 1, updatedAt: "t" },
    });
  });

  it("passes taps, views, history and errors on, and drops what it can't read", async () => {
    const on = handlers({ view: vi.fn(), history: vi.fn(), error: vi.fn() });
    await routePhonePlanMessage(encodeBridgeMessage("node.tap", { nodeId: "n9" }), on);
    await routePhonePlanMessage(encodeBridgeMessage("view.changed", { pageKey: "f:0", percent: 120, fit: null }), on);
    await routePhonePlanMessage(encodeBridgeMessage("history.state", { canUndo: true, canRedo: false }), on);
    await routePhonePlanMessage(encodeBridgeMessage("error", { message: "x", fatal: false }), on);
    expect(on.tapNode).toHaveBeenCalledWith("n9");
    expect(on.view).toHaveBeenCalledWith({ pageKey: "f:0", percent: 120, fit: null });
    expect(on.history).toHaveBeenCalledWith({ canUndo: true, canRedo: false });
    expect(on.error).toHaveBeenCalled();
    await expect(routePhonePlanMessage("not json", on)).resolves.toBeNull();
    await expect(routePhonePlanMessage(encodeBridgeMessage("tool.set", { tool: "pen" }), on)).resolves.toBeNull();
  });
});

describe("createCrashGate", () => {
  it("falls back after two lost page processes within a minute", () => {
    let now = 0;
    const gate = createCrashGate(2, 60_000, () => now);
    expect(gate.crashed()).toBe(false);
    now = 70_000;
    expect(gate.crashed()).toBe(false);
    now = 80_000;
    expect(gate.crashed()).toBe(true);
  });
});

describe("phone plan data", () => {
  const node = {
    id: "n", walkthrough_id: "w", floor_id: null, title: "C-1", x: 25, y: 150, page_index: 3, recording_ms: 0,
    synced: 1, base_updated_at: "t", deleted_at: null, node_type_id: "c", location: null,
  };
  it("maps Nodes from percent to fractions, on the open floor", () => {
    expect(bridgeNodeOf(node, "f")).toEqual({
      id: "n", floorId: "f", pageIndex: 3, xPct: 0.25, yPct: 1, title: "C-1", nodeTypeId: "c", updatedAt: "t",
    });
  });

  it("maps Categories with their icon address", () => {
    expect(
      bridgeNodeTypeOf(
        { id: "c", walkthrough_id: null, template_id: "t", name: "Camera", color: "#f00", sort_order: 0, icon_storage_path: "i.png" },
        { "i.png": "file:///icons/i.png" },
      ),
    ).toMatchObject({ id: "c", templateId: "t", color: "#f00", iconUrl: "file:///icons/i.png", glyph: null });
  });

  it("keeps the floor's live marks, and a newer saved copy over an older listed one", () => {
    const stroke = { points: [], color: "#000", widthPx: 1, opacity: 1 };
    const marks = [
      { id: "a", walkthrough_id: "w", floor_id: "f", page_index: 0, version: 2, deleted_at: null, stroke },
      { id: "b", walkthrough_id: "w", floor_id: "g", page_index: 0, version: 1, deleted_at: null, stroke },
      { id: "c", walkthrough_id: "w", floor_id: "f", page_index: 0, version: 1, deleted_at: "t", stroke },
    ];
    const listed = floorMarks(marks, "w", "f", false);
    expect(listed.map((m) => m.id)).toEqual(["a"]);
    expect(floorMarks(marks, "w", "f", true)).toEqual([]);
    const newer = { ...bridgeMarkOf(marks[0]!), revision: 3 };
    const fresh = { ...bridgeMarkOf(marks[0]!), id: "z", revision: 1 };
    const kept = (mark: typeof newer) => ({ mark, revision: mark.revision });
    expect(mergeSavedMarks(listed, new Map([["a", kept(newer)], ["z", kept(fresh)]]))).toEqual([newer, fresh]);
    expect(mergeSavedMarks([newer], new Map([["a", kept(listed[0]!)]]))).toEqual([newer]);
    expect(mergeSavedMarks(listed, new Map([["a", { mark: null, revision: 3 }]]))).toEqual([]);
  });

  it("lets a later revision in the list beat a delete saved this visit", () => {
    const stroke = { points: [], color: "#000", widthPx: 1, opacity: 1 };
    const listed = bridgeMarkOf({ id: "a", walkthrough_id: "w", floor_id: "f", page_index: 0, version: 5, deleted_at: null, stroke });
    // Deleted here at revision 3, brought back (revision 5) since: the mark shows.
    expect(mergeSavedMarks([listed], new Map([["a", { mark: null, revision: 3 }]]))).toEqual([listed]);
    // Deleted here at revision 5 over the listed revision 4: it stays gone.
    expect(mergeSavedMarks([{ ...listed, revision: 4 }], new Map([["a", { mark: null, revision: 5 }]]))).toEqual([]);
  });

  it("saves the engine plan's marks, then has native's list read them back and sync", async () => {
    const order: string[] = [];
    const deps = {
      walkthroughId: "w",
      apply: vi.fn(async () => {
        order.push("apply");
        return { ok: true as const, mutationId: "m" };
      }),
      reload: vi.fn(async () => void order.push("reload")),
      sync: vi.fn(async () => void order.push("sync")),
    };
    const mutation = { walkthroughId: "w", mutationId: "m", operations: [{}] };
    await expect(saveEngineMarks(mutation, deps)).resolves.toEqual({ ok: true, mutationId: "m" });
    expect(order).toEqual(["apply", "reload", "sync"]);

    // A refused save reads nothing back; another walkthrough's change is refused outright.
    deps.apply.mockResolvedValueOnce({ ok: false, reason: "no" } as never);
    await expect(saveEngineMarks(mutation, deps)).resolves.toEqual({ ok: false, reason: "no" });
    await expect(saveEngineMarks({ ...mutation, walkthroughId: "x" }, deps)).resolves.toMatchObject({ ok: false });
    expect(deps.reload).toHaveBeenCalledTimes(1);
    expect(deps.apply).toHaveBeenCalledTimes(2);

    // A failed read-back never fails the save.
    deps.reload.mockRejectedValueOnce(new Error("busy"));
    await expect(saveEngineMarks(mutation, deps)).resolves.toMatchObject({ ok: true });
  });

  it("names native's tools as the web viewer does", () => {
    expect(bridgeToolOf("node")).toBe("place-node");
    expect(bridgeToolOf("rectangle")).toBe("shape-rect");
    expect(bridgeToolOf("select")).toBe("select");
    expect(bridgeToolOf("measure")).toBe("pan");
  });
});
