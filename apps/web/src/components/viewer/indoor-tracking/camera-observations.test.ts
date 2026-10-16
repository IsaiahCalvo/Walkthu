import { describe, expect, it, vi } from "vitest";
import { IndoorSessionJournal, IndoorTrackingEngine } from "@walkthrough/shared";
import { createCameraObservations, type CameraObservationEvent } from "./camera-observations";
import type { BrowserCameraFrameEnvironment, BrowserCameraStream, BrowserCameraVideo,
  BrowserVideoFrameMetadata } from "./browser-camera-frames";

// Authored texture is deliberately unrelated to customer imagery or a real walking route.
function pixels(dx = 0, dy = 0) {
  const out = new Uint8ClampedArray(160 * 120 * 4);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 160; x++) {
    const sx = x - dx, sy = y - dy;
    const v = sx < 0 || sy < 0 || sx >= 160 || sy >= 120 ? 0 :
      ((Math.floor(sx / 5) * 73856093 ^ Math.floor(sy / 5) * 19349663) >>> 0) % 220 + 15;
    out.set([v, v, v, 255], 4 * (y * 160 + x));
  }
  return out;
}
function fixture() {
  const track = Object.assign(new EventTarget(), { muted: false, readyState: "live",
    getSettings: () => ({ deviceId: "authored-camera" }), stop: vi.fn() });
  const callbacks = new Map<number, (time: number, metadata: BrowserVideoFrameMetadata) => void>(); let callbackId = 0;
  const video: BrowserCameraVideo = Object.assign(new EventTarget(), {
    muted: false, playsInline: false, srcObject: null as BrowserCameraStream | null,
    videoWidth: 160, videoHeight: 120, currentTime: 0, readyState: 2,
    play: async () => {}, pause: () => {},
    requestVideoFrameCallback(callback: (time: number, metadata: BrowserVideoFrameMetadata) => void) {
      callbacks.set(++callbackId, callback); return callbackId;
    }, cancelVideoFrameCallback(id: number) { callbacks.delete(id); },
  });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  let at = 1000; let image = pixels();
  const environment: BrowserCameraFrameEnvironment = { secureContext: true,
    getUserMedia: vi.fn(async () => stream), createVideo: () => video,
    createCanvas: () => ({ width: 0, height: 0, getContext: () => ({
      clearRect() {}, drawImage() {}, getImageData: () => ({ data: image }),
    }) }), performanceNow: () => at, requestAnimationFrame: () => 0,
    cancelAnimationFrame() {}, document: visibility };
  const engine = new IndoorTrackingEngine("authored-camera-integration");
  const journal = new IndoorSessionJournal("authored-camera-integration");
  const events: CameraObservationEvent[] = [];
  const source = createCameraObservations({ environment, nowSessionMs: () => at - 900,
    timeOriginPerformanceMs: 900, onEvent: event => {
      events.push(event); journal.append(event, engine.accept(event));
    } });
  const fire = (time: number, dx = 0, dy = 0) => {
    at = 1000 + time * 1000; image = pixels(dx, dy);
    const [id, callback] = callbacks.entries().next().value!; callbacks.delete(id);
    callback(at - 1, { mediaTime: time, presentationTime: at - 4, expectedDisplayTime: at + 10 });
  };
  const featureEvents = () => events.filter(event => event.cameraObservation.features !== null);
  return { source, fire, events, featureEvents, journal, engine, track, visibility, callbacks, environment };
}

describe("actual camera boundary plus actual JSfeat frontend (authored pixels, fake hardware)", () => {
  it("reports an insecure browser unsupported even when secure-context UUID APIs are missing", async () => {
    vi.stubGlobal("crypto", undefined);
    try {
      const h = fixture(); h.environment.secureContext = false;
      expect(await h.source.start()).toBe(false);
      expect(h.environment.getUserMedia).not.toHaveBeenCalled();
      expect(h.engine.snapshot().signalStatus.camera).toMatchObject({ status: "unsupported",
        reason: "camera-secure-context-required" });
    } finally { vi.unstubAllGlobals(); }
  });
  it("tracks changing callback frames through the real capture boundary without creating a pose", async () => {
    const h = fixture(); expect(await h.source.start()).toBe(true);
    h.fire(0); h.fire(0.05, 3, 2);
    const observations = h.featureEvents().map(event => event.cameraObservation.features!);
    expect(observations.map(result => result.state)).toEqual(["seeded", "tracked"]);
    expect(observations[1].provenance?.frameId).toBe(observations[0].provenance?.frameId);
    expect(observations[1].provenance?.callbackFrameId).not.toBe(observations[0].provenance?.callbackFrameId);
    expect(observations[1].quality.retained).toBeGreaterThanOrEqual(8);
    const errors = observations[1].tracks.map(t => Math.hypot(t.to.x - t.from.x - 3, t.to.y - t.from.y - 2)).sort((a, b) => a - b);
    expect(errors[Math.floor(errors.length / 2)]).toBeLessThan(0.25);
    expect(h.engine.snapshot().signalStatus.camera?.status).toBe("available");
    expect(h.engine.snapshot().availableProviderIds).toEqual([]);
    expect(h.engine.snapshot().localPose).toBeNull(); expect(h.engine.snapshot().pageEstimate).toBeNull();
    expect(observations[1].metricPose).toBeNull(); expect(observations[1].walkingHeadingRad).toBeNull();
    expect(observations[1].provenance?.captureClock).toBeNull();
    expect(observations[1].provenance?.nativeFrameId).toBeNull();
    await h.source.stop(); expect(h.track.stop).toHaveBeenCalledOnce(); expect(h.callbacks.size).toBe(0);
  });
  it("saves bounded local provenance/correspondences without any image bytes or fabricated clock mapping", async () => {
    const h = fixture(); await h.source.start(); h.fire(0); h.fire(0.05, 3, 2);
    const record = h.featureEvents().at(-1)!;
    expect(record.clock).toMatchObject({ semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null });
    expect(record.cameraObservation.features?.provenance?.mediaClock).toMatchObject({ unit: "s", value: 0.05 });
    expect(record.cameraObservation.image?.expectedDisplayClock?.semantics).toBe("expected-display-prediction");
    const saved = JSON.stringify(h.journal.export());
    expect(saved).toContain("pixel-correspondences-only");
    for (const forbidden of ['"data":', '"settings":', '"deviceId":']) expect(saved).not.toContain(forbidden);
    expect(h.journal.export().counts.serializationFailures).toBe(0);
    expect(saved.length).toBeLessThan(100_000); await h.source.stop();
  });
  it("invalidates hidden source epochs and reseeds instead of bridging an unobserved interval", async () => {
    const h = fixture(); await h.source.start(); h.fire(0); h.fire(0.05, 3, 2);
    const oldEpoch = h.featureEvents().at(-1)!.cameraObservation.features!.provenance!.epoch;
    h.visibility.hidden = true; h.visibility.dispatchEvent(new Event("visibilitychange")); h.fire(0.1, 6, 4);
    expect(h.featureEvents()).toHaveLength(2); expect(h.engine.snapshot().signalStatus.camera?.status).toBe("unknown");
    h.visibility.hidden = false; h.visibility.dispatchEvent(new Event("visibilitychange")); h.fire(0.15, 9, 6);
    const recovered = h.featureEvents().at(-1)!.cameraObservation.features!;
    expect(recovered.state).toBe("seeded"); expect(recovered.provenance?.epoch).not.toBe(oldEpoch);
    await h.source.stop();
  });
  it("keeps repeated pixels unknown and does not reset active tracking when start is repeated", async () => {
    const h = fixture(); await h.source.start(); h.fire(0);
    expect(await h.source.start()).toBe(false);
    h.fire(0.05, 3, 2); expect(h.featureEvents().at(-1)?.cameraObservation.features?.state).toBe("tracked");
    h.fire(0.1, 3, 2);
    expect(h.featureEvents().at(-1)?.cameraObservation.features?.reason).toBe("repeated-pixels-capture-freshness-unknown");
    expect(h.engine.snapshot().signalStatus.camera).toMatchObject({ status: "unknown",
      reason: "repeated-pixels-capture-freshness-unknown" });
    expect(h.engine.snapshot().localPose).toBeNull(); await h.source.stop();
  });
});
