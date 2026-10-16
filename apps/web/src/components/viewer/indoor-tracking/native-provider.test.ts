import { describe, expect, it } from "vitest";
import { IndoorTrackingEngine } from "@walkthrough/shared";
import { createNativeViewerProvider, type NativeViewerEnvironment, type NativeViewerProviderEvent } from "./native-provider";
import { NATIVE_VIEWER_PULL_MS, NATIVE_VIEWER_SCHEMA } from "./native-provider-protocol";
import { nativeProviderFixture } from "./native-provider-fixture";

function setup(overrides: Partial<NativeViewerEnvironment> = {}) {
  let now = 10, ids = 0, active = true, visible = true;
  let listener: (data: unknown, origin: string) => void = () => {};
  let tick = () => {};
  const sent: Record<string, unknown>[] = [], events: NativeViewerProviderEvent[] = [];
  const descriptor = { schema: NATIVE_VIEWER_SCHEMA, origin: "https://viewer.test", ownerId: "owner", walkthroughId: "walk", navigationNonce: "current-navigation" };
  const env: NativeViewerEnvironment = { origin: "https://viewer.test", pathname: "/walkthroughs/walk", secureContext: true,
    descriptor: () => descriptor, visible: () => visible, id: () => `id-${++ids}`, send: text => sent.push(JSON.parse(text)),
    listen: callback => { listener = callback; return () => { listener = () => {}; }; }, repeat: callback => { tick = callback; return () => { tick = () => {}; }; }, ...overrides };
  const engine = new IndoorTrackingEngine("web", { allowConditionalProviders: true, allowReceiptTimedProviderPoses: true });
  const provider = createNativeViewerProvider({ scope: { ownerId: "owner", walkthroughId: "walk" }, webSessionId: "web", nowSessionMs: () => now,
    canReceive: () => active, environment: env, onEvent: event => { events.push(event); engine.accept(event); } });
  const packet = (extra: Record<string, unknown> = {}) => ({ ...sent[0], ...sent.at(-1), kind: "event", nativeSessionEpoch: "native-session", ...nativeProviderFixture(), ...extra });
  return { provider, sent, events, descriptor, engine, packet, tick: () => tick(), receive: (data: unknown, origin = env.origin) => listener(typeof data === "string" ? data : JSON.stringify(data), origin),
    now: (value: number) => { now = value; }, active: (value: boolean) => { active = value; }, visible: (value: boolean) => { visible = value; } };
}

describe("native viewer bridge (authored transport, no native qualification)", () => {
  it("keeps the native clock/envelope while the real engine receives a distinct receipt-only clock", async () => {
    const h = setup(); expect(await h.provider.start()).toBe(true); h.now(20); h.receive(h.packet());
    expect(h.events).toHaveLength(1);
    expect(h.events[0].clock).toMatchObject({ id: "native-viewer-web-receipt", value: 20, mappedSessionMs: null, mappingErrorMs: null });
    expect(h.events[0].nativeViewer.sourceEvent?.clock).toMatchObject({ id: "arcore-js-receipt", value: 7 });
    expect(h.events[0].nativeViewer.diagnostic?.raw).toMatchObject({ sourceTimestampNs: "1000000001", clockMapping: null });
    expect(h.events[0]).toMatchObject({ kind: "provider-pose", pose: { qualification: "conditional", frameEpoch: h.sent[0].requestId } });
    expect(h.engine.snapshot(20).availableProviderIds).toContain("android-arcore-conditional");
    expect(h.engine.snapshot(20).registrationProgress).toBe("needs-first-fix");
    expect(h.engine.snapshot(20).localPose).toBeNull(); expect(h.engine.snapshot(20).lastConfirmedFix).toBeNull(); h.provider.dispose();
  });
  it.each(["ownerId", "walkthroughId", "navigationNonce", "requestId", "webSessionId", "pullId", "pullSequence"])("rejects a stale/mismatched %s", async key => {
    const h = setup(); await h.provider.start(); h.receive(h.packet({ [key]: "foreign" })); expect(h.events).toHaveLength(0); h.provider.dispose();
  });
  it("rejects a foreign origin, oversized packet, privileged event, or claimed qualification", async () => {
    const h = setup(); await h.provider.start(); h.receive(h.packet(), "https://foreign.test"); h.receive("x".repeat(32769));
    h.receive(h.packet({ nativeEvent: { ...nativeProviderFixture().nativeEvent, kind: "confirm-location" } }));
    const claimed = nativeProviderFixture(); if (claimed.nativeEvent.kind !== "provider-pose") throw new Error("fixture");
    h.receive(h.packet({ nativeEvent: { ...claimed.nativeEvent, pose: { ...claimed.nativeEvent.pose, qualification: "qualified" } } }));
    expect(h.events).toHaveLength(0); h.provider.dispose();
  });
  it("requires a new web pull and drops replayed native timestamps/ordinals", async () => {
    const h = setup(); await h.provider.start(); h.receive(h.packet()); h.receive(h.packet()); expect(h.events).toHaveLength(1);
    h.now(30); h.tick(); h.receive(h.packet()); expect(h.engine.snapshot(30).localPose).toBeNull();
    expect(h.events.some(event => event.kind === "signal-status" && event.reason === "native-viewer-source-replayed")).toBe(true); h.provider.dispose();
  });
  it("retains the explicit engineering pull-expiry bound without claiming source acquisition age", async () => {
    const h = setup(); await h.provider.start(); const old = h.packet(); h.now(10+NATIVE_VIEWER_PULL_MS+1); h.receive(old);
    expect(h.events).toHaveLength(0); h.tick(); h.receive(old); expect(h.events.every(event => event.kind !== "provider-pose")).toBe(true); h.provider.dispose();
  });
  it.each(["inactive", "hidden", "navigation"])("retires the live pose on %s and never silently restores it", async reason => {
    const h = setup(); await h.provider.start(); h.receive(h.packet()); const old = h.packet();
    if (reason === "inactive") h.active(false); else if (reason === "hidden") h.visible(false); else h.descriptor.navigationNonce = "new-navigation";
    h.tick(); expect(h.provider.isRunning()).toBe(false); expect(h.engine.snapshot(10).localPose).toBeNull();
    h.receive(old); expect(h.engine.snapshot(10).localPose).toBeNull(); h.provider.dispose();
  });
  it("retires native session changes and stale stopped/disposed callbacks", async () => {
    const h = setup(); await h.provider.start(); h.receive(h.packet()); h.now(30); h.tick(); h.receive(h.packet({ nativeSessionEpoch: "new-native" }));
    expect(h.provider.isRunning()).toBe(false); expect(h.engine.snapshot(30).localPose).toBeNull(); const n=h.events.length;
    h.provider.dispose(); h.receive(h.packet()); expect(h.events).toHaveLength(n);
  });
  it.each([{ secureContext: false }, { origin: "http://viewer.test" }, { pathname: "/shared/public" }, { descriptor: () => null }])("does not start outside the current secure editable descriptor", async env => {
    const h=setup(env); expect(h.provider.available()).toBe(false); expect(await h.provider.start()).toBe(false); expect(h.sent).toHaveLength(0); h.provider.dispose();
  });
});
