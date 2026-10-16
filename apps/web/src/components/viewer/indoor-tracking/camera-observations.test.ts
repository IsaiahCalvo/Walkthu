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
function fixture(journalLimits?: { maxEvents?: number; maxBytes?: number }) {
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
  let at = 1000; let image: Uint8ClampedArray = pixels();
  const environment: BrowserCameraFrameEnvironment = { secureContext: true,
    getUserMedia: vi.fn(async () => stream), createVideo: () => video,
    createCanvas: () => ({ width: 0, height: 0, getContext: () => ({
      clearRect() {}, drawImage() {}, getImageData: () => ({ data: image }),
    }) }), performanceNow: () => at, requestAnimationFrame: () => 0,
    cancelAnimationFrame() {}, document: visibility };
  const engine = new IndoorTrackingEngine("authored-camera-integration");
  const journal = new IndoorSessionJournal("authored-camera-integration", journalLimits);
  const events: CameraObservationEvent[] = [];
  const onFeatures = vi.fn();
  let eventHook: ((event: CameraObservationEvent) => void) | undefined;
  const source = createCameraObservations({ environment, nowSessionMs: () => at - 900,
    timeOriginPerformanceMs: 900, onEvent: event => {
      events.push(event); journal.append(event, engine.accept(event)); eventHook?.(event);
    }, onFeatures });
  const fire = (time: number, dx = 0, dy = 0, replacement?: Uint8ClampedArray) => {
    at = 1000 + time * 1000; image = replacement ?? pixels(dx, dy);
    const [id, callback] = callbacks.entries().next().value!; callbacks.delete(id);
    callback(at - 1, { mediaTime: time, presentationTime: at - 4, expectedDisplayTime: at + 10 });
  };
  const featureEvents = () => events.filter(event => event.cameraObservation.features !== null);
  return { source, fire, events, featureEvents, journal, engine, track, visibility, callbacks, environment, onFeatures,
    setEventHook(hook: typeof eventHook) { eventHook = hook; } };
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


describe("actual viewer camera consumer journals current feature identities", () => {
  it("joins real frontend tracks into current-time IDs with raw diagnostics and physical unknowns", async () => {
    const h = fixture(); await h.source.start(); h.fire(0); h.fire(.05, 3, 2); h.fire(.10, 6, 4);
    const [seed, first, next] = h.featureEvents().map(event => event.cameraObservation);
    expect(seed.featureObservations).toMatchObject({ state: "seeded", observations: [] });
    const a = first.featureObservations!, b = next.featureObservations!;
    expect(a.state).toBe("observed"); expect(b.state).toBe("observed"); expect(a.streamId).toBe(b.streamId);
    const previous = new Map(a.observations.map(point => [`${point.x}:${point.y}`, point.featureId]));
    expect(b.observations.map(point => point.featureId)).toEqual(next.features!.tracks.map(track => previous.get(`${track.from.x}:${track.from.y}`)));
    for (const observation of [first, next]) {
      const current = observation.featureObservations!;
      expect(current.observations.map(({ x, y }) => ({ x, y }))).toEqual(observation.features!.tracks.map(track => track.to));
      expect(current.observationWatermark?.provenance).toEqual(observation.features!.provenance);
      expect(current.consumedWatermark).toEqual(current.observationWatermark);
      expect(current.observations.length).toBeLessThanOrEqual(80);
      expect(new Set(current.observations.map(point => point.featureId)).size).toBe(current.observations.length);
      expect(current).toMatchObject({ acquisitionQualification: "unknown", nativeFrameIdentity: "unknown",
        cameraCalibration: null, cameraImuExtrinsics: null, metricPose: null, walkingHeadingRad: null, walkingState: "unknown" });
      expect(observation.backendConsumedObservationWatermark).toBeNull(); expect(observation.vioWorldFrameId).toBeNull();
      expect(current.provenance?.receiptClock).toMatchObject({ semantics: "receipt-only", acquisitionQualified: false });
      expect(current.provenance?.captureClock).toBeNull();
      expect(observation.image?.intrinsics).toBeNull(); expect(observation.image?.extrinsics).toBeNull();
    }
    const saved = h.journal.export();
    const raw = saved.records.map(record => record.rawEvent as unknown as CameraObservationEvent);
    expect(raw.filter(event => event.cameraObservation.featureObservations?.state === "observed")).toHaveLength(2);
    expect(saved.counts.serializationFailures).toBe(0); expect(JSON.stringify(saved)).toContain('"featureId":');
    for (const forbidden of ['"data":', '"settings":', '"deviceId":', '"provider-pose"']) expect(JSON.stringify(saved)).not.toContain(forbidden);
    expect(h.engine.snapshot().availableProviderIds).toEqual([]);
    expect(h.engine.snapshot().localPose).toBeNull(); expect(h.engine.snapshot().pageEstimate).toBeNull();
    expect(h.engine.snapshot().signalStatus.vio?.status).not.toBe("available"); await h.source.stop();
  });

  it("journals hidden-source retirement and fresh IDs after reseeding", async () => {
    const h = fixture(); await h.source.start(); h.fire(0); h.fire(.05, 3, 2);
    const before = h.featureEvents().at(-1)!.cameraObservation.featureObservations!;
    h.visibility.hidden = true; h.visibility.dispatchEvent(new Event("visibilitychange"));
    const lost = h.events.at(-1)!.cameraObservation;
    expect(lost.featureObservations).toBeNull();
    expect(lost.featureContinuity).toEqual({ streamId: before.streamId,
      retiredFeatureIds: before.observations.map(point => point.featureId), reason: "camera-document-hidden" });
    h.visibility.hidden = false; h.visibility.dispatchEvent(new Event("visibilitychange"));
    h.fire(.1, 6, 4); h.fire(.15, 9, 6);
    const resumed = h.featureEvents().at(-1)!.cameraObservation.featureObservations!;
    expect(resumed.state).toBe("observed"); expect(resumed.streamId).toBe(before.streamId);
    expect(resumed.provenance?.epoch).not.toBe(before.provenance?.epoch);
    expect(resumed.observations.every(point => point.lineage === "new" && point.featureId > Math.max(...before.observations.map(value => value.featureId)))).toBe(true);
    expect(h.engine.snapshot().localPose).toBeNull(); await h.source.stop();
  });

  it("retires identities on rejected presentation frames instead of bridging a missing image", async () => {
    const h = fixture(); await h.source.start(); h.fire(0); h.fire(.05, 3, 2);
    const before = h.featureEvents().at(-1)!.cameraObservation.featureObservations!;
    h.fire(.05, 6, 4);
    expect(h.events.at(-1)!.cameraObservation.featureContinuity).toMatchObject({ reason: "camera-duplicate-presentation-frame",
      retiredFeatureIds: before.observations.map(point => point.featureId) });
    h.fire(.1, 6, 4);
    expect(h.featureEvents().at(-1)!.cameraObservation.featureObservations?.state).toBe("seeded");
    h.fire(.15, 9, 6);
    expect(h.featureEvents().at(-1)!.cameraObservation.featureObservations!.observations.every(point => point.lineage === "new")).toBe(true);
    await h.source.stop();
  });

  it("retains texture-loss diagnostics and retires old IDs without inventing a pose", async () => {
    const h = fixture(); await h.source.start(); h.fire(0); h.fire(.05, 3, 2);
    const before = h.featureEvents().at(-1)!.cameraObservation.featureObservations!;
    h.fire(.1, 0, 0, new Uint8ClampedArray(160 * 120 * 4));
    const lost = h.featureEvents().at(-1)!.cameraObservation;
    expect(lost.features?.state).toBe("unknown"); expect(lost.featureObservations?.state).toBe("unknown");
    expect(lost.featureObservations?.observations).toEqual([]);
    expect(lost.featureObservations?.retiredFeatureIds).toEqual(before.observations.map(point => point.featureId));
    expect(lost.featureObservations?.consumedWatermark?.inputReadAttempt).toBe(lost.features!.readAttempt);
    expect(h.engine.snapshot().signalStatus.camera?.status).toBe("unknown");
    h.fire(.15, 9, 6); h.fire(.2, 12, 8);
    expect(h.featureEvents().at(-1)!.cameraObservation.featureObservations?.state).toBe("observed"); await h.source.stop();
  });

  it("creates a fresh tracker scope on restart and ignores callbacks saved from a disposed source", async () => {
    const h = fixture(); await h.source.start(); h.fire(0); h.fire(.05, 3, 2);
    const before = h.featureEvents().at(-1)!.cameraObservation.featureObservations!;
    const oldCallback = h.callbacks.values().next().value!;
    await h.source.stop();
    expect(h.events.at(-1)!.cameraObservation.featureContinuity?.retiredFeatureIds).toEqual(before.observations.map(point => point.featureId));
    await h.source.start(); h.fire(.2, 12, 8); h.fire(.25, 15, 10);
    const after = h.featureEvents().at(-1)!.cameraObservation.featureObservations!;
    expect(after.state).toBe("observed"); expect(after.streamId).not.toBe(before.streamId); expect(after.inputReadAttempt).toBe(1);
    const saved = JSON.stringify(h.journal.export()), count = h.onFeatures.mock.calls.length;
    oldCallback(1400, { mediaTime: .4, presentationTime: 1399 });
    expect(JSON.stringify(h.journal.export())).toBe(saved); expect(h.onFeatures).toHaveBeenCalledTimes(count);
    expect(h.engine.snapshot().signalStatus.camera?.status).toBe("available"); await h.source.stop();
  });

  it("preserves a pending start scope and does not revive it after stop", async () => {
    const h = fixture(); let resolve!: (stream: BrowserCameraStream) => void;
    const pending = new Promise<BrowserCameraStream>(done => { resolve = done; });
    h.environment.getUserMedia = vi.fn(() => pending);
    const start = h.source.start();
    expect(await h.source.start()).toBe(false); expect(h.environment.getUserMedia).toHaveBeenCalledOnce();
    await h.source.stop(); resolve({ getTracks: () => [h.track], getVideoTracks: () => [h.track] });
    expect(await start).toBe(false); expect(h.source.isRunning()).toBe(false);
    expect(h.featureEvents()).toHaveLength(0); expect(h.callbacks.size).toBe(0);
    expect(await h.source.start()).toBe(true); h.fire(.2, 12, 8); h.fire(.25, 15, 10);
    expect(h.featureEvents().at(-1)!.cameraObservation.featureObservations?.state).toBe("observed"); await h.source.stop();
  });

  it("suppresses a stale UI callback when the journal consumer stops capture synchronously", async () => {
    const h = fixture(); await h.source.start(); h.fire(0);
    h.setEventHook(event => { if (event.cameraObservation.featureObservations?.state === "observed") void h.source.stop(); });
    h.fire(.05, 3, 2);
    expect(h.source.isRunning()).toBe(false); expect(h.onFeatures).toHaveBeenCalledTimes(1);
    expect(h.engine.snapshot().signalStatus.camera?.status).toBe("unknown");
    expect(h.events.at(-1)!.cameraObservation.featureContinuity?.retiredFeatureIds.length).toBeGreaterThanOrEqual(8);
  });

  it("bounds journal retention with explicit eviction rather than claiming a complete feature trace", async () => {
    const h = fixture({ maxEvents: 6, maxBytes: 64 * 1024 }); await h.source.start();
    for (let index = 0; index < 18; index++) h.fire(index * .05, index, 0);
    const exported = h.journal.export();
    expect(exported.counts.retainedEvents).toBeLessThanOrEqual(6); expect(exported.counts.retainedBytes).toBeLessThanOrEqual(64 * 1024);
    expect(exported.counts.evictedEvents).toBeGreaterThan(0); expect(exported.gaps.recent.length).toBeGreaterThan(0);
    expect(exported.counts.serializationFailures).toBe(0); expect(exported.counts.limitExceededEvents).toBe(0);
    expect(exported.records.some(record => (record.rawEvent as unknown as CameraObservationEvent).cameraObservation.featureObservations?.state === "observed")).toBe(true);
    await h.source.stop();
  });
});
