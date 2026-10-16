// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BASALT_OBSERVED_MODULE_SHA256, createBasaltProviderState } from "./basalt-provider-state";
const owner = { sourceClock: "declared-api-clock-family", clockEpoch: "clock-epoch", frameEpoch: "world-epoch", worldEpoch: "world-epoch", reactorHandle: 1, artifactSha256: BASALT_OBSERVED_MODULE_SHA256 };
const declaration = { profileId: "explicit-test-model", profileRestartKey: "current-optical-calibration", allowUnmeasuredExperimentalModel: true, allowConfiguredGravityZUpAssumption: true };
const base = BigInt("10000000000000000");
function fixture(index: number, ids = Array.from({ length: 8 }, (_, i) => i)) {
  const target = (base + BigInt(index) * BigInt(50000000)).toString();
  const consumed = (BigInt(target) + BigInt(2500000)).toString();
  const emission = String(1000000 + index * 1000), receipt = String(1000010 + index * 1000);
  const graph = (after: boolean) => ({
    phase: after ? "after-optimize-and-marginalize" : "existing-before-triangulation-and-optimization",
    source_observation_keys: Math.max(30, ids.length), associated_observation_keys: ids.length,
    invalid_keys: 0, dropped_associated_keys: 0, source_retained_keys: ids.length,
    retained_keys: ids.length, collector_rejected_keys: 0, unique_associated_ids: ids.length,
    active_landmarks: ids.length, active_observations: ids.length, geometric_inlier_verification: null,
    observation_keys: ids.map(id => ({ camera: 0, internal_lmdb_id: id, host_source_ns: base.toString(), host_camera: 0 })),
  });
  return {
    expectedCaptureId: "capture:" + index, expectedTargetNs: target,
    diagnosticOutput: {
      target_ns: target, consumed_imu_ns: consumed, emission_steady_ns: emission, receipt_steady_ns: receipt,
      revision: 0, capture_id: "capture:" + index, source_clock: owner.sourceClock, clock_epoch: owner.clockEpoch,
      frame_epoch: owner.frameEpoch, frame: "Basalt-local-world-from-IMU-body-T_world_imu", units: "m",
      sensor_to_host_mapping: null, native_build: null, physical_up_qualification: null,
      support_count: Math.max(30, ids.length), persistent_ids: Math.max(30, ids.length), pixel_bbox_area_ratio: 0.1,
      source_valid: true, source_integrity_basis: "caller-declared-software-gates-not-native-capture-attestation",
      support_lost: false, synthetic_support_eligible: false, native_qualified_position: false, finite: true,
      graph_health: null, optimizer_health: null, maximum_consumed_imu_gap_ns: "5000000",
      position: [index / 10, index / 5, index / 100], quaternion_wxyz: [1, 0, 0, 0],
      source_support_observer: {
        abi_version: 1, available: true, metadata_complete: true, local_instance_epoch: "1", target_ns: target,
        consumed_raw_imu_ns: consumed, maximum_consumed_raw_gap_ns: "5000000", emission_steady_ns: emission,
        duplicate_events: 0, dropped_events: 0, invalid_event: false, linearization_order_failures: 0,
        callback_faults_before_emit: 0, invalid_raw_clock_events: 0, dropped_frames: 0, source_emission_revision: 0,
        graph_before: graph(false), graph_after: graph(true), optimizer_begin: { attempted: true, active_states: 5 },
        linearizations: [{ iteration: 0, numerically_valid: true, linearization_error: -0.001 }],
        optimizer_finish: { converged: true, terminated: true, iterations: 1, rejected_iterations: 0, source_reason: "", reason_bytes: 0, reason_truncated: false },
        geometric_inlier_verification: null, visual_observability: null, same_world_recovery_qualification: null,
        qualification: "diagnostic-only", native_qualified_position: false, source_clock: owner.sourceClock,
        clock_epoch: owner.clockEpoch, frame_epoch: owner.frameEpoch, reactor_handle: owner.reactorHandle,
        clock_encoding: "exact nonnegative signed-int64 decimal strings; negative internal sentinel is null", unavailable_clock_fields: [],
      },
    },
  };
}
const create = () => createBasaltProviderState(owner, declaration);
function ready() { const state = create(); for (let i = 0; i < 4; i++) state.accept(fixture(i)); return state; }

describe("experimental actual Basalt observer conditional source boundary", () => {
  it("requires current exact existing landmark-host lineage over three supported transitions", () => {
    const state = create(); for (let i = 0; i < 3; i++) expect(state.accept(fixture(i)).candidate).toBeNull();
    const value = state.accept(fixture(3)); expect(value.state).toBe("conditional");
    expect(value.candidate).toMatchObject({ xM: 0.3, upM: 0.03, qualification: "conditional", nativeQualified: false,
      physicalUp: null, walkingHeading: null, reportedErrorM: null, physicalFloor: null,
      geometricInlierVerification: null, visualObservability: null, sameWorldRecoveryQualified: null,
      targetNs: (base + BigInt(150000000)).toString(), continuousLandmarks: 8 });
  });
  it("does not promote finite/converged zero-vision IMU propagation", () => {
    const state = create(); for (let i = 0; i < 20; i++) {
      const value = fixture(i, []); value.diagnosticOutput.support_count = value.diagnosticOutput.persistent_ids = 0;
      value.diagnosticOutput.pixel_bbox_area_ratio = 0;
      value.diagnosticOutput.source_support_observer.graph_before.source_observation_keys = value.diagnosticOutput.source_support_observer.graph_after.source_observation_keys = 0;
      expect(state.accept(value).candidate).toBeNull();
    }
    expect(state.snapshot().state).toBe("waiting");
  });
  it("does not promote new post-triangulation-only landmarks", () => {
    const state = create(); for (let i = 0; i < 10; i++) {
      const input = fixture(i); input.diagnosticOutput.source_support_observer.graph_before = fixture(i, []).diagnosticOutput.source_support_observer.graph_before;
      expect(state.accept(input).candidate).toBeNull();
    }
  });
  it("does not confuse recycled numeric IDs with their old landmark hosts", () => {
    const state = create(); for (let i = 0; i < 10; i++) {
      const input = fixture(i); for (const graph of [input.diagnosticOutput.source_support_observer.graph_before, input.diagnosticOutput.source_support_observer.graph_after])
        for (const row of graph.observation_keys) row.host_source_ns = input.expectedTargetNs;
      expect(state.accept(input).candidate).toBeNull();
    }
  });
  it("does not count two camera observations of one landmark twice", () => {
    const state = create(); for (let i = 0; i < 8; i++) {
      const input = fixture(i, [0, 1, 2, 3]);
      for (const graph of [input.diagnosticOutput.source_support_observer.graph_before, input.diagnosticOutput.source_support_observer.graph_after]) {
        graph.observation_keys.push(...graph.observation_keys.map(row => ({ ...row, camera: 1 })));
        graph.associated_observation_keys = graph.source_retained_keys = graph.retained_keys = graph.active_observations = 8;
      }
      expect(state.accept(input).candidate).toBeNull();
      expect(state.snapshot().state).toBe("waiting");
    }
  });
  it("does not turn a chain of disjoint pairwise supports into temporal landmark continuity", () => {
    const state = create(); const ranges = [[0, 15], [8, 23], [16, 31], [24, 39]];
    for (let i = 0; i < ranges.length; i++) expect(state.accept(fixture(i, Array.from({ length: 16 }, (_, n) => ranges[i][0] + n))).candidate).toBeNull();
  });
  it.each(["current-count", "persistent-count", "pixel-area"] as const)("never promotes a never-supported world with deficient %s", field => {
    const state = create(); for (let i = 0; i < 10; i++) {
      const value = fixture(i);
      if (field === "current-count") {
        value.diagnosticOutput.support_count = value.diagnosticOutput.persistent_ids = 29;
        value.diagnosticOutput.source_support_observer.graph_before.source_observation_keys = value.diagnosticOutput.source_support_observer.graph_after.source_observation_keys = 29;
      }
      if (field === "persistent-count") value.diagnosticOutput.persistent_ids = 29;
      if (field === "pixel-area") value.diagnosticOutput.pixel_bbox_area_ratio = 0.049999999;
      // This is the original reactor's actual pre-support latch semantics.
      expect(value.diagnosticOutput.support_lost).toBe(false);
      expect(state.accept(value)).toMatchObject({ state: "waiting", candidate: null, reason: "original-current-visual-support-insufficient" });
    }
  });
  it("preserves the inclusive original30/30/.05 boundary with mature graph/solver evidence", () => {
    const state = create(); for (let i = 0; i < 4; i++) {
      const value = fixture(i); value.diagnosticOutput.pixel_bbox_area_ratio = 0.05; state.accept(value);
    }
    expect(state.snapshot().state).toBe("conditional");
  });
  it("accepts the actual five-state startup followed by three-state marginalized solves", () => {
    const state = create();
    for (let i = 0; i < 4; i++) {
      const warmup = fixture(i);
      warmup.diagnosticOutput.source_support_observer.optimizer_begin = { attempted: false, active_states: i + 1 };
      warmup.diagnosticOutput.source_support_observer.linearizations = [];
      (warmup.diagnosticOutput.source_support_observer as unknown as Record<string, unknown>).optimizer_finish = null;
      expect(state.accept(warmup)).toMatchObject({ state: "waiting", reason: "optimizer-warmup" });
    }
    for (let i = 4; i < 8; i++) {
      const frame = fixture(i);
      frame.diagnosticOutput.source_support_observer.optimizer_begin.active_states = i === 4 ? 5 : 3;
      const output = state.accept(frame);
      expect(output.state).toBe(i < 7 ? "waiting" : "conditional");
    }
    expect(state.snapshot().candidate).toMatchObject({ continuousLandmarks: 8, consecutiveSupportedEmissions: 3,
      nativeQualified: false, visualObservability: null, physicalUp: null, reportedErrorM: null });
  });
  it("a valid attempted three-state solve cannot replace missing graph lineage", () => {
    const state = create();
    for (let i = 0; i < 8; i++) {
      const frame = fixture(i, []); frame.diagnosticOutput.source_support_observer.optimizer_begin.active_states = i === 0 ? 5 : 3;
      expect(state.accept(frame).candidate).toBeNull();
    }
    expect(state.snapshot().state).toBe("waiting");
  });
  it.each([7, 8])("a complete exhausted solve with %i rejected attempts remains startup-unknown", rejected => {
    const state = create(), exhausted = fixture(0);
    exhausted.diagnosticOutput.source_support_observer.optimizer_finish = {
      converged: false, terminated: false, iterations: 8, rejected_iterations: rejected,
      source_reason: "", reason_bytes: 0, reason_truncated: false,
    };
    expect(state.accept(exhausted)).toMatchObject({ state: "waiting", candidate: null, reason: "optimizer-not-converged" });
    for (let i = 1; i < 5; i++) {
      const frame = fixture(i); frame.diagnosticOutput.source_support_observer.optimizer_begin.active_states = 3;
      state.accept(frame);
    }
    expect(state.snapshot().state).toBe("conditional");
  });
  it("a complete exhausted all-rejected solve still loses an existing candidate", () => {
    const state = ready(), exhausted = fixture(4);
    Object.assign(exhausted.diagnosticOutput.source_support_observer.optimizer_finish,
      { converged: false, terminated: false, iterations: 8, rejected_iterations: 8 });
    expect(state.accept(exhausted)).toMatchObject({ state: "lost", candidate: null, reason: "optimizer-not-converged" });
    expect(state.accept(fixture(5)).state).toBe("lost");
  });
  it("accepts strictly ordered sparse linearization indices after inner LM retries", () => {
    const state = create();
    for (let i = 0; i < 4; i++) {
      const frame = fixture(i), packet = frame.diagnosticOutput.source_support_observer;
      packet.optimizer_begin.active_states = i === 0 ? 5 : 3;
      packet.linearizations.push({ iteration: 2, numerically_valid: true, linearization_error: -0.0005 });
      packet.optimizer_finish.iterations = 3; packet.optimizer_finish.rejected_iterations = 1;
      state.accept(frame);
    }
    expect(state.snapshot().state).toBe("conditional");
  });
  it("a low-support startup frame resets the whole qualifying lineage streak", () => {
    const state = create(); for (let i = 0; i < 3; i++) state.accept(fixture(i));
    const low = fixture(3); low.diagnosticOutput.persistent_ids = 0; expect(state.accept(low).state).toBe("waiting");
    for (let i = 4; i < 7; i++) expect(state.accept(fixture(i)).candidate).toBeNull();
    expect(state.accept(fixture(7)).state).toBe("conditional");
  });
  it("loses an existing candidate on low support even if the backend latch stays false", () => {
    const state = ready(), value = fixture(4); value.diagnosticOutput.pixel_bbox_area_ratio = 0;
    expect(state.accept(value)).toMatchObject({ state: "lost", candidate: null, resetRequired: true });
    expect(state.accept(fixture(5)).state).toBe("lost");
  });
  it.each(["allowUnmeasuredExperimentalModel", "allowConfiguredGravityZUpAssumption"] as const)("requires explicit %s rather than default authority", key => {
    const state = createBasaltProviderState(owner, { ...declaration, [key]: false });
    for (let i = 0; i < 5; i++) expect(state.accept(fixture(i)).candidate).toBeNull();
  });
  it("pins the actual observed module, not the old graph-null artifact", () => {
    expect(() => createBasaltProviderState({ ...owner, artifactSha256: "old-module" }, declaration)).toThrow("observed-artifact");
  });
  it("does not mutate or alias caller frames or earlier snapshots", () => {
    const state = create(); const input = fixture(0); state.accept(input);
    input.diagnosticOutput.source_support_observer.graph_after.observation_keys[0].internal_lmdb_id = 999;
    for (let i = 1; i <= 3; i++) state.accept(fixture(i)); const snapshot = state.snapshot();
    expect(Object.isFrozen(snapshot.candidate?.quaternionWxyz)).toBe(true);
    state.accept(fixture(4)); expect(snapshot.candidate?.captureId).toBe("capture:3");
  });
  it("whitelists owner fields so extra input properties cannot forge authority", () => {
    const input = { ...owner, nativeQualified: true, physicalUp: "fabricated", mutableExtra: {} };
    const state = createBasaltProviderState(input, declaration); for (let i = 0; i < 4; i++) state.accept(fixture(i));
    expect(state.snapshot().candidate).toMatchObject({ nativeQualified: false, physicalUp: null });
    expect(state.snapshot().candidate).not.toHaveProperty("mutableExtra");
  });
  it("is causal under arbitrary later source mutation", () => {
    const prefix = create(), complete = create(), expected = [];
    for (let i = 0; i < 4; i++) expected.push(prefix.accept(fixture(i)));
    for (let i = 0; i < 4; i++) expect(complete.accept(fixture(i))).toEqual(expected[i]);
    const future = fixture(4); future.diagnosticOutput.position = [900, -500, 300]; complete.accept(future);
    expect(prefix.snapshot()).toEqual(expected[3]);
  });
  it("retains complete geometry uncertainty even with apparently coherent graph and solver", () => {
    // These diagnostics cannot establish correct matches or metric accuracy.
    const value = ready().snapshot(); expect(value.candidate?.geometricInlierVerification).toBeNull();
    expect(value.candidate?.visualObservability).toBeNull(); expect(value.physicalAccuracy).toBeNull();
  });
  const faults: [string, (value: ReturnType<typeof fixture>) => void][] = [
    ["legacy missing observer", v => { delete (v.diagnosticOutput as Partial<typeof v.diagnosticOutput>).source_support_observer; }],
    ["unknown metadata", v => { v.diagnosticOutput.source_support_observer.metadata_complete = false; }],
    ["wrong expected target", v => { v.expectedTargetNs = "1"; }],
    ["wrong capture", v => { v.expectedCaptureId = "old"; }],
    ["source loss", v => { v.diagnosticOutput.support_lost = true; }],
    ["missing support count", v => { delete (v.diagnosticOutput as Partial<typeof v.diagnosticOutput>).support_count; }],
    ["fractional support count", v => { v.diagnosticOutput.support_count = 30.5; }],
    ["persistent count exceeds current", v => { v.diagnosticOutput.persistent_ids = 31; }],
    ["nonfinite pixel area", v => { v.diagnosticOutput.pixel_bbox_area_ratio = NaN; }],
    ["revision", v => { v.diagnosticOutput.revision = 1; }],
    ["observer revision", v => { v.diagnosticOutput.source_support_observer.source_emission_revision = 1; }],
    ["source epoch", v => { v.diagnosticOutput.clock_epoch = "other"; }],
    ["instance epoch", v => { v.diagnosticOutput.source_support_observer.local_instance_epoch = "2"; }],
    ["unsafe numeric ns", v => { (v.diagnosticOutput as unknown as Record<string, unknown>).target_ns = Number(v.expectedTargetNs); }],
    ["IMU gap", v => { v.diagnosticOutput.maximum_consumed_imu_gap_ns = "20000001"; }],
    ["unconsumed target", v => { v.diagnosticOutput.consumed_imu_ns = (BigInt(v.expectedTargetNs) - BigInt(1)).toString(); }],
    ["future lookahead", v => { v.diagnosticOutput.consumed_imu_ns = (BigInt(v.expectedTargetNs) + BigInt(10000001)).toString(); }],
    ["observer consumed mismatch", v => { v.diagnosticOutput.source_support_observer.consumed_raw_imu_ns = "1"; }],
    ["duplicate callback", v => { v.diagnosticOutput.source_support_observer.duplicate_events = 1; }],
    ["dropped graph", v => { v.diagnosticOutput.source_support_observer.graph_after.dropped_associated_keys = 1; }],
    ["unknown geometry filled", v => { (v.diagnosticOutput.source_support_observer as unknown as Record<string, unknown>).visual_observability = true; }],
    ["duplicate current landmark", v => { v.diagnosticOutput.source_support_observer.graph_before.observation_keys[1] = { ...v.diagnosticOutput.source_support_observer.graph_before.observation_keys[0] }; }],
    ["future landmark host", v => { v.diagnosticOutput.source_support_observer.graph_before.observation_keys[0].host_source_ns = (BigInt(v.expectedTargetNs) + BigInt(1)).toString(); }],
    ["invalid solver", v => { v.diagnosticOutput.source_support_observer.linearizations[0].numerically_valid = false; }],
    ["solver sequence", v => { v.diagnosticOutput.source_support_observer.linearizations[0].iteration = 1; }],
    ["zero attempted active states", v => { v.diagnosticOutput.source_support_observer.optimizer_begin.active_states = 0; }],
    ["missing attempted active states", v => { delete (v.diagnosticOutput.source_support_observer.optimizer_begin as Partial<typeof v.diagnosticOutput.source_support_observer.optimizer_begin>).active_states; }],
    ["attempted solve without linearizations", v => { v.diagnosticOutput.source_support_observer.linearizations = []; }],
    ["convergence without termination", v => { v.diagnosticOutput.source_support_observer.optimizer_finish.terminated = false; }],
    ["unknown termination", v => { (v.diagnosticOutput.source_support_observer.optimizer_finish as unknown as Record<string, unknown>).terminated = null; }],
    ["unknown convergence", v => { (v.diagnosticOutput.source_support_observer.optimizer_finish as unknown as Record<string, unknown>).converged = null; }],
    ["rejected count exceeds attempts", v => { v.diagnosticOutput.source_support_observer.optimizer_finish.rejected_iterations = 2; }],
    ["convergence without accepted attempt", v => { v.diagnosticOutput.source_support_observer.optimizer_finish.rejected_iterations = 1; }],
    ["duplicate linearization index", v => { v.diagnosticOutput.source_support_observer.linearizations.push({ ...v.diagnosticOutput.source_support_observer.linearizations[0] }); v.diagnosticOutput.source_support_observer.optimizer_finish.iterations = 2; }],
    ["warmup not success", v => { v.diagnosticOutput.source_support_observer.optimizer_begin.attempted = false; }],
    ["nonconvergence", v => { v.diagnosticOutput.source_support_observer.optimizer_finish.converged = false; }],
    ["nonfinite pose", v => { v.diagnosticOutput.position[0] = NaN; }],
    ["nonunit orientation", v => { v.diagnosticOutput.quaternion_wxyz = [2, 0, 0, 0]; }],
  ];
  it.each(faults)("retires prior candidate on %s and requires fresh world", (_name, mutate) => {
    const state = ready(), input = fixture(4); mutate(input); const lost = state.accept(input);
    expect(lost).toMatchObject({ state: "lost", candidate: null, resetRequired: true });
    expect(state.accept(fixture(5))).toEqual(lost);
  });
  it("loses on repeated targets and source drop gaps without revising the past", () => {
    const state = ready(), prior = state.snapshot(); expect(state.accept(fixture(3)).state).toBe("lost");
    expect(prior.state).toBe("conditional"); const other = ready(); expect(other.accept(fixture(9)).state).toBe("lost");
  });
  it("never restores old world after explicit stop even if later graph looks healthy", () => {
    const state = ready(); state.lose("stopped"); expect(state.accept(fixture(4)).candidate).toBeNull();
    const fresh = createBasaltProviderState({ ...owner, frameEpoch: "fresh", worldEpoch: "fresh" }, declaration);
    expect(fresh.snapshot().state).toBe("waiting");
  });
});
