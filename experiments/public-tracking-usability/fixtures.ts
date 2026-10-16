// SPDX-License-Identifier: MIT
// Authored diagnostic packets; adapted from the repository's MIT provider-state fixture.
import { createBasaltProviderState } from '../basalt-frontend-pipeline/rolling/provider';
import { AUTHORITY, type PublicContext, type Sample } from './evaluator';
export const context: PublicContext = {
  authority: AUTHORITY,
  owner: { sourceClock: 'TUMVI-author-common-nanoseconds', clockEpoch: 'room1-author-export-1', frameEpoch: 'original-flow-worker-first-origin-v1', worldEpoch: 'public-original-flow-worker-world-v1', reactorHandle: 1, artifactSha256: '659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701' },
  declaration: { profileId: 'authored-public-test-profile', profileRestartKey: 'authored-config-and-calibration', lineagePolicy: 'rolling-four-mature-sets-v1', allowUnmeasuredExperimentalModel: true, allowConfiguredGravityZUpAssumption: true },
};
const base = 10000000000000000n;
export function diagnostic(index: number, x = index / 10) {
  const target = (base + BigInt(index) * 50000000n).toString(), consumed = (BigInt(target) + 2500000n).toString();
  const emission = String(1000000 + index * 1000), receipt = String(1000010 + index * 1000), ids = Array.from({ length: 8 }, (_, i) => i);
  const graph = (after: boolean) => ({ phase: after ? 'after-optimize-and-marginalize' : 'existing-before-triangulation-and-optimization', source_observation_keys: 30, associated_observation_keys: 8, invalid_keys: 0, dropped_associated_keys: 0, source_retained_keys: 8, retained_keys: 8, collector_rejected_keys: 0, unique_associated_ids: 8, active_landmarks: 8, active_observations: 8, geometric_inlier_verification: null, observation_keys: ids.map(id => ({ camera: 0, internal_lmdb_id: id, host_source_ns: base.toString(), host_camera: 0 })) });
  return { target_ns: target, consumed_imu_ns: consumed, emission_steady_ns: emission, receipt_steady_ns: receipt,
    revision: 0, capture_id: 'room1-cam0-' + index, source_clock: context.owner.sourceClock, clock_epoch: context.owner.clockEpoch, frame_epoch: context.owner.frameEpoch,
    support_lifecycle_contract: 'strict-leaf-eligible-sticky-v1', frame: 'Basalt-local-world-from-IMU-body-T_world_imu', units: 'm', sensor_to_host_mapping: null, native_build: null, physical_up_qualification: null,
    support_count: 30, persistent_ids: 30, pixel_bbox_area_ratio: .1, source_valid: true, source_integrity_basis: 'caller-declared-software-gates-not-native-capture-attestation', support_lost: false, synthetic_support_eligible: false, native_qualified_position: false, finite: true,
    graph_health: null, optimizer_health: null, maximum_consumed_imu_gap_ns: '5000000', position: [x, 0, 0], quaternion_wxyz: [1, 0, 0, 0],
    source_support_observer: { abi_version: 1, available: true, metadata_complete: true, local_instance_epoch: '1', target_ns: target, consumed_raw_imu_ns: consumed, maximum_consumed_raw_gap_ns: '5000000', emission_steady_ns: emission,
      duplicate_events: 0, dropped_events: 0, invalid_event: false, linearization_order_failures: 0, callback_faults_before_emit: 0, invalid_raw_clock_events: 0, dropped_frames: 0, source_emission_revision: 0,
      graph_before: graph(false), graph_after: graph(true), optimizer_begin: { attempted: true, active_states: 5 }, linearizations: [{ iteration: 0, numerically_valid: true, linearization_error: -.001 }], optimizer_finish: { converged: true, terminated: true, iterations: 1, rejected_iterations: 0, source_reason: '', reason_bytes: 0, reason_truncated: false },
      geometric_inlier_verification: null, visual_observability: null, same_world_recovery_qualification: null, qualification: 'diagnostic-only', native_qualified_position: false, source_clock: context.owner.sourceClock, clock_epoch: context.owner.clockEpoch, frame_epoch: context.owner.frameEpoch, reactor_handle: 1, unavailable_clock_fields: [] } };
}
export function rows(count = 12) {
  const gate = createBasaltProviderState(context.owner, context.declaration);
  return Array.from({ length: count }, (_, i) => {
    const output = diagnostic(i);
    const provider = gate.accept({ diagnosticOutput: output, expectedCaptureId: output.capture_id, expectedTargetNs: output.target_ns });
    return { input: { source_camera_index: i, source_ns: output.target_ns, available_source_ns: output.consumed_imu_ns, width: 240, height: 240 }, output, provider };
  });
}
export function samples(positions: readonly (number | null)[]): Sample[] {
  const candidate = rows(4)[3].provider.candidate!;
  let admitted = false;
  return positions.map((x, index) => {
    const targetNs = (base + BigInt(index) * 50000000n).toString();
    const c = x === null ? null : { ...candidate, xM: x, targetNs, consumedImuNs: (BigInt(targetNs) + 2500000n).toString(), captureId: 'authored-' + index };
    if (c) admitted = true;
    return { index, targetNs, availableNs: (BigInt(targetNs) + 2500000n).toString(), state: c ? 'conditional' : admitted ? 'lost' : 'waiting', reason: c ? 'authored-conditional' : 'authored-no-candidate', candidate: c,
      source: { sourceClock: context.owner.sourceClock, clockEpoch: context.owner.clockEpoch, frameEpoch: context.owner.frameEpoch, consumedNs: c?.consumedImuNs ?? null, emissionSteadyNs: c?.emissionSteadyNs ?? null, receiptSteadyNs: c?.receiptSteadyNs ?? null, sourceToReplayMapping: null } };
  });
}
