import { describe, expect, it, vi } from "vitest";
import {
  BRIDGE_COUNTER_TOOL,
  BRIDGE_MEASURE_TOOLS,
  BRIDGE_TOOLS,
  BRIDGE_MAX_MESSAGE_BYTES,
  PHONE_PLAN_BRIDGE_VERSION,
  bridgePageKey,
  bridgeToolFor,
  isBridgeTool,
  bridgePagePoint,
  bridgePageTap,
  bridgeThinLines,
  bridgeReply,
  bridgeVersionSupported,
  createBridgeRequester,
  encodeBridgeMessage,
  parseBridgePageKey,
  parseNativeToWeb,
  parseWebToNative,
} from "./phone-plan-bridge";

describe("phone plan bridge envelope", () => {
  it("round-trips a message with its version, type, id and payload", () => {
    const raw = encodeBridgeMessage("node.tap", { nodeId: "n1" });
    expect(JSON.parse(raw)).toEqual({ v: PHONE_PLAN_BRIDGE_VERSION, type: "node.tap", payload: { nodeId: "n1" } });
    expect(parseWebToNative(raw)).toEqual({ v: 1, type: "node.tap", id: undefined, payload: { nodeId: "n1" } });
    const request = encodeBridgeMessage("node.place", { floorId: "f" }, "r7");
    expect(parseWebToNative(request)?.id).toBe("r7");
  });

  it("reads each side's own messages only", () => {
    expect(parseNativeToWeb(encodeBridgeMessage("tool.set", { tool: "pen" }))?.type).toBe("tool.set");
    expect(parseWebToNative(encodeBridgeMessage("tool.set", { tool: "pen" }))).toBeNull();
    expect(parseNativeToWeb(encodeBridgeMessage("node.tap", { nodeId: "x" }))).toBeNull();
  });

  it("drops anything that is not a well-formed envelope", () => {
    for (const raw of [
      "",
      "not json",
      "[]",
      "null",
      JSON.stringify({ type: "node.tap", payload: {} }),
      JSON.stringify({ v: 0, type: "node.tap", payload: {} }),
      JSON.stringify({ v: 1.5, type: "node.tap", payload: {} }),
      JSON.stringify({ v: 1, type: "node.tap", payload: "x" }),
      JSON.stringify({ v: 1, type: "node.tap", id: 5, payload: {} }),
      JSON.stringify({ v: 1, type: "reply", payload: { ok: true } }),
      JSON.stringify({ v: 1, type: "reply", id: "r1", payload: { ok: false } }),
    ]) {
      expect(parseWebToNative(raw)).toBeNull();
    }
    expect(parseWebToNative("x".repeat(BRIDGE_MAX_MESSAGE_BYTES + 1))).toBeNull();
  });

  it("takes an object as well as a string (a test or an in-page call)", () => {
    expect(parseNativeToWeb({ v: 1, type: "history.undo" })?.payload).toEqual({});
  });

  it("checks the version the page says in ready", () => {
    expect(bridgeVersionSupported({ bridgeVersion: PHONE_PLAN_BRIDGE_VERSION })).toBe(true);
    expect(bridgeVersionSupported({ bridgeVersion: PHONE_PLAN_BRIDGE_VERSION + 1 })).toBe(false);
    expect(bridgeVersionSupported({})).toBe(false);
    expect(bridgeVersionSupported(null)).toBe(false);
  });
});

describe("page places", () => {
  it("keeps fractions inside the page and a real page key", () => {
    expect(bridgePagePoint({ floorId: "f", pageIndex: 2, xPct: 0.5, yPct: 1 })).toEqual({
      floorId: "f",
      pageIndex: 2,
      xPct: 0.5,
      yPct: 1,
    });
    expect(bridgePagePoint({ floorId: "f", pageIndex: 2, xPct: 1.2, yPct: 0 })).toBeNull();
    expect(bridgePagePoint({ floorId: "f", pageIndex: -1, xPct: 0, yPct: 0 })).toBeNull();
    expect(bridgePagePoint({ floorId: "", pageIndex: 0, xPct: 0, yPct: 0 })).toBeNull();
    expect(bridgePagePoint({ floorId: "f", pageIndex: 0, xPct: Number.NaN, yPct: 0 })).toBeNull();
  });

  it("splits a page key at its last colon", () => {
    expect(bridgePageKey("a:b", 3)).toBe("a:b:3");
    expect(parseBridgePageKey("a:b:3")).toEqual({ floorId: "a:b", pageIndex: 3 });
    expect(parseBridgePageKey("nope")).toBeNull();
    expect(parseBridgePageKey("f:-2")).toBeNull();
  });
});

describe("createBridgeRequester", () => {
  it("settles a request with the reply that carries its id", async () => {
    const sent: string[] = [];
    const requester = createBridgeRequester((message) => sent.push(message));
    const answer = requester.request("node.place", { floorId: "f" });
    const out = parseWebToNative(sent[0]);
    expect(out?.type).toBe("node.place");
    expect(requester.pending()).toBe(1);
    const reply = parseWebToNative(bridgeReply(out!.id!, { ok: true, value: { id: "n9" } }));
    expect(requester.settle(reply!)).toBe(true);
    await expect(answer).resolves.toEqual({ ok: true, value: { id: "n9" } });
    expect(requester.pending()).toBe(0);
    expect(requester.settle(reply!)).toBe(false);
  });

  it("settles as unreachable when no reply comes in time", async () => {
    vi.useFakeTimers();
    try {
      const requester = createBridgeRequester(() => {}, { timeoutMs: 50 });
      const answer = requester.request("marks.mutate", {});
      vi.advanceTimersByTime(60);
      await expect(answer).resolves.toMatchObject({ ok: false, unreachable: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails everything waiting when the other side goes away, and a send that throws", async () => {
    const requester = createBridgeRequester(() => {});
    const a = requester.request("node.move", {});
    requester.failAll("The plan closed.");
    await expect(a).resolves.toEqual({ ok: false, reason: "The plan closed.", unreachable: true });
    const broken = createBridgeRequester(() => {
      throw new Error("gone");
    });
    await expect(broken.request("node.move", {})).resolves.toMatchObject({ ok: false, reason: "gone" });
    expect(broken.pending()).toBe(0);
  });
});

describe("view-only marks", () => {
  it("keeps Place Node and turns every mark tool into Pan", () => {
    expect(bridgeToolFor("pen", true)).toBe("pan");
    expect(bridgeToolFor("select", true)).toBe("pan");
    expect(bridgeToolFor("place-node", true)).toBe("place-node");
    expect(bridgeToolFor("pen", false)).toBe("pen");
    expect(bridgeToolFor("shape-rect", undefined)).toBe("shape-rect");
  });
});

describe("phone plan bridge, tools round", () => {
  it("carries the new messages on the same version, each on its own side", () => {
    for (const type of ["style.set", "view.focusMark", "measure.setScale", "select.multiple", "marks.restyle", "marks.add"]) {
      expect(parseNativeToWeb(encodeBridgeMessage(type, {}))?.type).toBe(type);
      expect(parseWebToNative(encodeBridgeMessage(type, {}))).toBeNull();
    }
    expect(parseWebToNative(encodeBridgeMessage("page.tap", {}))?.type).toBe("page.tap");
    expect(parseWebToNative(encodeBridgeMessage("marks.selected", { annotationIds: [] }))?.type).toBe("marks.selected");
    expect(parseNativeToWeb(encodeBridgeMessage("page.tap", {}))).toBeNull();
    expect(PHONE_PLAN_BRIDGE_VERSION).toBe(1);
  });

  it("knows the measure tools and Counter, and makes them Pan when marks are view only", () => {
    for (const tool of [...BRIDGE_MEASURE_TOOLS, BRIDGE_COUNTER_TOOL] as const) {
      expect(BRIDGE_TOOLS).toContain(tool);
      expect(bridgeToolFor(tool, true)).toBe("pan");
      expect(bridgeToolFor(tool, false)).toBe(tool);
    }
  });

  it("tells a tool it knows from one it doesn't", () => {
    for (const tool of BRIDGE_TOOLS) expect(isBridgeTool(tool)).toBe(true);
    for (const value of ["laser-pointer", "", null, undefined, 3, {}]) expect(isBridgeTool(value)).toBe(false);
  });

  it("checks a Counter tap: a place on the page and the page's size", () => {
    const tap = { floorId: "f", pageIndex: 2, xPct: 0.5, yPct: 0.25, widthPx: 390, heightPx: 505 };
    expect(bridgePageTap(tap)).toEqual(tap);
    expect(bridgePageTap({ ...tap, widthPx: 0 })).toBeNull();
    expect(bridgePageTap({ ...tap, heightPx: Number.NaN })).toBeNull();
    expect(bridgePageTap({ ...tap, xPct: 1.2 })).toBeNull();
    expect(bridgePageTap(null)).toBeNull();
  });

  it("reads a Thin PDF lines level, off for anything else", () => {
    expect(bridgeThinLines("thick")).toBe("thick");
    expect(bridgeThinLines("bold")).toBe("off");
    expect(bridgeThinLines(undefined)).toBe("off");
  });
});
