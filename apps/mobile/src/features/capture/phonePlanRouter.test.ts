import { describe, expect, it, vi } from "vitest";
import { encodeBridgeMessage, parseNativeToWeb } from "@walkthrough/shared";
import { createCrashGate, routePhonePlanMessage, type PhonePlanHandlers } from "./phonePlanRouter";
import {
  bridgeMarkOf,
  bridgeNodeOf,
  bridgeNodeTypeOf,
  bridgePaperOf,
  bridgeStylesOf,
  bridgeToolOf,
  engineCommentTarget,
  engineCountStep,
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
    // Measure runs as the web's measure tools; Counter stays native's (the page sends its taps).
    expect(bridgeToolOf("measure")).toBe("measure-length");
    expect(bridgeToolOf("measure", "Polylength")).toBe("measure-length");
    expect(bridgeToolOf("measure", "Page scale")).toBe("measure-length");
    expect(bridgeToolOf("measure", "Area")).toBe("measure-area");
    expect(bridgeToolOf("measure", "Perimeter")).toBe("measure-perimeter");
    expect(bridgeToolOf("measure", "Angle")).toBe("measure-angle");
    expect(bridgeToolOf("counter")).toBe("counter");
    expect(bridgeToolOf("something-else")).toBe("pan");
  });
});

describe("the tools round on native's side", () => {
  it("opens native's comments sheet for a mark's Comment, with its page when the page knows it", async () => {
    const comment = vi.fn();
    const on = handlers({ comment });
    await routePhonePlanMessage(encodeBridgeMessage("mark.comment", { annotationId: "m1", floorId: "f", pageIndex: 2 }), on);
    await routePhonePlanMessage(encodeBridgeMessage("mark.comment", { annotationId: "m2" }), on);
    await routePhonePlanMessage(encodeBridgeMessage("mark.comment", { annotationId: "m3", floorId: "", pageIndex: -1 }), on);
    await routePhonePlanMessage(encodeBridgeMessage("mark.comment", { annotationId: 4 }), on);
    expect(comment.mock.calls.map((call) => call[0])).toEqual([
      { annotationId: "m1", floorId: "f", pageIndex: 2 },
      { annotationId: "m2" },
      { annotationId: "m3" },
    ]);
  });

  it("numbers a checked Counter tap and drops one off the page", async () => {
    const pageTap = vi.fn();
    const on = handlers({ pageTap });
    const tap = { floorId: "f", pageIndex: 1, xPct: 0.4, yPct: 0.6, widthPx: 390, heightPx: 505 };
    await routePhonePlanMessage(encodeBridgeMessage("page.tap", tap), on);
    await routePhonePlanMessage(encodeBridgeMessage("page.tap", { ...tap, xPct: -0.1 }), on);
    await routePhonePlanMessage(encodeBridgeMessage("page.tap", { ...tap, widthPx: 0 }), on);
    expect(pageTap.mock.calls).toEqual([[tap]]);
  });

  it("brings a deleted Node back through native, and says why when it can't", async () => {
    const restoreNode = vi.fn(async (nodeId: string) => ({ id: nodeId, floorId: "f", pageIndex: 0, xPct: 0.1, yPct: 0.2, title: "C-1", nodeTypeId: null, updatedAt: "u" }));
    const on = handlers({ restoreNode });
    const ok = reply(await routePhonePlanMessage(encodeBridgeMessage("node.restore", { nodeId: "n1" }, "w9"), on));
    expect(ok.payload).toMatchObject({ ok: true, value: { id: "n1", title: "C-1" } });
    const refused = handlers({ restoreNode: vi.fn(async () => { throw new Error("Already synced."); }) });
    expect(reply(await routePhonePlanMessage(encodeBridgeMessage("node.restore", { nodeId: "n1" }, "w10"), refused)).payload)
      .toEqual({ ok: false, reason: "Already synced." });
    expect(reply(await routePhonePlanMessage(encodeBridgeMessage("node.restore", { nodeId: "" }, "w11"), on)).payload)
      .toEqual({ ok: false, reason: "Node not found." });
  });

  it("sends native's palette in the web's terms: widths, fills, heads, words and the whole-mark eraser", () => {
    const styles = bridgeStylesOf({
      pen: { color: "#3b82f6", widthPx: 4, opacity: 0.5 },
      rectangle: { color: "#ef4444", widthPx: 2, fillColor: "#ffff00", fillOpacity: 0.25, lineStyle: "dashed" },
      line: { color: "#000000", widthPx: 1, head: "none" },
      polyline: { color: "#000000", widthPx: 1, head: "solidTriangle", startHead: "square" },
      text: { color: "#111111", widthPx: 0, fontSizePx: 24, textStyle: { bold: true } },
      callout: { color: "#ef4444", widthPx: 3, fontSizePx: 14, borderColor: "#000000", fillColor: "#ffffff", opacity: 0.5, lineStyle: "dotted" },
    }, 16);
    expect(styles.eraser).toEqual({ radiusPx: 16, mode: "entire" });
    expect(styles.tools.pen).toEqual({ color: "#3b82f6", widthPx: 4, opacity: 0.5 });
    expect(styles.tools["shape-rect"]).toMatchObject({ color: "#ef4444", widthPx: 2, fillColor: "#ffff00", fillOpacity: 0.25, lineStyle: "dashed" });
    // No head and no fill: neither key is sent, so the page takes them off.
    expect(styles.tools["shape-line"]).toMatchObject({ color: "#000000", widthPx: 1 });
    expect(styles.tools["shape-line"]).not.toHaveProperty("endArrowhead");
    expect(styles.tools["shape-line"]).not.toHaveProperty("fillColor");
    // Walkthru's arrow draws an open head unless its paint says otherwise.
    expect(styles.tools["shape-arrow"]?.endArrowhead).toBe("vShape");
    expect(styles.tools["shape-polyline"]).toMatchObject({ endArrowhead: "solidTriangle", startArrowhead: "square" });
    expect(styles.tools.text).toMatchObject({ color: "#111111", fontSizePx: 24, textFormat: { bold: true } });
    expect(styles.tools.callout).toEqual({
      color: "#ef4444",
      widthPx: 3,
      fontSizePx: 14,
      textFormat: { borderWidth: 3, borderColor: "#000000", fillColor: "#ffffff", lineStyle: "dotted" },
    });
    // Every tool the palette has is sent, defaults filled in.
    expect(Object.keys(styles.tools)).toHaveLength(11);
    expect(styles.tools["shape-cloud"]?.widthPx).toBeGreaterThan(0);
    expect(styles.tools.highlighter?.color).toMatch(/^#/);
  });

  it("sends the strip's Partial eraser to the page, which cuts marks", () => {
    expect(bridgeStylesOf({}, 8, "partial").eraser).toEqual({ radiusPx: 8, mode: "partial" });
    expect(bridgeStylesOf({}, 8, "entire").eraser).toEqual({ radiusPx: 8, mode: "entire" });
  });

  it("gives every measure kind the Measure strip's line (KAL-959)", () => {
    const tools = bridgeStylesOf({}, 8, "entire", { color: "#3b82f6", widthPx: 3, opacity: 0.5, lineStyle: "dashed" }).tools;
    for (const tool of ["measure-length", "measure-area", "measure-perimeter", "measure-angle"] as const) {
      expect(tools[tool]).toEqual({ color: "#3b82f6", widthPx: 3, opacity: 0.5, lineStyle: "dashed" });
    }
    expect(bridgeStylesOf({}, 8).tools["measure-length"]).toBeUndefined();
  });

  it("sends a text box's frame and fill in its words' format, with the web's 1px default width", () => {
    const framed = bridgeStylesOf({ text: { color: "#111111", widthPx: 0, fontSizePx: 16, borderColor: "#0000ff", fillColor: "#ffff00", lineStyle: "dashed" } }, 10);
    expect(framed.tools.text).toEqual({ color: "#111111", widthPx: 0, fontSizePx: 16,
      textFormat: { borderColor: "#0000ff", borderWidth: 1, lineStyle: "dashed", fillColor: "#ffff00" } });
    const plain = bridgeStylesOf({ text: { color: "#111111", widthPx: 4, fontSizePx: 16, lineStyle: "dashed" } }, 10);
    expect(plain.tools.text).not.toHaveProperty("textFormat");
  });

  it("maps native's Paper to the web's papers", () => {
    expect(bridgePaperOf("Plain")).toBe("none");
    expect(bridgePaperOf("Graph")).toBe("graph-quarter-in");
    expect(bridgePaperOf("Ruled")).toBe("notebook");
  });
});

describe("the capture screen's engine steps", () => {
  const mark = {
    id: "m1", walkthrough_id: "w", floor_id: "f", page_index: 3, kind: "pen" as const,
    stroke: { points: [], color: "#000", widthPx: 1 }, version: 2, updated_at: "t", deleted_at: null,
  } as unknown as Parameters<typeof engineCommentTarget>[0][number];
  const who = { userId: "u", walkthroughId: "w" };

  it("opens a Comment on the mark native has read, else where the page says it is", () => {
    expect(engineCommentTarget([mark], { annotationId: "m1", floorId: "x", pageIndex: 0 }, who)).toEqual({
      userId: "u", walkthroughId: "w", floorId: "f", pageIndex: 3, annotationId: "m1",
    });
    expect(engineCommentTarget([], { annotationId: "m2", floorId: "f", pageIndex: 1 }, who)).toEqual({
      userId: "u", walkthroughId: "w", floorId: "f", pageIndex: 1, annotationId: "m2",
    });
    expect(engineCommentTarget([], { annotationId: "m2" }, who)).toBeNull();
    const deleted = { ...mark, deleted_at: "t" } as typeof mark;
    expect(engineCommentTarget([deleted], { annotationId: "m1" }, who)).toBeNull();
  });

  it("numbers a Counter tap here, after switching to its page, or not at all", () => {
    const shown = new Map([[0, 0], [2, 1]]);
    expect(engineCountStep({ pageIndex: 0 }, { counting: true, pageIndex: 0, shown })).toBe("here");
    expect(engineCountStep({ pageIndex: 2 }, { counting: true, pageIndex: 0, shown })).toBe("switch");
    expect(engineCountStep({ pageIndex: 5 }, { counting: true, pageIndex: 0, shown })).toBeNull();
    expect(engineCountStep({ pageIndex: 0 }, { counting: false, pageIndex: 0, shown })).toBeNull();
  });
});

