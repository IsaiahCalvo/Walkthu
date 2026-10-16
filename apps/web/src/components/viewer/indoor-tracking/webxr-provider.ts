import type { IndoorEnvelope, IndoorPose, IndoorTrackingEvent } from "@walkthrough/shared";

/** Structural subset avoids requiring a native SDK or globally installed WebXR types. */
export interface WebXRReferenceSpace {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}
export interface WebXRFrame {
  /** Not exposed by every browser implementing an older WebXR revision. */
  predictedDisplayTime?: number;
  getViewerPose(space: WebXRReferenceSpace): {
    emulatedPosition: boolean;
    transform: { position: { x: number; y: number; z: number } };
  } | null;
}
export interface WebXRSession {
  /** Required by WebXR; optional here to represent incomplete runtime implementations. */
  visibilityState?: string;
  domOverlayState?: { type: string } | null;
  requestReferenceSpace(type: "local-floor"): Promise<WebXRReferenceSpace>;
  requestAnimationFrame(callback: (time: number, frame: WebXRFrame) => void): number;
  cancelAnimationFrame(id: number): void;
  updateRenderState(state: { baseLayer: { framebuffer: WebGLFramebuffer | null } }): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  end(): Promise<void>;
}
export interface WebXRSystem {
  isSessionSupported(mode: "immersive-ar"): Promise<boolean>;
  requestSession(mode: "immersive-ar", options: {
    requiredFeatures: string[]; optionalFeatures?: string[]; domOverlay?: { root: Element };
  }): Promise<WebXRSession>;
}
export interface WebXRGraphics {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext & { makeXRCompatible(): Promise<void> };
}
export type WebXRProviderEnvironment = {
  secureContext: boolean;
  xr?: WebXRSystem;
  userGestureActive?: () => boolean;
  performanceNow: () => number;
  createGraphics: () => WebXRGraphics | null;
  createLayer: (session: WebXRSession, gl: WebXRGraphics["gl"]) => { framebuffer: WebGLFramebuffer | null };
};
export type WebXRMetadata = {
  providerInstanceId: string;
  rawClock: "browser-performance-time-origin";
  /** XRFrame prediction timestamp, never inferred from the rAF callback argument. */
  predictedDisplayTimeMs: number | null;
  animationFrameCallbackTimeMs: number | null;
  receiptPerformanceMs: number;
  sessionSequence: number;
  /** Adapter callback identity only; the browser exposes no native capture frame ID. */
  frameSequence: number | null;
  referenceSpace: "local-floor";
  referenceEpoch: number;
  domOverlayType: string | null;
};
export type WebXRProviderEvent = Extract<IndoorTrackingEvent,
  { kind: "provider-pose" } | { kind: "signal-status" }> & { webXR: WebXRMetadata };
export type WebXRProviderOptions = {
  onEvent: (event: WebXRProviderEvent) => void;
  nowSessionMs: () => number;
  /** The exact performance.now() origin captured when the engine session began. */
  timeOriginPerformanceMs?: number;
  overlayRoot?: HTMLElement;
  environment?: WebXRProviderEnvironment;
};

const PROVIDER = "browser-webxr-local-floor";
const VERSION = "walkthu-webxr-provider-v1";
const EVIDENCE = "https://www.w3.org/TR/webxr/";

function browserEnvironment(): WebXRProviderEnvironment {
  const browser = typeof window !== "undefined";
  const globals = globalThis as unknown as {
    XRWebGLLayer?: new (session: WebXRSession, gl: WebXRGraphics["gl"]) => { framebuffer: WebGLFramebuffer | null };
  };
  return {
    secureContext: browser && window.isSecureContext,
    xr: browser ? (navigator as unknown as { xr?: WebXRSystem }).xr : undefined,
    userGestureActive: browser && navigator.userActivation ? () => navigator.userActivation.isActive : undefined,
    performanceNow: () => performance.now(),
    createGraphics: () => {
      if (!browser) return null;
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl", { alpha: true, xrCompatible: true } as WebGLContextAttributes);
      if (!gl) return null;
      if (!("makeXRCompatible" in gl) || typeof gl.makeXRCompatible !== "function") {
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return null;
      }
      return { canvas, gl: gl as WebXRGraphics["gl"] };
    },
    createLayer: (session, gl) => {
      if (!globals.XRWebGLLayer) throw new Error("XRWebGLLayer unavailable");
      return new globals.XRWebGLLayer(session, gl);
    },
  };
}

/** Optional browser capability, conditional metric pose only; no phone accuracy qualification. */
export function createWebXRProvider(options: WebXRProviderOptions) {
  const env = options.environment ?? browserEnvironment();
  const instanceId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  let generation = 0;
  let sessionSequence = 0;
  let eventSequence = 0;
  type StartAttempt = { ticket: number; cancelled: boolean; cancel: () => void };
  let starting: StartAttempt | null = null;
  type Active = {
    session: WebXRSession; reference: WebXRReferenceSpace | null;
    graphics: WebXRGraphics | null; raf: number | null; frame: number;
    epoch: number; animationTime: number | null; lastPose: IndoorPose | null; disposed: boolean; endRequested: boolean;
    end: () => void; reset: () => void; visibility: () => void; cancelStart: () => void;
    contextLost: (event: Event) => void;
  };
  let active: Active | null = null;

  function envelope(record?: Active, prediction: number | null = null,
    receipt?: { performanceMs: number; sessionMs: number }): IndoorEnvelope & { webXR: WebXRMetadata } {
    const receiptPerformanceMs = receipt?.performanceMs ?? env.performanceNow();
    const receivedSessionMs = receipt?.sessionMs ?? options.nowSessionMs();
    const origin = options.timeOriginPerformanceMs;
    const mapped = prediction !== null && origin !== undefined && Number.isFinite(origin) ? prediction - origin : null;
    return {
      eventId: `${PROVIDER}:${instanceId}:${sessionSequence}:${++eventSequence}`,
      receivedSessionMs,
      clock: { id: prediction === null ? "browser-performance-receipt" : "browser-performance-predicted-display",
        epoch: `webxr-session-${instanceId}:${sessionSequence}`,
        value: prediction ?? receiptPerformanceMs, unit: "ms",
        semantics: prediction === null ? "receipt-only" : "prediction",
        mappedSessionMs: mapped !== null && mapped >= 0 ? mapped : null,
        // Zero is exact same-clock subtraction, never a pose prediction error bound.
        mappingErrorMs: mapped !== null && mapped >= 0 ? 0 : null },
      webXR: { providerInstanceId: instanceId, rawClock: "browser-performance-time-origin",
        predictedDisplayTimeMs: prediction, receiptPerformanceMs, sessionSequence,
        animationFrameCallbackTimeMs: record?.animationTime ?? null,
        frameSequence: record?.frame ?? null, referenceSpace: "local-floor", referenceEpoch: record?.epoch ?? 0,
        domOverlayType: record?.session.domOverlayState?.type ?? null },
    };
  }
  function status(state: "available" | "unknown" | "denied" | "failed" | "unsupported", reason: string, record?: Active,
    prediction: number | null = null) {
    const receipt = envelope(record);
    receipt.webXR.predictedDisplayTimeMs = prediction;
    options.onEvent({ ...receipt, kind: "signal-status", signal: "vio", status: state, reason });
  }
  function visibilityLossReason(session: WebXRSession): string | null {
    const visibility = session.visibilityState;
    if (visibility === "visible" || visibility === "visible-blurred") return null;
    return visibility === "hidden" ? "webxr-session-hidden" : "webxr-session-visibility-unknown";
  }
  function lost(record: Active, reason: string, prediction: number | null = null) {
    const previousPose = record.lastPose;
    // Retire continuity before notifying subscribers; recovery needs a new runtime pose.
    record.lastPose = null;
    if (previousPose) {
      const invalidation = envelope(record);
      // Loss is a current lifecycle fact, not a pose predicted for a future display.
      // Unknown ordering avoids rejecting invalidation on repeated/coarsened clocks;
      // the raw receipt and frame prediction remain available in metadata.
      invalidation.clock.id = "browser-performance-lifecycle-receipt";
      invalidation.clock.value = null;
      invalidation.webXR.predictedDisplayTimeMs = prediction;
      options.onEvent({ ...invalidation, kind: "provider-pose",
        pose: { ...previousPose, correlationGroups: [...previousPose.correlationGroups], tracking: "lost" } });
    }
    status("unknown", reason, record, prediction);
  }
  function dispose(record: Active) {
    if (record.disposed) return;
    record.disposed = true;
    record.cancelStart();
    if (record.raf !== null) {
      try { record.session.cancelAnimationFrame(record.raf); } catch { /* Session may have ended. */ }
    }
    record.raf = null;
    record.session.removeEventListener("end", record.end);
    record.session.removeEventListener("visibilitychange", record.visibility);
    record.reference?.removeEventListener("reset", record.reset);
    record.graphics?.canvas.removeEventListener("webglcontextlost", record.contextLost);
    try { record.graphics?.gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* Context already lost. */ }
    record.graphics = null;
    if (active === record) active = null;
  }
  function failed(error: unknown, record?: Active) {
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "Error";
    status(name === "NotAllowedError" || name === "SecurityError" ? "denied" :
      name === "NotSupportedError" ? "unsupported" : "failed", `webxr-${name}`, record);
  }
  async function endSession(record: Active) {
    dispose(record);
    if (record.endRequested) return;
    record.endRequested = true;
    try { await record.session.end(); } catch { /* A browser-ended session may reject end(). */ }
  }

  function schedule(record: Active) {
    record.raf = record.session.requestAnimationFrame((time, frame) => {
      record.raf = null;
      if (active !== record || record.disposed || !record.reference || !record.graphics) return;
      const receipt = { performanceMs: env.performanceNow(), sessionMs: options.nowSessionMs() };
      record.frame++;
      record.animationTime = Number.isFinite(time) ? time : null;
      try {
        const gl = record.graphics.gl;
        // The compositor needs a valid transparent layer even though no camera image is read.
        gl.bindFramebuffer(gl.FRAMEBUFFER, layerBySession.get(record)!.framebuffer);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const prediction = typeof frame.predictedDisplayTime === "number" && Number.isFinite(frame.predictedDisplayTime)
          ? frame.predictedDisplayTime : null;
        const visibilityLoss = visibilityLossReason(record.session);
        if (!Number.isFinite(time)) lost(record, "webxr-invalid-animation-callback-time", prediction);
        else if (visibilityLoss) lost(record, visibilityLoss, prediction);
        else {
          const view = frame.getViewerPose(record.reference);
          const p = view?.transform.position;
          const emulatedPosition = view?.emulatedPosition;
          if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) lost(record, "webxr-pose-unavailable", prediction);
          else if (typeof emulatedPosition !== "boolean") lost(record, "webxr-position-emulation-unknown", prediction);
          else {
            // A limited prediction may be rejected for repeated/backward target time.
            // Invalidate prior tracking independently before publishing that diagnostic.
            if (emulatedPosition && record.lastPose?.tracking === "tracking") {
              lost(record, "webxr-position-emulated", prediction);
            }
            const pose: IndoorPose = { providerId: PROVIDER,
              frameId: "webxr-local-floor-x-minus-z-up-y", frameEpoch: `${instanceId}:${sessionSequence}:${record.epoch}`,
              horizontalHandedness: "right-handed-up", xM: p.x, yM: -p.z, upM: p.y,
              reportedErrorM: null, tracking: emulatedPosition ? "limited" : "tracking",
              qualification: "conditional", qualificationEvidenceId: EVIDENCE, nativeBuildId: null,
              providerVersion: VERSION, correlationGroups: ["browser-xr-runtime-pose"], physicalFloorId: null };
            record.lastPose = { ...pose, correlationGroups: [...pose.correlationGroups] };
            const timed = envelope(record, prediction, receipt);
            options.onEvent({ ...timed, kind: "provider-pose", pose });
            status(emulatedPosition ? "unknown" : "available",
              emulatedPosition ? "webxr-position-emulated" : prediction === null ? "webxr-conditional-receipt-pose-source-time-unknown" :
                "webxr-conditional-local-floor-pose", record);
          }
        }
      } catch (error) {
        lost(record, "webxr-frame-failed");
        failed(error, record);
        void endSession(record);
      }
      if (active === record && !record.disposed) schedule(record);
    });
  }
  const layerBySession = new WeakMap<Active, { framebuffer: WebGLFramebuffer | null }>();

  return {
    /** Preflight separately; awaiting this inside a click before start() can lose activation. */
    async probe(): Promise<boolean> {
      if (active && !active.disposed) return true;
      if (!env.secureContext) { status("unsupported", "webxr-secure-context-required"); return false; }
      if (!env.xr) { status("unsupported", "webxr-api-unavailable"); return false; }
      try {
        const supported = await env.xr.isSessionSupported("immersive-ar");
        status(supported ? "unknown" : "unsupported", supported ? "webxr-gesture-start-required" : "webxr-immersive-ar-unsupported");
        return supported;
      } catch (error) { failed(error); return false; }
    },
    /** Invoke directly from a user gesture; requestSession executes before the first await. */
    async start(): Promise<boolean> {
      if (starting || active) return false;
      if (!env.secureContext) { status("unsupported", "webxr-secure-context-required"); return false; }
      const xr = env.xr;
      if (!xr) { status("unsupported", "webxr-api-unavailable"); return false; }
      if (env.userGestureActive && !env.userGestureActive()) { status("denied", "webxr-user-gesture-required"); return false; }
      const ticket = ++generation;
      let cancel!: () => void;
      const cancelled = new Promise<false>((resolve) => { cancel = () => resolve(false); });
      const attempt: StartAttempt = { ticket, cancelled: false, cancel: () => {
        attempt.cancelled = true;
        cancel();
      } };
      starting = attempt;
      sessionSequence++;
      const initialize = async (): Promise<boolean> => {
        let record: Active | undefined;
        try {
          const sessionPromise = xr.requestSession("immersive-ar", {
            requiredFeatures: ["local-floor"], ...(options.overlayRoot ? {
              optionalFeatures: ["dom-overlay"], domOverlay: { root: options.overlayRoot },
            } : {}),
          });
          const session = await sessionPromise;
          if (attempt.cancelled || ticket !== generation) {
            // The platform prompt itself is not cancellable; retire a late session.
            void session.end().catch(() => {});
            return false;
          }
          record = { session, reference: null, graphics: null, raf: null, frame: 0, epoch: 0, animationTime: null,
            lastPose: null, disposed: false, endRequested: false,
            end: () => {}, reset: () => {}, visibility: () => {}, contextLost: () => {},
            cancelStart: () => { if (starting === attempt) { starting = null; attempt.cancel(); } } };
          const current = record;
          current.end = () => { current.endRequested = true; lost(current, "webxr-session-ended"); dispose(current); };
          current.reset = () => { lost(current, "webxr-reference-space-reset"); current.epoch++; current.lastPose = null; };
          current.visibility = () => {
            const reason = visibilityLossReason(session);
            if (reason) lost(current, reason);
          };
          current.contextLost = (event) => { event.preventDefault(); lost(current, "webxr-webgl-context-lost");
            status("failed", "webxr-webgl-context-lost", current); void endSession(current); };
          active = current;
          session.addEventListener("end", current.end);
          session.addEventListener("visibilitychange", current.visibility);
          if (options.overlayRoot && !session.domOverlayState?.type) {
            status("unsupported", "webxr-dom-overlay-unavailable", current);
            void endSession(current);
            return false;
          }
          current.graphics = env.createGraphics();
          if (!current.graphics) throw new Error("XR-compatible WebGL unavailable");
          current.graphics.canvas.addEventListener("webglcontextlost", current.contextLost);
          await current.graphics.gl.makeXRCompatible();
          if (active !== current || current.disposed) return false;
          const layer = env.createLayer(session, current.graphics.gl);
          layerBySession.set(current, layer);
          session.updateRenderState({ baseLayer: layer });
          current.reference = await session.requestReferenceSpace("local-floor");
          if (active !== current || current.disposed) return false;
          current.reference.addEventListener("reset", current.reset);
          status("unknown", "webxr-awaiting-first-pose", current);
          schedule(current);
          return true;
        } catch (error) {
          if (!attempt.cancelled && ticket === generation) failed(error, record);
          if (record) void endSession(record);
          return false;
        } finally { if (starting === attempt) starting = null; }
      };
      // Calling initialize synchronously preserves requestSession in the user gesture.
      // Resolving this race cancels only our caller, not the platform permission UI.
      return Promise.race([initialize(), cancelled]);
    },
    async stop(): Promise<void> {
      generation++;
      const pending = starting;
      starting = null;
      pending?.cancel();
      const record = active;
      if (record) { lost(record, "webxr-stopped"); await endSession(record); }
    },
    isRunning: () => active !== null && !active.disposed,
  };
}
