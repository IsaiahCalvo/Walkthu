import { describe, expect, it, vi } from "vitest";
import { createBrowserCameraFrames, type BrowserCameraCanvas, type BrowserCameraFrame,
  type BrowserCameraFrameEnvironment, type BrowserCameraFrameStatus, type BrowserCameraStream,
  type BrowserCameraTrack, type BrowserCameraVideo, type BrowserVideoFrameMetadata } from "./browser-camera-frames";

class Track extends EventTarget implements BrowserCameraTrack {
  muted = false; readyState = "live";
  settings = { deviceId: "fixture-camera", facingMode: "environment", width: 640, height: 480, frameRate: 15 };
  getSettings = vi.fn(() => ({ ...this.settings }));
  stop = vi.fn(() => { this.readyState = "ended"; });
}
class Video extends EventTarget implements BrowserCameraVideo {
  muted = false; playsInline = false; srcObject: BrowserCameraStream | null = null;
  videoWidth = 640; videoHeight = 480; currentTime = 0; readyState = 2;
  play = vi.fn(async () => {}); pause = vi.fn(); load = vi.fn();
  callbacks = new Map<number, (now: number, metadata: BrowserVideoFrameMetadata) => void>();
  next = 0;
  requestVideoFrameCallback: BrowserCameraVideo["requestVideoFrameCallback"] = vi.fn(callback => {
    this.callbacks.set(++this.next, callback); return this.next;
  });
  cancelVideoFrameCallback: BrowserCameraVideo["cancelVideoFrameCallback"] = vi.fn(id => { this.callbacks.delete(id); });
}

function harness(fallback = false) {
  const track = new Track(); const video = new Video();
  if (fallback) { video.requestVideoFrameCallback = undefined; video.cancelVideoFrameCallback = undefined; }
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  const stream: BrowserCameraStream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const context = { clearRect: vi.fn(), drawImage: vi.fn(), getImageData: vi.fn((_x, _y, w: number, h: number) =>
    ({ data: new Uint8ClampedArray(w * h * 4).fill(17) })) };
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => context) } satisfies BrowserCameraCanvas;
  const raf = new Map<number, (now: number) => void>(); let rafId = 0;
  let performanceMs = 1000; let presented = 0;
  const env: BrowserCameraFrameEnvironment = { secureContext: true,
    getUserMedia: vi.fn(async () => stream), createVideo: () => video, createCanvas: () => canvas,
    performanceNow: () => performanceMs, screenAngle: () => 90,
    requestAnimationFrame: vi.fn(callback => { raf.set(++rafId, callback); return rafId; }),
    cancelAnimationFrame: vi.fn(id => { raf.delete(id); }), document: visibility };
  const frames: BrowserCameraFrame[] = []; const statuses: BrowserCameraFrameStatus[] = [];
  const onFrame = vi.fn((frame: BrowserCameraFrame): void | Promise<void> => { frames.push(frame); });
  const source = createBrowserCameraFrames({ onFrame, onStatus: status => statuses.push(status),
    nowSessionMs: () => performanceMs - 900, timeOriginPerformanceMs: 900, environment: env });
  function fire(mediaTime: number, extra: BrowserVideoFrameMetadata = {}, callbackNow?: number) {
    performanceMs = 1000 + mediaTime * 1000;
    video.currentTime = mediaTime;
    if (fallback) {
      const [id, callback] = raf.entries().next().value!; raf.delete(id); callback(callbackNow ?? performanceMs - 1);
    } else {
      const [id, callback] = video.callbacks.entries().next().value!; video.callbacks.delete(id);
      callback(callbackNow ?? performanceMs - 1, { mediaTime, presentedFrames: ++presented,
        presentationTime: performanceMs - 4, expectedDisplayTime: performanceMs + 10, ...extra });
    }
  }
  return { track, video, stream, visibility, context, canvas, env, raf, frames, statuses, onFrame, source, fire };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };

describe("local browser camera-frame boundary (fake browser, no physical qualification)", () => {
  it("probes without permission and requests bounded video only on explicit start", async () => {
    const h = harness(); expect(await h.source.probe()).toBe(true);
    expect(h.env.getUserMedia).not.toHaveBeenCalled();
    expect(h.statuses.at(-1)).toMatchObject({ status: "unknown", reason: "camera-explicit-start-and-permission-required" });
    expect(await h.source.start()).toBe(true);
    expect(h.env.getUserMedia).toHaveBeenCalledWith({ audio: false, video: { facingMode: { ideal: "environment" },
      width: { ideal: 640, max: 640 }, height: { ideal: 480, max: 480 }, frameRate: { ideal: 15, max: 15 } } });
    expect(h.video.muted && h.video.playsInline).toBe(true); expect(h.video.srcObject).toBe(h.stream);
    expect(h.canvas.getContext).toHaveBeenCalledWith("2d", { willReadFrequently: true, colorSpace: "srgb" });
    await h.source.stop();
  });

  it("owns RGBA snapshots and preserves source pixels without inventing pose or calibration", async () => {
    const h = harness(); await h.source.start(); h.fire(0);
    const frame = h.frames[0];
    expect(frame).toMatchObject({ width: 640, height: 480, sourceWidth: 640, sourceHeight: 480,
      stride: 2560, format: "rgba8", nativeFrameId: null, intrinsics: null, extrinsics: null,
      pixelTransform: { scale: 1, translateX: 0, translateY: 0 },
      orientation: { basis: "browser-presented-video-pixels", rotationAppliedDegrees: 0, mirrorApplied: false,
        screenAngleDegrees: 90, physicalSensorToPresentedRotation: null } });
    expect(frame.data).toBeInstanceOf(Uint8Array); expect(frame.data.length).toBe(640 * 480 * 4);
    frame.data[0] = 255; h.fire(0.1);
    expect(h.frames[1].data[0]).toBe(17); expect(frame.data[0]).toBe(255);
    expect(h.frames[1].frameId).toBe(frame.frameId);
    expect(h.frames[1].callbackFrameId).not.toBe(frame.callbackFrameId);
    expect(h.frames[1].callbackSequence).toBe(frame.callbackSequence + 1);
    expect(frame.stats.deliveredFrames).toBe(1); expect(h.frames[1].stats.deliveredFrames).toBe(2);
    expect("pose" in frame).toBe(false); await h.source.stop();
  });

  it("separates receipt, callback, media, submission, prediction and optional source capture clocks", async () => {
    const h = harness(); await h.source.start(); h.fire(0.1, { captureTime: 1080, receiveTime: 1085, width: 640, height: 480 });
    const frame = h.frames[0];
    expect(frame.receivedSessionMs).toBe(200);
    expect(frame.receiptClock).toMatchObject({ value: 1100, unit: "ms", semantics: "receipt-only", mappedSessionMs: 200 });
    expect(frame.callbackClock).toMatchObject({ value: 1099, semantics: "callback-execution" });
    expect(frame.mediaClock).toMatchObject({ value: 0.1, unit: "s", domain: "video-media-timeline", mappedSessionMs: null });
    expect(frame.presentationClock).toMatchObject({ value: 1096, semantics: "presentation-submission" });
    expect(frame.expectedDisplayClock).toMatchObject({ value: 1110, semantics: "expected-display-prediction" });
    expect(frame.captureClock).toMatchObject({ value: 1080, semantics: "source-reported-acquisition", mappedSessionMs: 180,
      mappingErrorMs: null, acquisitionQualified: false });
    expect(frame.receiveClock).toMatchObject({ value: 1085, semantics: "source-reported-receive" });
    expect(frame.presentedFramesSemantics).toBe("composition-counter-not-native-capture-id");
    expect(h.statuses.at(-1)?.acquisitionTiming).toBe("source-reported-unqualified"); await h.source.stop();
  });

  it("leaves missing source capture time unknown instead of replacing it with FPS or receipt", async () => {
    const h = harness(); await h.source.start(); h.fire(0);
    expect(h.frames[0].captureClock).toBeNull(); expect(h.frames[0].raw.captureTime).toBeNull();
    expect(h.frames[0].nativeFrameId).toBeNull();
    expect(h.statuses.at(-1)).toMatchObject({ status: "available", acquisitionTiming: "unknown",
      reason: "camera-frames-acquisition-time-unknown" }); await h.source.stop();
  });

  it("does not map any DOM time without an explicit engine origin", async () => {
    const h = harness(); const frames: BrowserCameraFrame[] = [];
    const source = createBrowserCameraFrames({ onFrame: frame => { frames.push(frame); }, onStatus: () => {},
      nowSessionMs: () => 100, environment: h.env });
    await source.start(); h.fire(0, { captureTime: 950 });
    expect(frames[0].captureClock?.mappedSessionMs).toBeNull();
    expect(frames[0].receiptClock.mappedSessionMs).toBeNull(); await source.stop();
  });

  it("uses uniform downsampling with an exact recorded letterbox transform", async () => {
    const h = harness(); h.video.videoWidth = 641; h.video.videoHeight = 480;
    await h.source.start(); h.fire(0);
    const frame = h.frames[0]; const scale = 640 / 641;
    expect(frame.width).toBe(640); expect(frame.height).toBe(480);
    expect(frame.pixelTransform.scale).toBe(scale);
    expect(frame.pixelTransform.translateY).toBeCloseTo((480 - 480 * scale) / 2, 12);
    expect(h.context.drawImage).toHaveBeenCalledWith(h.video, 0, 0, 641, 480, 0,
      frame.pixelTransform.translateY, 641 * scale, 480 * scale);
    await h.source.stop();
  });

  it("keeps portrait frames within the pixel budget without rotation or stretching", async () => {
    const h = harness(); h.video.videoWidth = 1080; h.video.videoHeight = 1920;
    await h.source.start(); h.fire(0);
    expect(h.frames[0]).toMatchObject({ width: 270, height: 480, sourceWidth: 1080, sourceHeight: 1920,
      pixelTransform: { scale: 0.25, translateX: 0, translateY: 0 } }); await h.source.stop();
  });

  it("allows only one consumer promise and drops fresh frames without readback or a stale queue", async () => {
    const h = harness(); let resolve!: () => void;
    h.onFrame.mockImplementationOnce(frame => { h.frames.push(frame); return new Promise<void>(done => { resolve = done; }); });
    await h.source.start(); h.fire(0); h.fire(0.1); h.fire(0.2);
    expect(h.frames).toHaveLength(1); expect(h.context.getImageData).toHaveBeenCalledOnce();
    expect(h.statuses.at(-1)).toMatchObject({ status: "unknown", reason: "camera-frame-dropped-backpressure", stats: { droppedBackpressure: 2 } });
    resolve(); await flush(); expect(h.frames).toHaveLength(1);
    h.fire(0.3); expect(h.frames).toHaveLength(2); expect(h.frames[1].mediaClock.value).toBe(0.3);
    await h.source.stop();
  });

  it("reports consumer rejection and continues with only new frames", async () => {
    const h = harness(); h.onFrame.mockRejectedValueOnce(new Error("fixture consumer"));
    await h.source.start(); h.fire(0); await flush();
    expect(h.statuses.at(-1)).toMatchObject({ status: "failed", reason: "camera-frame-consumer-failed", stats: { consumerFailures: 1 } });
    h.fire(0.1); expect(h.context.getImageData).toHaveBeenCalledTimes(2); await h.source.stop();
  });

  it("deduplicates presentation frames and never treats repeats as motion or stationary truth", async () => {
    const h = harness(); await h.source.start(); h.fire(0); h.fire(0);
    expect(h.frames).toHaveLength(1); expect(h.statuses.at(-1)).toMatchObject({ reason: "camera-duplicate-presentation-frame", stats: { duplicateFrames: 1 } });
    await h.source.stop();
  });

  it("uses an explicitly weaker rAF/currentTime route when video callbacks are unavailable", async () => {
    const h = harness(true); await h.source.start(); h.fire(0); h.fire(0); h.fire(0.1);
    expect(h.frames).toHaveLength(2); expect(h.frames[0]).toMatchObject({ timingMode: "animation-frame-fallback",
      captureClock: null, presentationClock: null, expectedDisplayClock: null, nativeFrameId: null });
    expect(h.frames[0].raw.presentedFrames).toBeNull(); expect(h.frames[0].mediaClock.value).toBe(0);
    await h.source.stop(); expect(h.env.cancelAnimationFrame).toHaveBeenCalledOnce(); expect(h.raf.size).toBe(0);
  });

  it("resets epoch and preserves explicit loss on media or source-capture rollback", async () => {
    for (const captureRollback of [false, true]) {
      const h = harness(); await h.source.start(); h.fire(0.1, { captureTime: 1080 });
      const first = h.frames[0]; h.fire(captureRollback ? 0.2 : 0, { captureTime: captureRollback ? 1070 : 1090 });
      expect(h.frames).toHaveLength(1); expect(h.statuses.at(-1)).toMatchObject({ reason: "camera-source-clock-rollback", stats: { sourceRollbacks: 1 } });
      h.fire(0.3, { captureTime: 1280 }); expect(h.frames[1].epoch).not.toBe(first.epoch);
      await h.source.stop();
    }
  });

  it("resets epochs on new dimensions or camera identity and deduplicates the first new frame", async () => {
    const h = harness(); await h.source.start(); h.fire(0);
    const first = h.frames[0]; h.video.videoWidth = 320; h.video.videoHeight = 240;
    h.fire(0.1); const second = h.frames[1]; expect(second.epoch).not.toBe(first.epoch);
    expect(second.imageTransformId).not.toBe(first.imageTransformId); h.fire(0.1); expect(h.frames).toHaveLength(2);
    h.track.settings.deviceId = "new-camera"; h.fire(0.2);
    expect(h.frames[2].epoch).not.toBe(second.epoch); expect(h.statuses.some(status => status.reason === "camera-device-changed")).toBe(true);
    await h.source.stop();
  });

  it("blocks hidden/muted frames and requires fresh source frames after visibility returns", async () => {
    const h = harness(); await h.source.start(); h.fire(0);
    h.visibility.hidden = true; h.visibility.dispatchEvent(new Event("visibilitychange")); h.fire(0.1);
    expect(h.frames).toHaveLength(1); expect(h.statuses.at(-1)?.status).toBe("unknown");
    h.visibility.hidden = false; h.visibility.dispatchEvent(new Event("visibilitychange")); h.fire(0.2);
    expect(h.frames[1].epoch).not.toBe(h.frames[0].epoch);
    h.track.muted = true; h.track.dispatchEvent(new Event("mute")); h.fire(0.3); expect(h.frames).toHaveLength(2);
    h.track.muted = false; h.track.dispatchEvent(new Event("unmute")); h.fire(0.4);
    expect(h.frames[2].epoch).not.toBe(h.frames[1].epoch); await h.source.stop();
  });

  it("does not publish available from an old in-flight frame after source loss", async () => {
    const h = harness(); let resolve!: () => void;
    h.onFrame.mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
    await h.source.start(); h.fire(0); h.track.muted = true; h.track.dispatchEvent(new Event("mute"));
    const count = h.statuses.length; resolve(); await flush();
    expect(h.statuses).toHaveLength(count); await h.source.stop();
  });

  it("does not stamp an old consumer rejection into the new source epoch", async () => {
    const h = harness(); let reject!: (error: Error) => void;
    h.onFrame.mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail; }));
    await h.source.start(); h.fire(0); h.track.muted = true; h.track.dispatchEvent(new Event("mute"));
    const count = h.statuses.length; reject(new Error("old frame")); await flush();
    expect(h.statuses).toHaveLength(count);
    h.track.muted = false; h.track.dispatchEvent(new Event("unmute")); h.fire(0.1);
    expect(h.statuses.at(-1)).toMatchObject({ status: "available", stats: { consumerFailures: 1 } });
    await h.source.stop();
  });

  it("refuses to reacquire a camera while a stopped consumer is pending, then restarts after settlement", async () => {
    const h = harness(); let resolve!: () => void;
    h.onFrame.mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
    await h.source.start(); h.fire(0); await h.source.stop();
    expect(await h.source.start()).toBe(false);
    expect(h.statuses.at(-1)).toMatchObject({ status: "unknown", reason: "camera-consumer-still-pending-after-stop" });
    expect(h.env.getUserMedia).toHaveBeenCalledOnce(); expect(h.track.stop).toHaveBeenCalledOnce();
    resolve(); await flush();
    const nextTrack = new Track(); const nextStream = { getTracks: () => [nextTrack], getVideoTracks: () => [nextTrack] };
    vi.mocked(h.env.getUserMedia!).mockResolvedValueOnce(nextStream);
    expect(await h.source.start()).toBe(true); h.fire(0.1);
    expect(h.onFrame).toHaveBeenCalledTimes(2);
    await h.source.stop(); expect(nextTrack.stop).toHaveBeenCalledOnce();
  });

  it("cleans callbacks, all tracks, playback, pixel canvas and listeners exactly once", async () => {
    const h = harness(); await h.source.start(); h.fire(0);
    await h.source.stop(); await h.source.stop();
    expect(h.source.isRunning()).toBe(false); expect(h.track.stop).toHaveBeenCalledOnce();
    expect(h.video.cancelVideoFrameCallback).toHaveBeenCalledOnce(); expect(h.video.callbacks.size).toBe(0);
    expect(h.video.pause).toHaveBeenCalledOnce(); expect(h.video.load).toHaveBeenCalledOnce(); expect(h.video.srcObject).toBeNull();
    expect(h.canvas.width).toBe(0); expect(h.canvas.height).toBe(0);
    const count = h.statuses.length; h.track.dispatchEvent(new Event("mute")); h.visibility.dispatchEvent(new Event("visibilitychange"));
    expect(h.statuses).toHaveLength(count);
  });

  it("stops when the track ends and preserves unknown rather than stale frames", async () => {
    const h = harness(); await h.source.start(); h.fire(0); h.track.dispatchEvent(new Event("ended"));
    expect(h.source.isRunning()).toBe(false); expect(h.track.stop).toHaveBeenCalledOnce();
    expect(h.statuses.at(-1)).toMatchObject({ status: "unknown", reason: "camera-track-ended" });
    expect(h.video.callbacks.size).toBe(0);
  });

  it("stops a permission result that arrives after cancellation", async () => {
    const h = harness(); let resolve!: (stream: BrowserCameraStream) => void;
    vi.mocked(h.env.getUserMedia!).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const start = h.source.start(); expect(await h.source.start()).toBe(false); await h.source.stop(); resolve(h.stream);
    expect(await start).toBe(false); expect(h.track.stop).toHaveBeenCalledOnce(); expect(h.video.play).not.toHaveBeenCalled();
    expect(h.source.isRunning()).toBe(false);
  });

  it("does not dispose twice when play rejects after stop", async () => {
    const h = harness(); let reject!: (error: Error) => void;
    h.video.play.mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail; }));
    const start = h.source.start(); await vi.waitFor(() => expect(h.video.play).toHaveBeenCalledOnce());
    await h.source.stop(); reject(new Error("fixture stopped")); expect(await start).toBe(false);
    expect(h.track.stop).toHaveBeenCalledOnce(); expect(h.video.pause).toHaveBeenCalledOnce();
  });

  it("retains capability and permission failures without reading pixels", async () => {
    for (const kind of ["insecure", "missing", "denied", "no-camera"] as const) {
      const h = harness();
      if (kind === "insecure") h.env.secureContext = false;
      if (kind === "missing") h.env.getUserMedia = undefined;
      if (kind === "denied" || kind === "no-camera") vi.mocked(h.env.getUserMedia!).mockRejectedValueOnce(new DOMException("fixture", kind === "denied" ? "NotAllowedError" : "NotFoundError"));
      expect(await h.source.start()).toBe(false);
      expect(h.statuses.at(-1)?.status).toBe(kind === "denied" ? "denied" : "unsupported");
      expect(h.context.getImageData).not.toHaveBeenCalled();
    }
  });

  it("skips invalid image/clock data and fails readback errors explicitly", async () => {
    const h = harness(); await h.source.start(); h.fire(0, { mediaTime: NaN });
    expect(h.frames).toHaveLength(0); expect(h.statuses.at(-1)?.reason).toBe("camera-invalid-presentation-clock");
    h.fire(0.1, { captureTime: NaN }); expect(h.statuses.at(-1)?.reason).toBe("camera-invalid-source-capture-clock");
    h.video.videoWidth = 0; h.fire(0.2); expect(h.statuses.at(-1)?.reason).toBe("camera-no-current-image");
    h.video.videoWidth = 640; h.context.getImageData.mockImplementationOnce(() => { throw new DOMException("fixture", "SecurityError"); });
    h.fire(0.3); expect(h.statuses.at(-1)).toMatchObject({ status: "denied", reason: "camera-SecurityError" });
    expect(h.source.isRunning()).toBe(false); expect(h.track.stop).toHaveBeenCalledOnce();
  });
});
