/** Local camera pixels only. This boundary emits no pose, floor, heading or calibrated confidence. */
export type CameraFrameClock = {
  id: string; epoch: string; value: number; unit: "ms" | "s";
  domain: "dom-performance" | "video-media-timeline";
  semantics: "receipt-only" | "presentation-media-time" | "presentation-submission" |
    "expected-display-prediction" | "source-reported-acquisition" | "source-reported-receive" | "callback-execution";
  mappedSessionMs: number | null;
  /** Unknown even when same-domain subtraction supplies a session coordinate. */
  mappingErrorMs: null;
  acquisitionQualified: false;
};
export type BrowserVideoFrameMetadata = {
  mediaTime?: number; presentedFrames?: number; presentationTime?: number;
  expectedDisplayTime?: number; captureTime?: number; receiveTime?: number;
  width?: number; height?: number; processingDuration?: number; rtpTimestamp?: number;
};
type ListenerTarget = {
  addEventListener(type: string, callback: () => void): void;
  removeEventListener(type: string, callback: () => void): void;
};
export type BrowserCameraSettings = {
  deviceId?: string; facingMode?: string; width?: number; height?: number;
  frameRate?: number; resizeMode?: string;
};
export interface BrowserCameraTrack extends ListenerTarget {
  muted?: boolean; readyState?: string;
  getSettings(): BrowserCameraSettings;
  stop(): void;
}
export type BrowserCameraStream = { getVideoTracks(): BrowserCameraTrack[]; getTracks(): BrowserCameraTrack[] };
export interface BrowserCameraVideo extends ListenerTarget {
  muted: boolean; playsInline: boolean; srcObject: BrowserCameraStream | null;
  videoWidth: number; videoHeight: number; currentTime: number; readyState: number;
  play(): Promise<void>; pause(): void; load?(): void;
  requestVideoFrameCallback?(callback: (now: number, metadata: BrowserVideoFrameMetadata) => void): number;
  cancelVideoFrameCallback?(id: number): void;
}
export type BrowserCameraCanvas = {
  width: number; height: number;
  getContext(type: "2d", options: { willReadFrequently: boolean; colorSpace: "srgb" }): {
    clearRect(x: number, y: number, width: number, height: number): void;
    drawImage(video: BrowserCameraVideo, sx: number, sy: number, sw: number, sh: number,
      dx: number, dy: number, dw: number, dh: number): void;
    getImageData(x: number, y: number, width: number, height: number): { data: ArrayLike<number> };
  } | null;
};
export type BrowserCameraFrameEnvironment = {
  secureContext: boolean;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<BrowserCameraStream>;
  createVideo(): BrowserCameraVideo;
  createCanvas(): BrowserCameraCanvas;
  performanceNow(): number;
  requestAnimationFrame(callback: (now: number) => void): number;
  cancelAnimationFrame(id: number): void;
  document?: ListenerTarget & { hidden: boolean };
  screenAngle?: () => number | null;
};
export type BrowserCameraFrameStats = {
  callbacks: number; deliveredFrames: number; droppedBackpressure: number; duplicateFrames: number;
  invalidFrames: number; sourceRollbacks: number; epochChanges: number; sourceLosses: number; consumerFailures: number;
};
export type BrowserCameraFrame = {
  width: number; height: number; stride: number; format: "rgba8"; colorSpace: "browser-canvas-srgb";
  /** Owned snapshot. No later canvas operation mutates this array. Never journal/upload it. */
  data: Uint8Array;
  sourceWidth: number; sourceHeight: number;
  /** Stable pixel coordinate frame. Individual callbacks have a separate adapter identity. */
  frameId: string; epoch: string; imageTransformId: string; nativeFrameId: null;
  callbackFrameId: string; callbackSequence: number;
  pixelTransform: { scale: number; translateX: number; translateY: number;
    convention: "source-video-pixels-to-output-pixels"; padding: "transparent-letterbox" };
  orientation: { basis: "browser-presented-video-pixels"; rotationAppliedDegrees: 0; mirrorApplied: false;
    screenAngleDegrees: number | null; physicalSensorToPresentedRotation: null };
  intrinsics: null; extrinsics: null;
  settings: BrowserCameraSettings;
  receivedSessionMs: number;
  receiptClock: CameraFrameClock;
  callbackClock: CameraFrameClock;
  presentationClock: CameraFrameClock | null;
  mediaClock: CameraFrameClock;
  captureClock: CameraFrameClock | null;
  receiveClock: CameraFrameClock | null;
  expectedDisplayClock: CameraFrameClock | null;
  timingMode: "video-frame-callback" | "animation-frame-fallback";
  raw: { callbackNow: number; receiptPerformanceMs: number; mediaTime: number;
    presentedFrames: number | null; presentationTime: number | null; expectedDisplayTime: number | null;
    captureTime: number | null; receiveTime: number | null; metadataWidth: number | null; metadataHeight: number | null;
    processingDuration: number | null; rtpTimestamp: number | null };
  presentedFramesSemantics: "composition-counter-not-native-capture-id";
  stats: BrowserCameraFrameStats;
};
export type BrowserCameraFrameStatus = {
  status: "available" | "unknown" | "denied" | "failed" | "unsupported";
  reason: string; epoch: string; receivedSessionMs: number; receiptPerformanceMs: number;
  timingMode: BrowserCameraFrame["timingMode"] | null;
  acquisitionTiming: "unknown" | "source-reported-unqualified";
  stats: BrowserCameraFrameStats;
};
/** Independently captured before a frame reaches any consumer. */
export type BrowserCameraSource = Readonly<{
  protocol: "walkthu-browser-camera-source/v1";
  epoch: string; frameId: string; imageTransformId: string;
  width: number; height: number; sourceWidth: number; sourceHeight: number;
  pixelTransform: BrowserCameraFrame["pixelTransform"];
  receiptClockId: "browser-performance-receipt"; receiptClockDomain: "dom-performance";
  ordinalOrigin: "browser-callback-sequence-minus-one";
}>;
export type BrowserCameraFrameOptions = {
  onSource?(source: BrowserCameraSource): void;
  outputProfile?: "bounded640-v1" | "tracking320-v1";
  onFrame(frame: BrowserCameraFrame): void | Promise<void>;
  onStatus(status: BrowserCameraFrameStatus): void;
  nowSessionMs(): number;
  timeOriginPerformanceMs?: number;
  environment?: BrowserCameraFrameEnvironment;
};

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const nonnegative = (value: unknown): number | null => finite(value) && value >= 0 ? value : null;
const BROWSER_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 640, max: 640 },
    height: { ideal: 480, max: 480 }, frameRate: { ideal: 15, max: 15 } },
};

function browserEnvironment(): BrowserCameraFrameEnvironment {
  const browser = typeof window !== "undefined";
  return {
    secureContext: browser && window.isSecureContext,
    getUserMedia: browser && navigator.mediaDevices?.getUserMedia ? constraints =>
      navigator.mediaDevices.getUserMedia(constraints) as unknown as Promise<BrowserCameraStream> : undefined,
    createVideo: () => document.createElement("video") as unknown as BrowserCameraVideo,
    createCanvas: () => document.createElement("canvas") as unknown as BrowserCameraCanvas,
    performanceNow: () => performance.now(),
    requestAnimationFrame: callback => window.requestAnimationFrame(callback),
    cancelAnimationFrame: id => window.cancelAnimationFrame(id),
    document: browser ? document : undefined,
    screenAngle: () => browser && finite(window.screen.orientation?.angle) ? window.screen.orientation.angle : null,
  };
}

/** A maximum of one consumer promise is outstanding. New source frames are dropped, never queued. */
export function createBrowserCameraFrames(options: BrowserCameraFrameOptions) {
  const env = options.environment ?? browserEnvironment();
  const instance = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  let generation = 0;
  let sessionSequence = 0;
  let starting = false;
  let busy: symbol | null = null;
  const stoppedTracks = new WeakSet<BrowserCameraTrack>();
  const stats: BrowserCameraFrameStats = { callbacks: 0, deliveredFrames: 0, droppedBackpressure: 0,
    duplicateFrames: 0, invalidFrames: 0, sourceRollbacks: 0, epochChanges: 0, sourceLosses: 0, consumerFailures: 0 };
  type Record = {
    stream: BrowserCameraStream; track: BrowserCameraTrack; video: BrowserCameraVideo; canvas: BrowserCameraCanvas;
    context: ReturnType<BrowserCameraCanvas["getContext"]>; disposed: boolean; epoch: number; frame: number;
    session: number; handle: number | null; mode: BrowserCameraFrame["timingMode"];
    geometry: string | null; camera: string | null; publishedScope: string | null; lastMedia: number | null; lastCapture: number | null;
    lastCallback: number | null; lastPresented: number | null;
    mute(): void; unmute(): void; ended(): void; visibility(): void; resize(): void;
  };
  let active: Record | null = null;
  function stopTracks(stream: BrowserCameraStream) {
    for (const track of stream.getTracks()) {
      if (stoppedTracks.has(track)) continue;
      stoppedTracks.add(track);
      try { track.stop(); } catch { /* A source can already be ended. */ }
    }
  }
  const epoch = (record?: Record) => `${instance}:${record?.session ?? sessionSequence}:${record?.epoch ?? 0}`;
  function status(state: BrowserCameraFrameStatus["status"], reason: string, record?: Record, capture = false) {
    options.onStatus({ status: state, reason, epoch: epoch(record), receivedSessionMs: options.nowSessionMs(),
      receiptPerformanceMs: env.performanceNow(), timingMode: record?.mode ?? null,
      acquisitionTiming: capture ? "source-reported-unqualified" : "unknown", stats: { ...stats } });
  }
  function invalidate(record: Record, reason: string, rollback = false) {
    record.epoch++; stats.epochChanges++; stats.sourceLosses++;
    if (rollback) stats.sourceRollbacks++;
    record.lastMedia = record.lastCapture = record.lastCallback = record.lastPresented = null;
    status("unknown", reason, record);
  }
  function dispose(record: Record) {
    if (record.disposed) return;
    record.disposed = true;
    if (record.handle !== null) {
      try {
        if (record.mode === "video-frame-callback") record.video.cancelVideoFrameCallback?.(record.handle);
        else env.cancelAnimationFrame(record.handle);
      } catch { /* An ended video can already have cancelled its callbacks. */ }
    }
    record.handle = null;
    record.track.removeEventListener("mute", record.mute);
    record.track.removeEventListener("unmute", record.unmute);
    record.track.removeEventListener("ended", record.ended);
    record.video.removeEventListener("resize", record.resize);
    env.document?.removeEventListener("visibilitychange", record.visibility);
    stopTracks(record.stream);
    try { record.video.pause(); } catch { /* Playback may already have been torn down. */ }
    record.video.srcObject = null;
    try { record.video.load?.(); } catch { /* The detached media element may already be unloaded. */ }
    record.canvas.width = record.canvas.height = 0;
    if (active === record) active = null;
  }
  function fail(error: unknown, record?: Record) {
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "Error";
    status(name === "NotAllowedError" || name === "SecurityError" ? "denied" :
      name === "NotFoundError" || name === "NotSupportedError" ? "unsupported" : "failed", `camera-${name}`, record);
  }
  function clock(record: Record, id: string, value: number, unit: "ms" | "s", domain: CameraFrameClock["domain"],
    semantics: CameraFrameClock["semantics"]): CameraFrameClock {
    const origin = options.timeOriginPerformanceMs;
    const mapped = domain === "dom-performance" && finite(origin) ? value - origin : null;
    return { id, epoch: epoch(record), value, unit, domain, semantics,
      mappedSessionMs: mapped !== null && mapped >= 0 ? mapped : null, mappingErrorMs: null, acquisitionQualified: false };
  }
  function consume(record: Record, frame: BrowserCameraFrame) {
    const token = Symbol("camera-frame-consumer"); busy = token;
    stats.deliveredFrames++; frame.stats = { ...stats };
    const available = () => {
      if (active === record && !record.disposed && epoch(record) === frame.epoch && !record.track.muted && !env.document?.hidden) {
        status("available", frame.captureClock ? "camera-frames-source-reported-acquisition-unqualified" :
          "camera-frames-acquisition-time-unknown", record, frame.captureClock !== null);
      }
    };
    try {
      const result = options.onFrame(frame);
      if (result && typeof result.then === "function") {
        void result.then(available, () => {
          stats.consumerFailures++;
          if (active === record && !record.disposed && epoch(record) === frame.epoch && !record.track.muted && !env.document?.hidden) {
            status("failed", "camera-frame-consumer-failed", record);
          }
        }).finally(() => { if (busy === token) busy = null; });
      } else { busy = null; available(); }
    } catch {
      busy = null; stats.consumerFailures++;
      if (active === record && !record.disposed && epoch(record) === frame.epoch && !record.track.muted && !env.document?.hidden) {
        status("failed", "camera-frame-consumer-failed", record);
      }
    }
  }
  function acceptFrame(record: Record, callbackNow: number, metadata: BrowserVideoFrameMetadata) {
    const receipt = env.performanceNow();
    const receivedSessionMs = options.nowSessionMs();
    stats.callbacks++; record.frame++;
    if (record.track.readyState === "ended") { record.ended(); return; }
    if (record.track.muted || env.document?.hidden) { stats.invalidFrames++; status("unknown", "camera-source-not-visible-or-muted", record); return; }
    const mediaTime = record.mode === "video-frame-callback" ? nonnegative(metadata.mediaTime) : nonnegative(record.video.currentTime);
    const capture = nonnegative(metadata.captureTime);
    const presented = Number.isSafeInteger(metadata.presentedFrames) && metadata.presentedFrames! >= 0 ? metadata.presentedFrames! : null;
    if (!finite(callbackNow) || mediaTime === null) { stats.invalidFrames++; status("unknown", "camera-invalid-presentation-clock", record); return; }
    if (metadata.captureTime !== undefined && capture === null) {
      stats.invalidFrames++; status("unknown", "camera-invalid-source-capture-clock", record); return;
    }
    const sw = record.video.videoWidth; const sh = record.video.videoHeight;
    if (!Number.isSafeInteger(sw) || !Number.isSafeInteger(sh) || sw <= 0 || sh <= 0 || record.video.readyState < 2) {
      stats.invalidFrames++; status("unknown", "camera-no-current-image", record); return;
    }
    const settings = record.track.getSettings();
    const camera = JSON.stringify([settings.deviceId ?? null, settings.facingMode ?? null]);
    const geometry = `${sw}:${sh}`;
    if (record.camera !== null && record.camera !== camera) invalidate(record, "camera-device-changed");
    else if (record.geometry !== null && record.geometry !== geometry) invalidate(record, "camera-image-dimensions-changed");
    record.camera = camera; record.geometry = geometry;
    if ((record.lastMedia !== null && mediaTime < record.lastMedia) ||
      (record.lastCallback !== null && callbackNow < record.lastCallback) ||
      (capture !== null && record.lastCapture !== null && capture < record.lastCapture) ||
      (presented !== null && record.lastPresented !== null && presented < record.lastPresented)) {
      invalidate(record, "camera-source-clock-rollback", true); return;
    }
    if (record.lastMedia === mediaTime) { stats.duplicateFrames++; status("unknown", "camera-duplicate-presentation-frame", record); return; }
    record.lastMedia = mediaTime; record.lastCallback = callbackNow;
    if (capture !== null) record.lastCapture = capture;
    if (presented !== null) record.lastPresented = presented;
    if (busy !== null) { stats.droppedBackpressure++; status("unknown", "camera-frame-dropped-backpressure", record); return; }
    const maxWidth = options.outputProfile === "tracking320-v1" ? 320 : 640;
    const maxHeight = options.outputProfile === "tracking320-v1" ? 240 : 480;
    const scale = Math.min(1, maxWidth / sw, maxHeight / sh);
    const width = Math.max(1, Math.min(maxWidth, Math.ceil(sw * scale)));
    const height = Math.max(1, Math.min(maxHeight, Math.ceil(sh * scale)));
    const translateX = (width - sw * scale) / 2; const translateY = (height - sh * scale) / 2;
    if (record.canvas.width !== width) record.canvas.width = width;
    if (record.canvas.height !== height) record.canvas.height = height;
    const ctx = record.context!;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(record.video, 0, 0, sw, sh, translateX, translateY, sw * scale, sh * scale);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    if (pixels.length !== width * height * 4) { stats.invalidFrames++; status("failed", "camera-invalid-rgba-buffer", record); return; }
    const domClock = (id: string, value: number | null, semantics: CameraFrameClock["semantics"]) => value === null ? null :
      clock(record, id, value, "ms", "dom-performance", semantics);
    const presentationTime = nonnegative(metadata.presentationTime); const expectedDisplayTime = nonnegative(metadata.expectedDisplayTime);
    const receiveTime = nonnegative(metadata.receiveTime);
    const screenAngle = env.screenAngle?.();
    const imageTransformId = JSON.stringify([sw, sh, width, height, scale, translateX, translateY]);
    const scopeKey = JSON.stringify([epoch(record), imageTransformId]);
    if (record.publishedScope !== scopeKey) {
      record.publishedScope = scopeKey;
      options.onSource?.(Object.freeze({ protocol: "walkthu-browser-camera-source/v1", epoch: epoch(record),
        frameId: `browser-presented-camera-pixels:${instance}:${record.session}`, imageTransformId,
        width, height, sourceWidth: sw, sourceHeight: sh,
        pixelTransform: Object.freeze({ scale, translateX, translateY, convention: "source-video-pixels-to-output-pixels", padding: "transparent-letterbox" }),
        receiptClockId: "browser-performance-receipt", receiptClockDomain: "dom-performance",
        ordinalOrigin: "browser-callback-sequence-minus-one" }));
      if (active !== record || record.disposed) return;
    }
    consume(record, {
      width, height, stride: width * 4, format: "rgba8", colorSpace: "browser-canvas-srgb", data: new Uint8Array(pixels),
      sourceWidth: sw, sourceHeight: sh, frameId: `browser-presented-camera-pixels:${instance}:${record.session}`, epoch: epoch(record),
      callbackFrameId: `${epoch(record)}:callback-${record.frame}`, callbackSequence: record.frame,
      imageTransformId, nativeFrameId: null,
      pixelTransform: { scale, translateX, translateY, convention: "source-video-pixels-to-output-pixels", padding: "transparent-letterbox" },
      orientation: { basis: "browser-presented-video-pixels", rotationAppliedDegrees: 0, mirrorApplied: false,
        screenAngleDegrees: finite(screenAngle) ? screenAngle : null, physicalSensorToPresentedRotation: null },
      intrinsics: null, extrinsics: null, settings: { ...settings }, receivedSessionMs,
      receiptClock: clock(record, "browser-performance-receipt", receipt, "ms", "dom-performance", "receipt-only"),
      callbackClock: clock(record, record.mode === "video-frame-callback" ? "browser-video-frame-callback" : "browser-animation-frame-callback",
        callbackNow, "ms", "dom-performance", "callback-execution"),
      mediaClock: clock(record, "browser-video-media-time", mediaTime, "s", "video-media-timeline", "presentation-media-time"),
      presentationClock: domClock("browser-video-presentation", presentationTime, "presentation-submission"),
      captureClock: domClock("browser-video-source-reported-capture", capture, "source-reported-acquisition"),
      receiveClock: domClock("browser-video-source-reported-receive", receiveTime, "source-reported-receive"),
      expectedDisplayClock: domClock("browser-video-expected-display", expectedDisplayTime, "expected-display-prediction"),
      timingMode: record.mode, presentedFramesSemantics: "composition-counter-not-native-capture-id",
      raw: { callbackNow, receiptPerformanceMs: receipt, mediaTime, presentedFrames: presented,
        presentationTime, expectedDisplayTime, captureTime: capture, receiveTime,
        metadataWidth: nonnegative(metadata.width), metadataHeight: nonnegative(metadata.height),
        processingDuration: nonnegative(metadata.processingDuration), rtpTimestamp: nonnegative(metadata.rtpTimestamp) }, stats: { ...stats },
    });
  }
  function schedule(record: Record) {
    const callback = (now: number, metadata: BrowserVideoFrameMetadata = {}) => {
      record.handle = null;
      if (active !== record || record.disposed) return;
      try { acceptFrame(record, now, metadata); }
      catch (error) { stats.invalidFrames++; fail(error, record); dispose(record); }
      if (active === record && !record.disposed) schedule(record);
    };
    record.handle = record.mode === "video-frame-callback" ? record.video.requestVideoFrameCallback!(callback) :
      env.requestAnimationFrame(now => callback(now));
  }

  return {
    async probe(): Promise<boolean> {
      if (!env.secureContext) { status("unsupported", "camera-secure-context-required"); return false; }
      if (!env.getUserMedia) { status("unsupported", "camera-get-user-media-unavailable"); return false; }
      if (!active) status("unknown", "camera-explicit-start-and-permission-required");
      return true;
    },
    /** Call from the product's explicit camera action. No pixels or audio leave this boundary. */
    async start(): Promise<boolean> {
      if (starting || active) return false;
      // A JavaScript promise cannot be forcibly cancelled; never overlap consumers after restart.
      if (busy !== null) { status("unknown", "camera-consumer-still-pending-after-stop"); return false; }
      if (!env.secureContext) { status("unsupported", "camera-secure-context-required"); return false; }
      if (!env.getUserMedia) { status("unsupported", "camera-get-user-media-unavailable"); return false; }
      starting = true; const ticket = ++generation; sessionSequence++;
      let stream: BrowserCameraStream | undefined; let record: Record | undefined;
      try {
        stream = await env.getUserMedia(JSON.parse(JSON.stringify(BROWSER_CAMERA_CONSTRAINTS)) as MediaStreamConstraints);
        if (ticket !== generation) { stopTracks(stream); return false; }
        const track = stream.getVideoTracks()[0];
        if (!track) throw new Error("Camera stream has no video track");
        const video = env.createVideo(); const canvas = env.createCanvas();
        record = { stream, track, video, canvas, context: null, disposed: false, epoch: 0, frame: 0,
          session: sessionSequence, handle: null, mode: typeof video.requestVideoFrameCallback === "function" &&
            typeof video.cancelVideoFrameCallback === "function" ? "video-frame-callback" : "animation-frame-fallback",
          geometry: null, camera: null, publishedScope: null, lastMedia: null, lastCapture: null, lastCallback: null, lastPresented: null,
          mute: () => {}, unmute: () => {}, ended: () => {}, visibility: () => {}, resize: () => {} };
        const current = record; active = current;
        current.mute = () => invalidate(current, "camera-track-muted");
        current.unmute = () => status("unknown", "camera-awaiting-fresh-frame-after-unmute", current);
        current.ended = () => { invalidate(current, "camera-track-ended"); dispose(current); };
        current.visibility = () => {
          if (env.document?.hidden) invalidate(current, "camera-document-hidden");
          else status("unknown", "camera-awaiting-fresh-frame-after-visibility", current);
        };
        current.resize = () => { invalidate(current, "camera-image-dimensions-changed"); current.geometry = null; };
        track.addEventListener("mute", current.mute); track.addEventListener("unmute", current.unmute);
        track.addEventListener("ended", current.ended); video.addEventListener("resize", current.resize);
        env.document?.addEventListener("visibilitychange", current.visibility);
        current.context = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
        if (!current.context) throw new Error("Canvas pixel readback unavailable");
        video.muted = true; video.playsInline = true; video.srcObject = stream;
        await video.play();
        if (active !== current || current.disposed) return false;
        status("unknown", current.mode === "video-frame-callback" ? "camera-awaiting-first-video-frame" :
          "camera-animation-frame-fallback-weaker-presentation-clock", current);
        schedule(current); return true;
      } catch (error) {
        if (ticket === generation) fail(error, record);
        if (record) dispose(record);
        else if (stream) stopTracks(stream);
        return false;
      } finally { starting = false; }
    },
    async stop(): Promise<void> {
      generation++;
      if (active) { const current = active; invalidate(current, "camera-stopped"); dispose(current); }
    },
    isRunning: () => active !== null && !active.disposed,
  };
}
