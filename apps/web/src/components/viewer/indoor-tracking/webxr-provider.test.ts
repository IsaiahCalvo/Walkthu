import { describe, expect, it, vi } from "vitest";
import { createWebXRProvider, type WebXRFrame, type WebXRGraphics, type WebXRProviderEnvironment,
  type WebXRProviderEvent, type WebXRReferenceSpace, type WebXRSession } from "./webxr-provider";

class Session extends EventTarget implements WebXRSession {
  reference = new EventTarget() as WebXRReferenceSpace;
  callbacks = new Map<number, (time: number, frame: WebXRFrame) => void>();
  next = 0;
  visibilityState = "visible";
  domOverlayState: { type: string } | null = { type: "screen" };
  requestReferenceSpace = vi.fn(async () => this.reference);
  updateRenderState = vi.fn();
  cancelAnimationFrame = vi.fn((id: number) => { this.callbacks.delete(id); });
  end = vi.fn(async () => { this.dispatchEvent(new Event("end")); });
  requestAnimationFrame(callback: (time: number, frame: WebXRFrame) => void) {
    this.callbacks.set(++this.next, callback);
    return this.next;
  }
  frame(time = 1020, position: { x: number; y: number; z: number } | null = { x: 2, y: 1.7, z: -3 },
    emulatedPosition = false, prediction: number | undefined = time) {
    const [id, callback] = this.callbacks.entries().next().value!;
    this.callbacks.delete(id);
    callback(time, { predictedDisplayTime: prediction,
      getViewerPose: () => position ? { emulatedPosition, transform: { position } } : null });
  }
}

function harness(extra: { origin?: number; overlay?: boolean } = {}) {
  const session = new Session();
  const loseContext = vi.fn();
  const gl = { makeXRCompatible: vi.fn(async () => {}), getExtension: vi.fn(() => ({ loseContext })),
    bindFramebuffer: vi.fn(), clearColor: vi.fn(), clear: vi.fn(), FRAMEBUFFER: 36160,
    COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256 } as unknown as WebXRGraphics["gl"];
  const canvas = new EventTarget() as HTMLCanvasElement;
  const requestSession = vi.fn(async () => session);
  const isSessionSupported = vi.fn(async () => true);
  const createLayer = vi.fn(() => ({ framebuffer: null }));
  const env: WebXRProviderEnvironment = { secureContext: true, xr: { requestSession, isSessionSupported },
    performanceNow: () => 1010, userGestureActive: () => true,
    createGraphics: () => ({ gl, canvas }), createLayer };
  const events: WebXRProviderEvent[] = [];
  const overlayRoot = extra.overlay ? {} as HTMLElement : undefined;
  const provider = createWebXRProvider({ onEvent: (event) => events.push(event), nowSessionMs: () => 10,
    timeOriginPerformanceMs: extra.origin, overlayRoot, environment: env });
  const poses = () => events.filter((event) => event.kind === "provider-pose");
  return { provider, session, gl, canvas, env, events, poses, requestSession, isSessionSupported,
    createLayer, loseContext, overlayRoot };
}

describe("optional WebXR browser provider lifecycle (fake browser, no physical qualification)", () => {
  it("requests consent in the gesture before any async capability probe", async () => {
    const h = harness({ overlay: true });
    const start = h.provider.start();
    expect(h.requestSession).toHaveBeenCalledWith("immersive-ar", {
      requiredFeatures: ["local-floor"], optionalFeatures: ["dom-overlay"], domOverlay: { root: h.overlayRoot },
    });
    expect(h.isSessionSupported).not.toHaveBeenCalled();
    expect(await start).toBe(true);
    expect(h.gl.makeXRCompatible).toHaveBeenCalledOnce();
    expect(h.createLayer).toHaveBeenCalledWith(h.session, h.gl);
    expect(h.session.requestReferenceSpace).toHaveBeenCalledWith("local-floor");
    expect(h.session.updateRenderState).toHaveBeenCalledWith({ baseLayer: { framebuffer: null } });
    await h.provider.stop();
  });

  it("preserves metric axes, raw prediction/receipt clocks and conditional evidence", async () => {
    const h = harness({ origin: 1000, overlay: true });
    await h.provider.start();
    h.session.frame();
    const event = h.poses()[0];
    expect(event.pose).toMatchObject({ xM: 2, yM: 3, upM: 1.7, horizontalHandedness: "right-handed-up",
      tracking: "tracking", qualification: "conditional", reportedErrorM: null, nativeBuildId: null,
      physicalFloorId: null, providerVersion: "walkthu-webxr-provider-v1" });
    expect(event.clock).toEqual({ id: "browser-performance-predicted-display", epoch: expect.stringMatching(/^webxr-session-.+:1$/), value: 1020,
      unit: "ms", semantics: "prediction", mappedSessionMs: 20, mappingErrorMs: 0 });
    expect(event.receivedSessionMs).toBe(10);
    expect(event.webXR).toEqual({ providerInstanceId: expect.any(String), rawClock: "browser-performance-time-origin",
      predictedDisplayTimeMs: 1020, receiptPerformanceMs: 1010,
      animationFrameCallbackTimeMs: 1020,
      sessionSequence: 1, frameSequence: 1, referenceSpace: "local-floor", referenceEpoch: 0, domOverlayType: "screen" });
    expect(h.gl.clearColor).toHaveBeenCalledWith(0, 0, 0, 0);
    expect(h.gl.clear).toHaveBeenCalledWith(16640);
    await h.provider.stop();
  });

  it("does not invent a mapped clock without an explicit session origin", async () => {
    const h = harness(); await h.provider.start(); h.session.frame();
    expect(h.poses()[0].clock).toMatchObject({ semantics: "prediction", mappedSessionMs: null, mappingErrorMs: null });
    await h.provider.stop();
  });

  it("keeps callback time separate from prediction and preserves unknown source time", async () => {
    const h = harness({ origin: 1000 }); await h.provider.start();
    h.session.frame(1010, { x: 1, y: 2, z: 3 }, false, 1030);
    expect(h.poses()[0].clock).toMatchObject({ value: 1030, mappedSessionMs: 30, semantics: "prediction" });
    expect(h.poses()[0].webXR.animationFrameCallbackTimeMs).toBe(1010);
    h.session.frame(1040, { x: 1, y: 2, z: 3 }, false, NaN);
    expect(h.poses().at(-1)?.clock).toMatchObject({ value: 1010, mappedSessionMs: null, mappingErrorMs: null, semantics: "receipt-only" });
    expect(h.poses().at(-1)?.pose.tracking).toBe("tracking");
    expect(h.events.at(-1)).toMatchObject({ status: "available", reason: "webxr-conditional-receipt-pose-source-time-unknown" });
    await h.provider.stop();
  });

  it("keeps null/nonfinite poses lost and emulated positions limited", async () => {
    const h = harness(); await h.provider.start();
    h.session.frame(1020, null);
    expect(h.poses()).toHaveLength(0);
    h.session.frame(1040);
    h.session.frame(1060, null);
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    h.session.frame(1080, { x: NaN, y: 1, z: 2 });
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    h.session.frame(1100, { x: 2, y: 1, z: -3 }, true);
    expect(h.poses().at(-1)?.pose.tracking).toBe("limited");
    expect(h.events.at(-1)).toMatchObject({ status: "unknown", reason: "webxr-position-emulated" });
    await h.provider.stop();
  });

  it("invalidates old registration on a reference-space reset and changes the epoch", async () => {
    const h = harness(); await h.provider.start(); h.session.frame();
    (h.session.reference as EventTarget).dispatchEvent(new Event("reset"));
    const firstEpoch = h.poses()[0].pose.frameEpoch;
    expect(h.poses().at(-1)?.pose).toMatchObject({ frameEpoch: firstEpoch, tracking: "lost" });
    h.session.frame(1040);
    expect(h.poses().at(-1)?.pose).toMatchObject({ frameEpoch: firstEpoch.replace(/:0$/, ":1"), tracking: "tracking" });
    expect(h.poses().at(-1)?.webXR.referenceEpoch).toBe(1);
    await h.provider.stop();
  });

  it("does not let a subscriber mutate retained pose state", async () => {
    const h = harness(); await h.provider.start(); h.session.frame();
    h.poses()[0].pose.xM = 999;
    h.poses()[0].pose.correlationGroups = ["mutated"];
    h.session.frame(1040, null);
    expect(h.poses().at(-1)?.pose.xM).toBe(2);
    expect(h.poses().at(-1)?.pose.correlationGroups).toEqual(["browser-xr-runtime-pose"]);
    await h.provider.stop();
  });

  it("stops on hidden session and recovers only with a new browser pose", async () => {
    const h = harness(); await h.provider.start(); h.session.frame();
    h.session.visibilityState = "hidden";
    h.session.dispatchEvent(new Event("visibilitychange"));
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    h.session.frame(1040);
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    h.session.visibilityState = "visible"; h.session.frame(1060);
    expect(h.poses().at(-1)?.pose.tracking).toBe("tracking");
    await h.provider.stop();
  });

  it("cleans RAF, session, listeners and GL exactly once on explicit stop", async () => {
    const h = harness(); await h.provider.start(); h.session.frame();
    await h.provider.stop(); await h.provider.stop();
    expect(h.provider.isRunning()).toBe(false);
    expect(h.session.callbacks.size).toBe(0);
    expect(h.session.cancelAnimationFrame).toHaveBeenCalledOnce();
    expect(h.session.end).toHaveBeenCalledOnce();
    expect(h.loseContext).toHaveBeenCalledOnce();
    const count = h.events.length;
    h.session.dispatchEvent(new Event("end"));
    (h.session.reference as EventTarget).dispatchEvent(new Event("reset"));
    expect(h.events).toHaveLength(count);
  });

  it("cleans resources when the browser ends the session", async () => {
    const h = harness(); await h.provider.start(); h.session.frame();
    h.session.dispatchEvent(new Event("end"));
    expect(h.provider.isRunning()).toBe(false);
    expect(h.loseContext).toHaveBeenCalledOnce();
    expect(h.session.end).not.toHaveBeenCalled();
    expect(h.events.at(-1)).toMatchObject({ status: "unknown", reason: "webxr-session-ended" });
  });

  it("fails closed when requested DOM overlay is unavailable", async () => {
    const h = harness({ overlay: true }); h.session.domOverlayState = null;
    expect(await h.provider.start()).toBe(false);
    expect(h.session.end).toHaveBeenCalledOnce();
    expect(h.events.at(-1)).toMatchObject({ status: "unsupported", reason: "webxr-dom-overlay-unavailable" });
    expect(h.createLayer).not.toHaveBeenCalled();
  });

  it("reports unsupported or denied without requesting a session", async () => {
    for (const change of ["insecure", "no-api", "no-gesture"] as const) {
      const h = harness();
      if (change === "insecure") h.env.secureContext = false;
      if (change === "no-api") h.env.xr = undefined;
      if (change === "no-gesture") h.env.userGestureActive = () => false;
      expect(await h.provider.start()).toBe(false);
      expect(h.requestSession).not.toHaveBeenCalled();
      expect(h.events.at(-1)).toMatchObject({ status: change === "no-gesture" ? "denied" : "unsupported" });
    }
  });

  it("runs support preflight separately and retains rejected capability states", async () => {
    const h = harness(); h.isSessionSupported.mockResolvedValue(false);
    expect(await h.provider.probe()).toBe(false);
    expect(h.events.at(-1)).toMatchObject({ status: "unsupported", reason: "webxr-immersive-ar-unsupported" });
    h.isSessionSupported.mockRejectedValue(new DOMException("permission", "SecurityError"));
    expect(await h.provider.probe()).toBe(false);
    expect(h.events.at(-1)).toMatchObject({ status: "denied", reason: "webxr-SecurityError" });
  });

  it("cleans a session that resolves after cancellation without scheduling a frame", async () => {
    const h = harness(); let resolve!: (value: Session) => void;
    h.requestSession.mockImplementation(() => new Promise<Session>((done) => { resolve = done; }));
    const start = h.provider.start();
    expect(await h.provider.start()).toBe(false);
    await h.provider.stop(); resolve(h.session);
    expect(await start).toBe(false);
    expect(h.session.end).toHaveBeenCalledOnce();
    expect(h.session.callbacks.size).toBe(0);
    expect(h.provider.isRunning()).toBe(false);
  });

  it("keeps receipt loss watermarks distinct from future predicted pose time and instance restarts", async () => {
    const h = harness({ origin: 1000 }); await h.provider.start(); h.session.frame(1010, undefined, false, 1040);
    const prediction = h.poses()[0];
    await h.provider.stop();
    const loss = h.poses().at(-1)!;
    expect(prediction.clock.value).toBe(1040);
    expect(loss.clock.value).toBe(1010);
    expect(loss.clock.id).not.toBe(prediction.clock.id);
    const j = harness(); await j.provider.start(); j.session.frame();
    expect(j.poses()[0].eventId).not.toBe(prediction.eventId);
    expect(j.poses()[0].pose.frameEpoch).not.toBe(prediction.pose.frameEpoch);
    await j.provider.stop();
    const k = harness(); await k.provider.start(); k.session.frame(1010, undefined, false, NaN);
    const receiptPose = k.poses()[0]; await k.provider.stop();
    expect(k.poses().at(-1)?.clock.value).toBe(receiptPose.clock.value);
    expect(k.poses().at(-1)?.clock.id).not.toBe(receiptPose.clock.id);
  });

  it("does not end or dispose twice when initialization rejects after stop", async () => {
    const h = harness(); let reject!: (error: Error) => void;
    vi.mocked(h.gl.makeXRCompatible).mockImplementation(() => new Promise<void>((_, fail) => { reject = fail; }));
    const start = h.provider.start();
    await vi.waitFor(() => expect(h.gl.makeXRCompatible).toHaveBeenCalledOnce());
    await h.provider.stop(); reject(new Error("initialization ended"));
    expect(await start).toBe(false);
    expect(h.session.end).toHaveBeenCalledOnce();
    expect(h.loseContext).toHaveBeenCalledOnce();
    expect(h.provider.isRunning()).toBe(false);
  });

  it("ends failed GL initialization and context loss without leaving an active session", async () => {
    const h = harness(); vi.mocked(h.gl.makeXRCompatible).mockRejectedValue(new Error("lost"));
    expect(await h.provider.start()).toBe(false);
    expect(h.session.end).toHaveBeenCalledOnce();
    expect(h.loseContext).toHaveBeenCalledOnce();
    expect(h.events.some((event) => event.kind === "signal-status" && event.status === "failed")).toBe(true);
    const j = harness(); await j.provider.start(); j.session.frame();
    j.canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(j.provider.isRunning()).toBe(false);
    expect(j.loseContext).toHaveBeenCalledOnce();
    expect(j.session.end).toHaveBeenCalledOnce();
  });

  it("retains unknown rather than emitting nonfinite source time", async () => {
    const h = harness(); await h.provider.start(); h.session.frame(); h.session.frame(NaN);
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    expect(h.poses().at(-1)?.clock).toMatchObject({ semantics: "receipt-only", value: 1010 });
    expect(JSON.stringify(h.events)).not.toContain("NaN");
    await h.provider.stop();
  });
});
