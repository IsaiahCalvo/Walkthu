import { describe, expect, it, vi } from "vitest";
import { bridgeReply, encodeBridgeMessage, parseWebToNative } from "@walkthrough/shared";
import { createPhonePlanBridge } from "./bridge";

describe("the page's bridge", () => {
  it("posts to the app's WebView and keeps what it sends outside the app", () => {
    const postMessage = vi.fn();
    const inApp = createPhonePlanBridge({ ReactNativeWebView: { postMessage } });
    inApp.send("node.tap", { nodeId: "n1" });
    expect(parseWebToNative(postMessage.mock.calls[0]![0])?.payload).toEqual({ nodeId: "n1" });

    const host: Parameters<typeof createPhonePlanBridge>[0] = {};
    const outside = createPhonePlanBridge(host);
    outside.send("haptic", { kind: "light" });
    expect(host.__walkthruPhonePlan?.sent).toHaveLength(1);
  });

  it("hands native's messages to listeners and replies to their requests", async () => {
    const host: Parameters<typeof createPhonePlanBridge>[0] = {};
    const bridge = createPhonePlanBridge(host);
    const heard = vi.fn();
    const stop = bridge.subscribe(heard);
    host.__walkthruPhonePlan!.receive(encodeBridgeMessage("tool.set", { tool: "pen" }));
    host.__walkthruPhonePlan!.receive("garbage");
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard.mock.calls[0]![0]).toMatchObject({ type: "tool.set", payload: { tool: "pen" } });

    const answer = bridge.request("node.delete", { nodeId: "n" });
    const sent = parseWebToNative(host.__walkthruPhonePlan!.sent.at(-1));
    expect(sent?.type).toBe("node.delete");
    bridge.receive(bridgeReply(sent!.id!, { ok: false, reason: "Kept." }));
    await expect(answer).resolves.toEqual({ ok: false, reason: "Kept." });
    // A reply is never a listener's message.
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it("tells native when a listener throws, and goes on", () => {
    const host: Parameters<typeof createPhonePlanBridge>[0] = {};
    const bridge = createPhonePlanBridge(host);
    bridge.subscribe(() => {
      throw new Error("boom");
    });
    bridge.receive(encodeBridgeMessage("history.undo", {}));
    expect(parseWebToNative(host.__walkthruPhonePlan!.sent[0])).toMatchObject({
      type: "error",
      payload: { message: "boom", fatal: false },
    });
  });
});
