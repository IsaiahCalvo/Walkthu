import { IndoorTrackingEngine } from "@walkthrough/shared";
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
    this.rawFrame({ predictedDisplayTime: prediction,
      getViewerPose: () => position ? { emulatedPosition, transform: { position } } : null }, time);
  }
  rawFrame(frame: WebXRFrame, time = 1020) {
    const [id, callback] = this.callbacks.entries().next().value!;
    this.callbacks.delete(id);
    callback(time, frame);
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


  it.each([undefined, null, 0, 1, "false", "true", {}, []])(
    "does not authorize an initially malformed emulatedPosition %j", async (emulatedPosition) => {
      const h = harness(); await h.provider.start();
      h.session.rawFrame({ predictedDisplayTime: 1040, getViewerPose: () => ({
        emulatedPosition, transform: { position: { x: 2, y: 1.7, z: -3 } },
      }) } as unknown as WebXRFrame);
      expect(h.poses()).toHaveLength(0);
      expect(h.events.at(-1)).toMatchObject({ status: "unknown", reason: "webxr-position-emulation-unknown",
        webXR: { frameSequence: 1, animationFrameCallbackTimeMs: 1020, predictedDisplayTimeMs: 1040 } });
      expect(h.provider.isRunning()).toBe(true);
      await h.provider.stop();
    },
  );

  it.each([undefined, null, 0, "false", {}])(
    "retires a prior valid pose when emulatedPosition becomes %j", async (emulatedPosition) => {
      const h = harness({ origin: 1000 }); await h.provider.start(); h.session.frame();
      const valid = h.poses()[0];
      const malformed = { predictedDisplayTime: 1060, getViewerPose: () => ({
        emulatedPosition, transform: { position: { x: 999, y: 999, z: 999 } },
      }) } as unknown as WebXRFrame;
      h.session.rawFrame(malformed, 1040);
      expect(h.poses()).toHaveLength(2);
      expect(h.poses()[1].pose).toMatchObject({ tracking: "lost", xM: valid.pose.xM,
        frameEpoch: valid.pose.frameEpoch, reportedErrorM: null });
      expect(h.poses()[1].clock).toMatchObject({ value: null, semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null });
      expect(h.poses()[1].webXR).toMatchObject({ frameSequence: 2, animationFrameCallbackTimeMs: 1040,
        predictedDisplayTimeMs: 1060, referenceEpoch: 0 });
      h.session.rawFrame(malformed, 1060);
      expect(h.poses()).toHaveLength(2); // No repeated emission of retired coordinates.
      h.session.frame(1080, { x: 4, y: 2, z: -5 });
      expect(h.poses()).toHaveLength(3);
      expect(h.poses().at(-1)?.pose).toMatchObject({ tracking: "tracking", xM: 4, yM: 5,
        qualification: "conditional", reportedErrorM: null });
      await h.provider.stop();
    },
  );

  it.each([undefined, null, 0, true, "", "VISIBLE", "unknown", {}])(
    "does not authorize initially unknown or malformed visibility %j", async (visibility) => {
      const h = harness();
      Object.assign(h.session, { visibilityState: visibility });
      await h.provider.start(); h.session.frame();
      expect(h.poses()).toHaveLength(0);
      expect(h.events.at(-1)).toMatchObject({ status: "unknown", reason: "webxr-session-visibility-unknown" });
      h.session.visibilityState = "visible";
      h.session.dispatchEvent(new Event("visibilitychange"));
      expect(h.poses()).toHaveLength(0); // A visibility event cannot restore a pose.
      h.session.frame(1040);
      expect(h.poses().at(-1)?.pose.tracking).toBe("tracking");
      await h.provider.stop();
    },
  );

  it.each([undefined, "unknown", false])(
    "invalidates immediately on visibilitychange to %j and waits for fresh pose", async (visibility) => {
      const h = harness(); await h.provider.start(); h.session.frame();
      Object.assign(h.session, { visibilityState: visibility });
      h.session.dispatchEvent(new Event("visibilitychange"));
      expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
      expect(h.events.at(-1)).toMatchObject({ status: "unknown", reason: "webxr-session-visibility-unknown" });
      h.session.frame(1040);
      expect(h.poses()).toHaveLength(2);
      h.session.visibilityState = "visible";
      h.session.dispatchEvent(new Event("visibilitychange"));
      expect(h.poses()).toHaveLength(2);
      h.session.frame(1060, null);
      expect(h.poses()).toHaveLength(2);
      h.session.frame(1080);
      expect(h.poses().at(-1)?.pose.tracking).toBe("tracking");
      await h.provider.stop();
    },
  );

  it("checks visibility on every frame even when no change event is delivered", async () => {
    const h = harness(); await h.provider.start(); h.session.frame();
    Object.assign(h.session, { visibilityState: undefined });
    h.session.frame(1040);
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    expect(h.events.at(-1)).toMatchObject({ status: "unknown", reason: "webxr-session-visibility-unknown" });
    await h.provider.stop();
  });

  it("retains valid visible-blurred poses and the explicit emulated-position limitation", async () => {
    const h = harness(); h.session.visibilityState = "visible-blurred";
    await h.provider.start(); h.session.frame();
    expect(h.poses().at(-1)?.pose).toMatchObject({ tracking: "tracking", qualification: "conditional", reportedErrorM: null });
    h.session.frame(1040, undefined, true);
    expect(h.poses().at(-1)?.pose.tracking).toBe("limited");
    expect(h.events.at(-1)).toMatchObject({ status: "unknown", reason: "webxr-position-emulated" });
    await h.provider.stop();
  });


  it.each([[1020, undefined], [1000, undefined], [1020, true], [1000, true]] as const)(
    "invalidates the actual engine at prediction %j and emulation %j", async (prediction, emulatedPosition) => {
    const h = harness({ origin: 1000 });
    const engine = new IndoorTrackingEngine("authored-webxr-quality", {
      allowConditionalProviders: true, allowPredictedProviderPoses: true, allowReceiptTimedProviderPoses: true,
    });
    expect(engine.accept({ eventId: "authored-current-fix", receivedSessionMs: 10,
      clock: { id: "authored-fix-clock", epoch: "one", value: 10, unit: "ms", semantics: "acquisition",
        mappedSessionMs: 10, mappingErrorMs: 0 },
      kind: "confirm-location", physicalFloorId: "authored-floor",
      page: { documentId: "authored-document", assetId: "authored-asset", pageIndex: 0, xPct: 0.5, yPct: 0.5,
        width: 1000, height: 500 },
    }).accepted).toBe(true);
    await h.provider.start(); h.session.frame();
    const first = h.poses()[0];
    expect(engine.accept(first).accepted).toBe(true);
    expect(engine.snapshot(20).localPose).not.toBeNull();
    h.session.rawFrame({ predictedDisplayTime: prediction, getViewerPose: () => ({
      emulatedPosition, transform: { position: { x: 999, y: 999, z: 999 } },
    }) } as unknown as WebXRFrame, 1040);
    const loss = h.poses()[1];
    expect(loss.pose.tracking).toBe("lost");
    expect(engine.accept(loss).accepted).toBe(true);
    expect(engine.snapshot(20).localPose).toBeNull();
    if (emulatedPosition === true) {
      const limited = h.poses().at(-1)!;
      expect(limited.pose.tracking).toBe("limited");
      expect(engine.accept(limited).accepted).toBe(false);
      expect(engine.snapshot(20).localPose).toBeNull();
    }
    expect(loss.webXR).toMatchObject({ predictedDisplayTimeMs: prediction, receiptPerformanceMs: 1010,
      animationFrameCallbackTimeMs: 1040, frameSequence: 2 });
    // A fresh pose followed by a second loss at the same receipt clock also retires.
    h.session.frame(1060);
    expect(engine.accept(h.poses().at(-1)!).accepted).toBe(true);
    expect(engine.snapshot(60).localPose).not.toBeNull();
    Object.assign(h.session, { visibilityState: undefined });
    h.session.dispatchEvent(new Event("visibilitychange"));
    expect(engine.accept(h.poses().at(-1)!).accepted).toBe(true);
    expect(engine.snapshot(60).localPose).toBeNull();
    await h.provider.stop();
  });


  it("snapshots the validated emulation flag once and fails closed if the runtime getter throws", async () => {
    const h = harness(); await h.provider.start();
    const readFlag = vi.fn(() => true);
    h.session.rawFrame({ getViewerPose: () => ({
      get emulatedPosition() { return readFlag(); }, transform: { position: { x: 2, y: 1.7, z: -3 } },
    }) });
    expect(readFlag).toHaveBeenCalledOnce();
    expect(h.poses().at(-1)?.pose.tracking).toBe("limited");
    h.session.rawFrame({ getViewerPose: () => ({
      get emulatedPosition(): boolean { throw new Error("quality flag unavailable"); },
      transform: { position: { x: 999, y: 999, z: 999 } },
    }) }, 1040);
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    expect(h.events.some((event) => event.kind === "signal-status" && event.status === "failed")).toBe(true);
    expect(h.provider.isRunning()).toBe(false);
    expect(h.session.end).toHaveBeenCalledOnce();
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
    expect(loss.clock.value).toBeNull();
    expect(loss.clock.id).not.toBe(prediction.clock.id);
    const j = harness(); await j.provider.start(); j.session.frame();
    expect(j.poses()[0].eventId).not.toBe(prediction.eventId);
    expect(j.poses()[0].pose.frameEpoch).not.toBe(prediction.pose.frameEpoch);
    await j.provider.stop();
    const k = harness(); await k.provider.start(); k.session.frame(1010, undefined, false, NaN);
    const receiptPose = k.poses()[0]; await k.provider.stop();
    expect(receiptPose.clock.value).toBe(1010);
    expect(k.poses().at(-1)?.clock.value).toBeNull();
    expect(k.poses().at(-1)?.clock.id).not.toBe(receiptPose.clock.id);
  });


  it.each(["permission", "graphics", "reference"] as const)(
    "settles a cancelled %s start before native resolution and permits immediate restart", async (stage) => {
      const h = harness(); const newer = new Session();
      let resolve!: (value: Session | WebXRReferenceSpace | undefined) => void;
      let reject!: (error: Error) => void;
      const pending = new Promise<Session | WebXRReferenceSpace | undefined>((yes, no) => { resolve = yes; reject = no; });
      if (stage === "permission") h.requestSession.mockImplementationOnce(() => pending as Promise<Session>);
      if (stage === "graphics") vi.mocked(h.gl.makeXRCompatible).mockImplementationOnce(() => pending as Promise<void>);
      if (stage === "reference") h.session.requestReferenceSpace.mockImplementationOnce(() => pending as Promise<WebXRReferenceSpace>);
      if (stage !== "permission") h.requestSession.mockResolvedValueOnce(h.session);
      h.requestSession.mockResolvedValue(newer);
      const oldStart = h.provider.start();
      expect(h.requestSession).toHaveBeenCalledOnce(); // Still inside the user gesture.
      if (stage !== "permission") await vi.waitFor(() => expect(h.gl.makeXRCompatible).toHaveBeenCalledOnce());
      if (stage === "reference") await vi.waitFor(() => expect(h.session.requestReferenceSpace).toHaveBeenCalledOnce());
      await h.provider.stop();
      expect(await oldStart).toBe(false); // Native promise deliberately remains unresolved.
      expect(await h.provider.start()).toBe(true);
      newer.frame();
      const eventCount = h.events.length;
      const latest = h.poses().at(-1)!;
      expect(latest.webXR.sessionSequence).toBe(2);
      // A late old failure cannot overwrite the new status, dispose its resources or clear admission.
      reject(new Error("old platform request rejected"));
      await Promise.resolve(); await Promise.resolve();
      expect(h.events).toHaveLength(eventCount);
      expect(h.provider.isRunning()).toBe(true);
      expect(newer.end).not.toHaveBeenCalled();
      expect(await h.provider.start()).toBe(false);
      await h.provider.stop();
      expect(newer.end).toHaveBeenCalledOnce();
      // Keep the unused resolver explicit: the control left the old platform promise pending until rejection.
      expect(resolve).toBeTypeOf("function");
    },
  );

  it.each(["permission", "graphics", "reference"] as const)(
    "retires late %s success without touching a newer pending start", async (stage) => {
      const h = harness(); const newer = new Session();
      let resolveOld!: (value: Session | WebXRReferenceSpace | undefined) => void;
      const oldPending = new Promise<Session | WebXRReferenceSpace | undefined>((done) => { resolveOld = done; });
      let resolveNew!: (value: Session) => void;
      const newPending = new Promise<Session>((done) => { resolveNew = done; });
      if (stage === "permission") h.requestSession.mockImplementationOnce(() => oldPending as Promise<Session>);
      if (stage === "graphics") vi.mocked(h.gl.makeXRCompatible).mockImplementationOnce(() => oldPending as Promise<void>);
      if (stage === "reference") h.session.requestReferenceSpace.mockImplementationOnce(() => oldPending as Promise<WebXRReferenceSpace>);
      const oldStart = h.provider.start();
      if (stage !== "permission") await vi.waitFor(() => expect(h.gl.makeXRCompatible).toHaveBeenCalledOnce());
      if (stage === "reference") await vi.waitFor(() => expect(h.session.requestReferenceSpace).toHaveBeenCalledOnce());
      await h.provider.stop(); expect(await oldStart).toBe(false);
      h.requestSession.mockImplementationOnce(() => newPending);
      const newStart = h.provider.start(); const eventCount = h.events.length;
      resolveOld(stage === "permission" ? h.session : stage === "reference" ? h.session.reference : undefined);
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      expect(h.events).toHaveLength(eventCount);
      expect(h.session.end).toHaveBeenCalledOnce();
      expect(h.session.callbacks.size).toBe(0);
      expect(await h.provider.start()).toBe(false); // Old finally must not clear the new pending owner.
      resolveNew(newer); expect(await newStart).toBe(true);
      newer.frame();
      expect(h.poses().at(-1)?.webXR.sessionSequence).toBe(2);
      expect(h.provider.isRunning()).toBe(true);
      await h.provider.stop();
      expect(newer.end).toHaveBeenCalledOnce();
      expect(h.session.end).toHaveBeenCalledOnce();
    },
  );

  it("settles start on browser session end while graphics initialization remains unresolved", async () => {
    const h = harness();
    vi.mocked(h.gl.makeXRCompatible).mockImplementationOnce(() => new Promise<void>(() => {}));
    const start = h.provider.start();
    await vi.waitFor(() => expect(h.gl.makeXRCompatible).toHaveBeenCalledOnce());
    h.session.dispatchEvent(new Event("end"));
    expect(await start).toBe(false);
    expect(h.provider.isRunning()).toBe(false);
    expect(h.session.end).not.toHaveBeenCalled();
    expect(h.loseContext).toHaveBeenCalledOnce();
  });

  it("settles cancelled start even when platform session.end cleanup remains unresolved", async () => {
    const h = harness(); let finishEnd!: () => void;
    h.session.end.mockImplementationOnce(() => new Promise<void>((done) => { finishEnd = done; }));
    vi.mocked(h.gl.makeXRCompatible).mockImplementationOnce(() => new Promise<void>(() => {}));
    const start = h.provider.start();
    await vi.waitFor(() => expect(h.gl.makeXRCompatible).toHaveBeenCalledOnce());
    const stop = h.provider.stop();
    expect(await start).toBe(false);
    expect(h.provider.isRunning()).toBe(false);
    expect(h.session.end).toHaveBeenCalledOnce();
    const newer = new Session(); h.requestSession.mockResolvedValue(newer);
    expect(await h.provider.start()).toBe(true);
    finishEnd(); await stop;
    expect(h.provider.isRunning()).toBe(true);
    expect(newer.end).not.toHaveBeenCalled();
    await h.provider.stop();
    expect(newer.end).toHaveBeenCalledOnce();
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
    const h = harness(); await h.provider.start(); h.session.frame(); h.session.frame(NaN, undefined, false, 1060);
    expect(h.poses().at(-1)?.pose.tracking).toBe("lost");
    expect(h.poses().at(-1)?.clock).toMatchObject({ semantics: "receipt-only", value: null });
    expect(h.poses().at(-1)?.webXR).toMatchObject({ predictedDisplayTimeMs: 1060, animationFrameCallbackTimeMs: null });
    expect(h.events.at(-1)?.webXR).toMatchObject({ predictedDisplayTimeMs: 1060, animationFrameCallbackTimeMs: null });
    expect(JSON.stringify(h.events)).not.toContain("NaN");
    await h.provider.stop();
  });
});
