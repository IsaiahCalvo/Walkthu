import { describe, expect, it, vi } from "vitest";
import { IndoorSessionJournal, IndoorTrackingEngine } from "@walkthrough/shared";
import { createBrowserMotionObservations, type BrowserMotionEnvironment, type BrowserMotionObservationEvent, type BrowserMotionSample } from "./browser-motion-observations";

const reading = (timeStamp = 100): BrowserMotionSample => ({ timeStamp, interval: 16.6667,
  acceleration: { x: 0, y: -1.25, z: 2 }, accelerationIncludingGravity: { x: .5, y: 9.81, z: -2 },
  rotationRate: { alpha: 180, beta: -90, gamma: .25 } });
function deferred() { let resolve!: (value: string) => void; const promise = new Promise<string>(done => { resolve = done; }); return { promise, resolve }; }
function harness(overrides: Partial<BrowserMotionEnvironment> = {}) {
  const listeners = new Set<(sample: BrowserMotionSample) => void>(), visibility = new Set<() => void>();
  let hidden = false, at = 2000;
  const events: BrowserMotionObservationEvent[] = [];
  const environment: BrowserMotionEnvironment = { secureContext: true, supported: true, performanceNow: () => at,
    addMotionListener: listener => { listeners.add(listener); }, removeMotionListener: listener => { listeners.delete(listener); },
    visibility: { hidden: () => hidden, addListener: listener => { visibility.add(listener); }, removeListener: listener => { visibility.delete(listener); } }, ...overrides };
  const source = createBrowserMotionObservations({ environment, nowSessionMs: () => at - 1000, onEvent: event => { events.push(event); } });
  return { source, events, listeners, visibility, environment,
    emit(sample = reading()) { for (const listener of [...listeners]) listener(sample); },
    show(value: boolean) { hidden = !value; for (const listener of [...visibility]) listener(); },
    advance() { at += 20; }, samples: () => events.filter(event => event.motionObservation.sample !== null) };
}

describe("opt-in browser device-motion observations", () => {
  it("probes capabilities without permission or listener registration", () => {
    const requestPermission = vi.fn(async () => "granted"), h = harness({ requestPermission });
    expect(h.source.probe()).toBe(true); expect(requestPermission).not.toHaveBeenCalled();
    expect(h.listeners.size).toBe(0); expect(h.events.map(e => e.status)).toEqual(["unknown", "unknown"]);
  });
  it.each([{ secureContext: false }, { supported: false }])("reports unsupported and never requests permission for %j", async options => {
    const requestPermission = vi.fn(async () => "granted"), h = harness({ ...options, requestPermission });
    expect(await h.source.start()).toBe(false); expect(requestPermission).not.toHaveBeenCalled();
    expect(h.events.every(event => event.status === "unsupported")).toBe(true); expect(h.listeners.size).toBe(0);
  });
  it("requests permission synchronously before returning its start promise", async () => {
    const pending = deferred(), requestPermission = vi.fn(() => pending.promise), h = harness({ requestPermission });
    const started = h.source.start(); expect(requestPermission).toHaveBeenCalledOnce(); expect(h.listeners.size).toBe(0);
    expect(await h.source.start()).toBe(false); pending.resolve("granted"); expect(await started).toBe(true);
    expect(h.listeners.size).toBe(1); expect(h.events.at(-1)?.status).toBe("unknown");
  });
  it("preserves a denied permission and rejected permission without listeners", async () => {
    for (const requestPermission of [async () => "denied", async () => { throw new DOMException("denied", "NotAllowedError"); }]) {
      const h = harness({ requestPermission }); expect(await h.source.start()).toBe(false);
      expect(h.events.at(-1)).toMatchObject({ status: "denied", motionObservation: { permission: "denied", sample: null } });
      expect(h.listeners.size).toBe(0);
    }
  });
  it("reports malformed permission answers as failed rather than denied", async () => {
    const h = harness({ requestPermission: async () => "unexpected" });
    expect(await h.source.start()).toBe(false); expect(h.events.at(-1)).toMatchObject({ status: "failed", reason: "motion-invalid-permission-response" });
    expect(h.listeners.size).toBe(0);
  });
  it("cleans up a source whose listener registration fails", async () => {
    const h = harness({ addMotionListener() { throw Error("registration failed"); } });
    expect(await h.source.start()).toBe(false); expect(h.source.isRunning()).toBe(false);
    expect(h.visibility.size).toBe(0); expect(h.events.at(-1)?.status).toBe("failed");
  });
  it("cancels pending permission and cannot attach or overwrite a stopped source", async () => {
    const pending = deferred(), h = harness({ requestPermission: () => pending.promise });
    const started = h.source.start(); h.source.stop(); const count = h.events.length;
    pending.resolve("granted"); expect(await started).toBe(false); expect(h.events.length).toBe(count);
    expect(h.listeners.size).toBe(0); expect(h.source.isRunning()).toBe(false);
  });
  it.each(["old-first", "new-first"])("restarts after cancelled permission and ignores both stale resolution orders: %s", async order => {
    const old = deferred(), fresh = deferred(); const request = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const h = harness({ requestPermission: request }); const first = h.source.start(); h.source.stop();
    const second = h.source.start(); expect(request).toHaveBeenCalledTimes(2);
    if (order === "old-first") { old.resolve("granted"); expect(await first).toBe(false); expect(h.listeners.size).toBe(0); expect(await h.source.start()).toBe(false); }
    fresh.resolve("granted"); expect(await second).toBe(true); h.emit(); const count = h.events.length;
    if (order === "new-first") { old.resolve("denied"); expect(await first).toBe(false); }
    expect(h.events.length).toBe(count); expect(h.listeners.size).toBe(1); expect(h.events.at(-1)!.motionObservation.permission).toBe("granted");
  });
  it("retains original units, nullable axes, clocks and independent owned snapshots", async () => {
    const h = harness(); await h.source.start(); const raw = reading(); h.emit(raw);
    const [a, g] = h.samples(); expect(a.status).toBe("available"); expect(g.status).toBe("available");
    expect(a.motionObservation.sample).toMatchObject({ acceleration: { x: 0, y: -1.25, z: 2 },
      accelerationIncludingGravity: { x: .5, y: 9.81, z: -2 }, rotationRate: { alpha: 180, beta: -90, gamma: .25 },
      interval: 16.6667, eventTimeStamp: 100, units: { acceleration: "m/s2", rotationRate: "deg/s", interval: "ms" } });
    expect(a.clock).toMatchObject({ value: 2000, semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null });
    expect(a.motionObservation.sourceEventClock!.epoch).toBe(a.motionObservation.epoch);
    expect(a.motionObservation.sourceEventClock).toMatchObject({ value: 100, semantics: "event-timestamp-not-qualified-acquisition", domain: "unknown", mappedSessionMs: null });
    raw.rotationRate!.alpha = 2; a.motionObservation.sample!.rotationRate.alpha = 3;
    expect(g.motionObservation.sample!.rotationRate.alpha).toBe(180);
    expect(g.motionObservation).toMatchObject({ acquisitionQualified: false, pairedNativeImuSample: null, backendInput: null,
      backendConsumedWatermark: null, metricPose: null, walkingHeadingRad: null, physicalFloor: null });
  });
  it("does not convert unavailable or partial fields into zero readings", async () => {
    const h = harness(); await h.source.start(); h.emit({ timeStamp: 1, interval: null,
      acceleration: null, accelerationIncludingGravity: { x: null, y: 9.8, z: null }, rotationRate: null });
    const sample = h.samples()[0]; expect(sample.status).toBe("unknown");
    expect(sample.motionObservation.sample!.acceleration).toEqual({ x: null, y: null, z: null });
    expect(sample.motionObservation.sample!.unavailableFields).toContain("acceleration.x");
    expect(h.samples()[1].status).toBe("unknown");
  });
  it("retains finite invalid interval/timestamp and labels nonfinite components explicitly", async () => {
    const h = harness(); await h.source.start(); h.emit({ ...reading(-2), interval: -1, rotationRate: { alpha: NaN, beta: null, gamma: Infinity } });
    expect(h.samples().every(event => event.status === "failed")).toBe(true);
    expect(h.samples()[0].motionObservation.sample).toMatchObject({ eventTimeStamp: -2, interval: -1,
      rotationRate: { alpha: null, beta: null, gamma: null }, timestampOrder: "invalid" });
    expect(h.samples()[0].motionObservation.sample!.invalidFields).toEqual(["rotationRate.alpha", "rotationRate.gamma", "interval", "timeStamp"]);
    expect(() => JSON.stringify(h.samples())).not.toThrow();
  });
  it("preserves equal event times and retires old callbacks after rollback", async () => {
    const h = harness(); await h.source.start(); h.emit(reading(100)); h.emit(reading(100));
    expect(h.samples().at(-1)!.motionObservation.sample!.timestampOrder).toBe("unchanged");
    const old = [...h.listeners][0], oldEpoch = h.samples()[0].motionObservation.epoch;
    h.emit(reading(50)); expect(h.samples().at(-1)!.motionObservation.sample!.timestampOrder).toBe("rollback");
    expect(h.samples().at(-1)!.status).toBe("unknown"); expect(h.samples().at(-1)!.motionObservation.epoch).not.toBe(oldEpoch);
    const count = h.events.length; old(reading(200)); expect(h.events.length).toBe(count);
  });
  it("removes capture while hidden and ignores old callbacks after visibility resume", async () => {
    const h = harness(); await h.source.start(); const old = [...h.listeners][0]; h.emit(); h.show(false);
    expect(h.listeners.size).toBe(0); const count = h.events.length; old(reading(200)); expect(h.events.length).toBe(count);
    h.show(true); expect(h.listeners.size).toBe(1); old(reading(300)); expect(h.events.length).toBe(count + 2);
    h.emit(reading(20)); expect(h.samples().at(-1)!.motionObservation.sample!.timestampOrder).toBe("first");
  });
  it("stops all listeners and restarts with a fresh epoch and stale-generation guard", async () => {
    const h = harness(); await h.source.start(); h.emit(); const old = [...h.listeners][0], oldEpoch = h.samples()[0].motionObservation.epoch;
    h.source.stop(); expect(h.listeners.size).toBe(0); expect(h.visibility.size).toBe(0);
    await h.source.start(); const count = h.events.length; old(reading(900)); expect(h.events.length).toBe(count);
    h.emit(); expect(h.samples().at(-1)!.motionObservation.epoch).not.toBe(oldEpoch);
  });
  it("quarantines a throwing source field and detaches instead of continuing", async () => {
    const h = harness(); await h.source.start(); h.emit({ get acceleration(): undefined { throw Error("sensor failure"); } });
    expect(h.events.at(-1)).toMatchObject({ status: "failed", reason: "motion-sample-read-failed" });
    expect(h.source.isRunning()).toBe(false); expect(h.listeners.size).toBe(0); expect(h.visibility.size).toBe(0);
  });
  it("suppresses the second stale event when a synchronous consumer stops capture", async () => {
    const h = harness();
    const events: BrowserMotionObservationEvent[] = [];
    const source: ReturnType<typeof createBrowserMotionObservations> = createBrowserMotionObservations({ environment: h.environment, nowSessionMs: () => 1,
      onEvent: event => { events.push(event); if (event.motionObservation.sample) source.stop(); } });
    await source.start(); h.emit();
    expect(events.filter(e => e.motionObservation.sample).map(e => e.signal)).toEqual(["acceleration"]);
    expect(events.at(-1)?.reason).toBe("motion-stopped");
  });
  it("feeds the real engine/journal as signals without creating a pose or unbounded storage", async () => {
    const h = harness(), engine = new IndoorTrackingEngine("motion-fixture"), journal = new IndoorSessionJournal("motion-fixture", { maxEvents: 3, maxBytes: 20000 });
    const source = createBrowserMotionObservations({ environment: h.environment, nowSessionMs: () => 1,
      onEvent: event => { journal.append(event, engine.accept(event)); } });
    await source.start(); for (let i = 0; i < 8; i++) h.emit(reading(i));
    expect(engine.snapshot(1)).toMatchObject({ localPose: null, pageEstimate: null, signalStatus: { acceleration: { status: "available" }, gyroscope: { status: "available" } } });
    const saved = journal.export(); expect(saved.records).toHaveLength(3); expect(saved.counts.evictedEvents).toBeGreaterThan(0);
    expect(JSON.stringify(saved)).toContain('"eventTimeStamp":7'); expect(JSON.stringify(saved)).not.toContain('"provider-pose"');
  });
});
