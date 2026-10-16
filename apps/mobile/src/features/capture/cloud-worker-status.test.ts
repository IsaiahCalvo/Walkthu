// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { createCloudWorkerStatus, initialCloudWorkerStatus } from "./cloud-worker-status";
import type { NativeWorkerState } from "../../../../../experiments/native-worker-vio/processor.mjs";
import { createNativeWorkerProcessor } from "../../../../../experiments/native-worker-vio/processor.mjs";
import { createNativeProfile } from "../../../../../experiments/native-worker-vio/profile.mjs";
import { createImuSynchronizer } from "../../../../../experiments/native-worker-vio/imu.mjs";
import { prior, declaration, frame, initial } from "../../../../../experiments/native-worker-vio/fixtures.mjs";
import type { IndoorCaptureDiagnostics } from "./IndoorCaptureSession";

const state = (patch: Partial<NativeWorkerState> = {}): NativeWorkerState => ({ phase: "ready", reason: "actual-worker-ready-awaiting-bracketed-source",
  generation: 0, startupFramesNotAdmitted: 1, startupImuRecordsUnknown: 0, completedFrames: 0,
  nativeQualified: false, metricPose: null, graphHealth: null, continuityQualified: null, conditionalEligible: false, lastBackend: null, ...patch });
const capture = (patch: Partial<IndoorCaptureDiagnostics> = {}): IndoorCaptureDiagnostics => ({ counterScope: "controller-instance-lifetime", generation: 1,
  phase: "capturing", active: true, framesAccepted: 1, imuBatchesAccepted: 1, imuSamplesAccepted: 7, auxiliaryBatchesAccepted: 0,
  transportAckSuccesses: 0, transportAckFailures: 0, frameAckSuccesses: 0, imuAckSuccesses: 0, auxiliaryAckSuccesses: 0, ...patch });
const backend = () => ({ actualConsumedNs: "9007199254740995", backendConsumedGridTimes: ["9007199254740993", "9007199254740995"],
  rawSourceClock: "must-not-export", conditionalCandidate: { xM: 123, targetNs: "must-not-export" } });
const deferred = <T,>() => { let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; }); return { promise, resolve, reject }; };

describe("primitive Worker status boundary", () => {
  it("starts unobserved and never infers initialization from a mounted session", () => {
    expect(initialCloudWorkerStatus()).toMatchObject({ phase: "idle", kernelReadyObserved: false, generation: null,
      completedFrames: null, transportAckSuccesses: null, lastConsumedDerivedGridRecords: null, imuAbiCommandCount: null });
  });
  it("copies only allowlisted primitives from the current fulfilled-state summary", () => {
    const d = createCloudWorkerStatus(), raw = backend();
    const result = d.worker(state({ completedFrames: 1, lastBackend: raw }));
    expect(result).toMatchObject({ kernelReadyObserved: true, completedFrames: 1, lastConsumedDerivedGridRecords: 2,
      imuAbiCommandCount: null, nativeQualified: false, metricPose: null });
    expect(Object.isFrozen(result)).toBe(true); expect(Object.values(result).every(value => value === null || ["string", "number", "boolean"].includes(typeof value))).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/must-not-export|targetNs|xM|rawSourceClock|conditionalCandidate/);
    raw.backendConsumedGridTimes.push("9007199254740996"); expect(result.lastConsumedDerivedGridRecords).toBe(2); expect(Object.isFrozen(raw)).toBe(false);
  });
  it("does not relabel queued/unknown IMU or completed frontend counts as ABI command counts", () => {
    const d = createCloudWorkerStatus(); expect(d.worker(state({ completedFrames: 5 })).lastConsumedDerivedGridRecords).toBeNull();
    expect(d.snapshot().imuAbiCommandCount).toBeNull(); expect(d.snapshot().startupImuRecordsUnknown).toBe(0);
  });
  it.each([{ times: ["1", "1"] }, { times: ["2", "1"] }, { times: ["9007199254740996"] }, { times: [1] }, { times: ["not-ns"] }])("keeps malformed/unordered/unconsumed grid metadata unknown: %j", ({ times }) => {
    const d = createCloudWorkerStatus(); const b = backend();
    expect(d.worker(state({ completedFrames: 1, lastBackend: { ...b, backendConsumedGridTimes: times } })).lastConsumedDerivedGridRecords).toBeNull();
  });
  it("ignores older generations and fails closed on same-generation counter rollback", () => {
    const d = createCloudWorkerStatus(); d.worker(state({ generation: 2, completedFrames: 3, lastBackend: backend() }));
    expect(d.worker(state({ generation: 1, completedFrames: 99 })).completedFrames).toBe(3);
    expect(d.worker(state({ generation: 2, completedFrames: 2 }))).toMatchObject({ phase: "failed", kernelReadyObserved: false });
    expect(d.worker(state({ generation: 2, completedFrames: 4 })).phase).toBe("failed");
    expect(d.worker(state({ generation: 3, phase: "waiting-host" }))).toMatchObject({ kernelReadyObserved: false, completedFrames: 0, lastConsumedDerivedGridRecords: null });
  });
  it("redacts unrecognized reasons instead of exposing exception text or identifiers", () => {
    const result = createCloudWorkerStatus().worker(state({ phase: "failed", reason: "private-camera-id:123 /file/path" }));
    expect(result.reason).toBe("worker-failure-unclassified"); expect(JSON.stringify(result)).not.toContain("private-camera");
  });
  it("retirement permanently rejects late worker and capture callbacks for that owner", () => {
    const d = createCloudWorkerStatus(); d.worker(state({ completedFrames: 1, lastBackend: backend() })); d.capture(capture({ transportAckSuccesses: 1, frameAckSuccesses: 1 }));
    const ended = d.retire("basalt-camera-stopped");
    expect(ended).toMatchObject({ phase: "retired", kernelReadyObserved: false, lastConsumedDerivedGridRecords: null, transportAckSuccesses: null, transportAckFailures: null });
    expect(d.worker(state({ generation: 10 }))).toBe(ended); expect(d.capture(capture({ transportAckSuccesses: 999 }))).toBe(ended);
  });
  it("keeps actual ACK successes and failures separate and rejects unsafe/rolling-back counters", () => {
    const d = createCloudWorkerStatus(); d.capture(capture({ transportAckSuccesses: 1, frameAckSuccesses: 1, transportAckFailures: 2 }));
    expect(d.snapshot()).toMatchObject({ transportAckSuccesses: 1, transportAckFailures: 2, captureGeneration: 1 });
    expect(d.capture(capture({ transportAckSuccesses: 0, transportAckFailures: 2 })).phase).toBe("failed");
    expect(createCloudWorkerStatus().capture(capture({ transportAckSuccesses: Number.MAX_SAFE_INTEGER + 1 })).phase).toBe("failed");
  });
  it("does not mistake IMU-only ACK success for a completed camera ACK", () => {
    const d = createCloudWorkerStatus();
    expect(d.capture(capture({ transportAckSuccesses: 1, imuAckSuccesses: 1 }))).toMatchObject({ transportAckSuccesses: 1, frameAckSuccesses: 0, imuAckSuccesses: 1 });
    expect(d.capture(capture({ transportAckSuccesses: 1, frameAckSuccesses: 1, imuAckSuccesses: 1 })).phase).toBe("failed");
  });
});

function actualProcessorBoundary() {
  const profile = createNativeProfile(prior(), declaration(), "{}");
  const init = deferred<unknown>(), process = deferred<unknown>(), diagnostics = createCloudWorkerStatus();
  const mirror = createImuSynchronizer(profile); let phase = "capable";
  const client = { snapshot: () => ({ phase }), close() { phase = "closed"; },
    initialize() { phase = "initializing"; return init.promise.then(value => { phase = "ready"; return value; }); },
    async process(packet: unknown) {
      await process.promise;
      const input = packet as { rawImuBatches: unknown[]; frame: { sourceClock: { value: string } }; sequence: number };
      for (const batch of input.rawImuBatches) mirror.ingest(batch);
      const prepared = mirror.prepare(input.frame.sourceClock.value); if (!prepared) throw Error("authored-missing-source");
      const actualConsumedNs = prepared.grid.at(-1)!.sourceNs;
      return { sequence: input.sequence, nativeQualified: false, metricPose: null,
        diagnostic: { state: "seeded", reason: "authored-client-contract-only", observations: 0, frontendProcessed: true },
        backend: { actualConsumedNs, ...mirror.commit(actualConsumedNs), conditionalEligible: false, graphHealth: null, continuityQualified: null } };
    } };
  const processor = createNativeWorkerProcessor<unknown, unknown>({ getClient: () => client, deriveProfile: () => profile,
    moduleUrl: "http://127.0.0.1/reactor.wasm", nowMs: () => 0, onState: value => { diagnostics.worker(value); } });
  return { processor, diagnostics, init, process, profile };
}
describe("real processor promise/lifecycle with authored client ABI seam; no numerical proof", () => {
  it("observes ready only after initialization fulfills, and completed IMU/frame only after processing fulfills", async () => {
    const s = actualProcessorBoundary();
    await s.processor.processFrame(frame(s.profile)); s.processor.processImu(initial());
    expect(s.diagnostics.snapshot()).toMatchObject({ phase: "initializing", kernelReadyObserved: false, completedFrames: 0, startupImuRecordsUnknown: 7 });
    s.init.resolve({ ready: true }); await Promise.resolve(); await Promise.resolve();
    expect(s.diagnostics.snapshot()).toMatchObject({ phase: "ready", kernelReadyObserved: true, completedFrames: 0, lastConsumedDerivedGridRecords: null });
    s.processor.processImu(initial()); const pending = s.processor.processFrame(frame(s.profile));
    expect(s.diagnostics.snapshot().completedFrames).toBe(0);
    s.process.resolve({}); await pending;
    expect(s.diagnostics.snapshot()).toMatchObject({ completedFrames: 1, lastConsumedDerivedGridRecords: 3, imuAbiCommandCount: null, metricPose: null });
    s.processor.reset();
  });
  it("records actual rejected initialization and ignores its old completion after reset", async () => {
    const failed = actualProcessorBoundary(); await failed.processor.processFrame(frame(failed.profile)); failed.init.reject(Error("authored-failure"));
    await Promise.resolve(); await Promise.resolve(); expect(failed.diagnostics.snapshot()).toMatchObject({ phase: "failed", kernelReadyObserved: false, completedFrames: 0 });
    failed.processor.reset();
    const stale = actualProcessorBoundary(); await stale.processor.processFrame(frame(stale.profile)); stale.processor.reset();
    stale.init.resolve({ ready: true }); await Promise.resolve(); await Promise.resolve();
    expect(stale.diagnostics.snapshot()).toMatchObject({ phase: "waiting-host", generation: 1, kernelReadyObserved: false, completedFrames: 0 });
  });
});
