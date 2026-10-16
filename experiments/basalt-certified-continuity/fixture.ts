// SPDX-License-Identifier: MIT
// Authored DTO fixture, copied from the strict provider mechanical controls; no hardware evidence.
const BASALT_OBSERVED_MODULE_SHA256="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
export const owner = { sourceClock: "declared-api-clock-family", clockEpoch: "clock-epoch", frameEpoch: "world-epoch", worldEpoch: "world-epoch", reactorHandle: 1, artifactSha256: BASALT_OBSERVED_MODULE_SHA256 };
export const declaration = { profileId: "explicit-test-model", profileRestartKey: "current-optical-calibration", allowUnmeasuredExperimentalModel: true, allowConfiguredGravityZUpAssumption: true };
const base = BigInt("10000000000000000");
export function fixture(index: number, ids = Array.from({ length: 8 }, (_, i) => i)) {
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
