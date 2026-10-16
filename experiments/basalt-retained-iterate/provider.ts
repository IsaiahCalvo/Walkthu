// SPDX-License-Identifier: MIT
// Conditional software evidence only. This does not qualify physical positioning.
export const BASALT_OBSERVED_MODULE_SHA256 = "659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701";
export const BASALT_LINEAGE_POLICY = "rolling-four-mature-sets-v1";
export const BASALT_PROVIDER_POLICY = Object.freeze({
  minimumContinuousLandmarks: 8, consecutiveSupportedEmissions: 3,
  maximumCameraGapNs: "250000000", maximumConsumedImuGapNs: "20000000",
  maximumConsumedLookaheadNs: "10000000", maximumGraphKeys: 4096,
});
export type BasaltProviderOwner = Readonly<{
  sourceClock: string; clockEpoch: string; frameEpoch: string; worldEpoch: string;
  reactorHandle: number; artifactSha256: string;
}>;
export const BASALT_RETAINED_ITERATE_POLICY = "walkthu-retained-accepted-iterate/config7-v1";
export type BasaltRetainedOptimizerEvidence = Readonly<{
  policy: typeof BASALT_RETAINED_ITERATE_POLICY;
  solverClass: "source-tolerance-converged" | "fixed-budget-retained-accepted-iterate";
  rawConverged: boolean; rawTerminated: boolean;
  configMaxIterations: 7; maximumAttempts: 8; configSha256: "3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d";
  attempts: number; rejectedAttempts: number; acceptedAttempts: number;
  allTrialCostsFinite: null; restorationEqualityVerified: null; finalRetainedCost: null;
}>;
export type BasaltExperimentalDeclaration = Readonly<{
  optimizerAdmissionPolicy: typeof BASALT_RETAINED_ITERATE_POLICY;
  configMaxIterations: 7; configSha256: "3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d";
  lineagePolicy: typeof BASALT_LINEAGE_POLICY;
  profileId: string; profileRestartKey: string;
  allowUnmeasuredExperimentalModel: boolean;
  allowConfiguredGravityZUpAssumption: boolean;
}>;
export type BasaltConditionalCandidate = Readonly<{
  qualificationPolicy: typeof BASALT_RETAINED_ITERATE_POLICY;
  optimizerAdmission: BasaltRetainedOptimizerEvidence;
  lineagePolicy: typeof BASALT_LINEAGE_POLICY;
  xM: number; yM: number; upM: number; quaternionWxyz: readonly number[];
  qualification: "conditional"; qualificationBasis: "explicit-unmeasured-Basalt-retained-accepted-iterate-and-current-graph-lineage/v1";
  coordinateBasis: "Basalt-world-XY-and-positive-Z-from-configured-gravity-model";
  physicalUp: null; reportedErrorM: null; walkingHeading: null; physicalFloor: null;
  nativeQualified: false; geometricInlierVerification: null; visualObservability: null;
  sameWorldRecoveryQualified: null;
  sourceClock: string; clockEpoch: string; frameEpoch: string; worldEpoch: string;
  profileId: string; profileRestartKey: string; artifactSha256: string;
  reactorHandle: number; observerInstanceEpoch: string;
  targetNs: string; consumedImuNs: string; emissionSteadyNs: string; receiptSteadyNs: string;
  captureId: string; continuousLandmarks: number; consecutiveSupportedEmissions: number;
}>;
export type BasaltProviderResult = Readonly<{
  qualificationPolicy: typeof BASALT_RETAINED_ITERATE_POLICY;
  lineagePolicy: typeof BASALT_LINEAGE_POLICY;
  state: "waiting" | "conditional" | "lost"; reason: string;
  candidate: BasaltConditionalCandidate | null; resetRequired: boolean;
  nativeQualified: false; physicalAccuracy: null;
}>;
type Row = Record<string, unknown>;
function record(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("object-required");
  return value as Row;
}
function own(row: Row, key: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(row, key)) throw Error("missing-" + key);
  return row[key];
}
function text(value: unknown, maximum = 256): string {
  if (typeof value !== "string" || !value.length || value.length > maximum) throw Error("bounded-text-required");
  return value;
}
function count(value: unknown, maximum = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > maximum) throw Error("exact-count-required");
  return value;
}
function ns(value: unknown): bigint {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(value)) throw Error("canonical-ns-required");
  const result = BigInt(value);
  if (result > BigInt("9223372036854775807")) throw Error("int64-ns-overflow");
  return result;
}
function tuple(value: unknown, size: number): number[] {
  if (!Array.isArray(value) || value.length !== size || value.some(v => typeof v !== "number" || !Number.isFinite(v))) throw Error("finite-tuple-required");
  return value.slice() as number[];
}
function flag(row: Row, key: string, expected: boolean): void {
  if (own(row, key) !== expected) throw Error("unexpected-" + key);
}
function zero(row: Row, key: string): void { if (count(own(row, key)) !== 0) throw Error("nonzero-" + key); }
function nullField(row: Row, key: string): void { if (own(row, key) !== null) throw Error("unsupported-" + key); }
function keys(graph: Row, phase: string, target: bigint): Set<string> {
  if (own(graph, "phase") !== phase) throw Error("graph-phase");
  const rows = own(graph, "observation_keys");
  if (!Array.isArray(rows) || rows.length > BASALT_PROVIDER_POLICY.maximumGraphKeys) throw Error("bounded-graph-required");
  for (const field of ["invalid_keys", "dropped_associated_keys", "collector_rejected_keys"]) zero(graph, field);
  const source = count(own(graph, "source_observation_keys"), 1024), associated = count(own(graph, "associated_observation_keys"), 1024);
  if (source < associated || associated !== rows.length || count(own(graph, "source_retained_keys")) !== rows.length || count(own(graph, "retained_keys")) !== rows.length) throw Error("graph-count-mismatch");
  const result = new Set<string>(), observations = new Set<string>(), uniqueIds = new Set<number>(), hostsById = new Map<number, string>();
  for (const value of rows) {
    const row = record(value), camera = count(own(row, "camera"), 1), id = count(own(row, "internal_lmdb_id"), 2147483647);
    const host = ns(own(row, "host_source_ns")), hostCamera = count(own(row, "host_camera"), 1);
    const observation = camera + ":" + id;
    if (host > target || observations.has(observation)) throw Error("graph-host-or-duplicate");
    const hostIdentity = host + ":" + hostCamera;
    if (hostsById.has(id) && hostsById.get(id) !== hostIdentity) throw Error("graph-landmark-host-conflict");
    hostsById.set(id, hostIdentity);
    observations.add(observation); uniqueIds.add(id);
    // Include host identity: a recycled numeric landmark ID is not the same track.
    result.add(observation + ":" + host + ":" + hostCamera);
  }
  if (count(own(graph, "unique_associated_ids")) !== uniqueIds.size || count(own(graph, "active_landmarks")) < uniqueIds.size || count(own(graph, "active_observations")) < rows.length) throw Error("graph-population-mismatch");
  nullField(graph, "geometric_inlier_verification");
  return result;
}

/** One instance owns exactly one backend world/profile. Loss requires a fresh backend world. */
export function createBasaltRetainedIterateState(ownerInput: BasaltProviderOwner, declarationInput: BasaltExperimentalDeclaration) {
  const owner = Object.freeze({ sourceClock: ownerInput.sourceClock, clockEpoch: ownerInput.clockEpoch,
    frameEpoch: ownerInput.frameEpoch, worldEpoch: ownerInput.worldEpoch,
    reactorHandle: ownerInput.reactorHandle, artifactSha256: ownerInput.artifactSha256 });
  const declaration = Object.freeze({ optimizerAdmissionPolicy: declarationInput.optimizerAdmissionPolicy,
    configMaxIterations: declarationInput.configMaxIterations, configSha256: declarationInput.configSha256, lineagePolicy: declarationInput.lineagePolicy, profileId: declarationInput.profileId,
    profileRestartKey: declarationInput.profileRestartKey,
    allowUnmeasuredExperimentalModel: declarationInput.allowUnmeasuredExperimentalModel,
    allowConfiguredGravityZUpAssumption: declarationInput.allowConfiguredGravityZUpAssumption });
  if (declaration.optimizerAdmissionPolicy !== BASALT_RETAINED_ITERATE_POLICY ||
      declaration.configMaxIterations !== 7 || declaration.configSha256 !== "3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d") throw Error("explicit-exact-config7-retained-iterate-policy-required");
  if (declaration.lineagePolicy !== BASALT_LINEAGE_POLICY) throw Error("explicit-rolling-lineage-policy-required");
  for (const key of ["sourceClock", "clockEpoch", "frameEpoch", "worldEpoch"] as const) text(owner[key]);
  text(declaration.profileId); text(declaration.profileRestartKey, 16384);
  if (count(owner.reactorHandle, 2147483647) < 1 || owner.artifactSha256 !== BASALT_OBSERVED_MODULE_SHA256) throw Error("observed-artifact-owner-required");
  let retired = false, everConditional = false, instance: string | null = null;
  let lastTarget: bigint | null = null, lastConsumed: bigint | null = null, lastEmission: bigint | null = null;
  let matureWindow: Array<Set<string>> = [], streak = 0, lastCapture: string | null = null;
  let last: BasaltProviderResult = result("waiting", "awaiting-current-source-evidence");
  function result(state: BasaltProviderResult["state"], reason: string, candidate: BasaltConditionalCandidate | null = null): BasaltProviderResult {
    return Object.freeze({ qualificationPolicy: BASALT_RETAINED_ITERATE_POLICY, lineagePolicy: BASALT_LINEAGE_POLICY, state, reason, candidate, resetRequired: state === "lost", nativeQualified: false, physicalAccuracy: null });
  }
  function lose(reason = "source-retired"): BasaltProviderResult {
    retired = true; matureWindow = []; streak = 0;
    last = result("lost", reason); return last;
  }
  function unsupported(reason: string): BasaltProviderResult {
    matureWindow = []; streak = 0;
    if (everConditional) return lose(reason);
    last = result("waiting", reason); return last;
  }
  function accept(input: { diagnosticOutput: unknown; expectedCaptureId: string; expectedTargetNs: string }): BasaltProviderResult {
    if (retired) return last;
    try {
      if (declaration.allowUnmeasuredExperimentalModel !== true || declaration.allowConfiguredGravityZUpAssumption !== true) return unsupported("explicit-experimental-model-opt-in-required");
      const d = record(input.diagnosticOutput), capture = text(input.expectedCaptureId), target = ns(input.expectedTargetNs);
      if (own(d, "target_ns") !== input.expectedTargetNs || own(d, "capture_id") !== capture) throw Error("current-input-target-mismatch");
      for (const [key, expected] of [["source_clock", owner.sourceClock], ["clock_epoch", owner.clockEpoch], ["frame_epoch", owner.frameEpoch]]) if (own(d, key) !== expected) throw Error("source-owner-mismatch");
      if (own(d, "support_lifecycle_contract") !== "strict-leaf-eligible-sticky-v1") throw Error("support-lifecycle-contract");
      flag(d, "finite", true); flag(d, "source_valid", true); flag(d, "support_lost", false); flag(d, "native_qualified_position", false);
      if (own(d, "source_integrity_basis") !== "caller-declared-software-gates-not-native-capture-attestation") throw Error("unknown-source-integrity-basis");
      const currentSupport = count(own(d, "support_count"), 1024), persistentSupport = count(own(d, "persistent_ids"), currentSupport);
      const area = own(d, "pixel_bbox_area_ratio");
      if (typeof area !== "number" || !Number.isFinite(area) || area < 0 || area > 1) throw Error("invalid-source-pixel-area");
      // Preserve the original reactor's current visual gates independently of
      // support_lost: its latch is still false for a never-supported world.
      const originalVisualSupport = currentSupport >= 30 && persistentSupport >= 30 && area >= 0.05;
      flag(d, "synthetic_support_eligible", false); zero(d, "revision");
      if (own(d, "frame") !== "Basalt-local-world-from-IMU-body-T_world_imu" || own(d, "units") !== "m") throw Error("pose-frame-or-units");
      for (const key of ["sensor_to_host_mapping", "native_build", "physical_up_qualification", "graph_health", "optimizer_health"]) nullField(d, key);
      const consumed = ns(own(d, "consumed_imu_ns")), emission = ns(own(d, "emission_steady_ns")), receipt = ns(own(d, "receipt_steady_ns"));
      if (consumed < target || consumed - target > ns(BASALT_PROVIDER_POLICY.maximumConsumedLookaheadNs) || receipt < emission || ns(own(d, "maximum_consumed_imu_gap_ns")) > ns(BASALT_PROVIDER_POLICY.maximumConsumedImuGapNs)) throw Error("source-consumption-or-emission-clock");
      if (lastTarget !== null && (target <= lastTarget || target - lastTarget > ns(BASALT_PROVIDER_POLICY.maximumCameraGapNs)) || lastConsumed !== null && consumed <= lastConsumed || lastEmission !== null && emission < lastEmission || capture === lastCapture) throw Error("source-clock-gap-or-reuse");
      const packet = record(own(d, "source_support_observer"));
      if (count(own(packet, "abi_version")) !== 1 || own(packet, "qualification") !== "diagnostic-only" || count(own(packet, "reactor_handle")) !== owner.reactorHandle) throw Error("observer-identity");
      flag(packet, "available", true); flag(packet, "metadata_complete", true); flag(packet, "native_qualified_position", false); flag(packet, "invalid_event", false);
      for (const key of ["source_emission_revision", "duplicate_events", "dropped_events", "linearization_order_failures", "callback_faults_before_emit", "invalid_raw_clock_events", "dropped_frames"]) zero(packet, key);
      for (const key of ["geometric_inlier_verification", "visual_observability", "same_world_recovery_qualification"]) nullField(packet, key);
      for (const key of ["source_clock", "clock_epoch", "frame_epoch"]) if (own(packet, key) !== own(d, key)) throw Error("observer-scope-mismatch");
      const epoch = text(own(packet, "local_instance_epoch"), 20);
      if (!/^[1-9][0-9]{0,19}$/.test(epoch) || BigInt(epoch) > BigInt("18446744073709551615") || instance !== null && epoch !== instance) throw Error("observer-instance-changed");
      if (own(packet, "target_ns") !== input.expectedTargetNs || ns(own(packet, "consumed_raw_imu_ns")) !== consumed || ns(own(packet, "maximum_consumed_raw_gap_ns")) !== ns(own(d, "maximum_consumed_imu_gap_ns"))) throw Error("observer-clock-mismatch");
      const observedEmission = ns(own(packet, "emission_steady_ns"));
      if (observedEmission < emission || observedEmission > receipt) throw Error("observer-emission-order");
      const unavailable = own(packet, "unavailable_clock_fields");
      if (!Array.isArray(unavailable) || unavailable.length) throw Error("observer-unavailable-clock");
      const before = keys(record(own(packet, "graph_before")), "existing-before-triangulation-and-optimization", target);
      const after = keys(record(own(packet, "graph_after")), "after-optimize-and-marginalize", target);
      const position = tuple(own(d, "position"), 3), quaternion = tuple(own(d, "quaternion_wxyz"), 4);
      if (Math.abs(Math.hypot(...quaternion) - 1) > 0.001) throw Error("nonunit-output-quaternion");
      const begin = record(own(packet, "optimizer_begin")), linearizations = own(packet, "linearizations");
      if (!Array.isArray(linearizations) || linearizations.length > 128) throw Error("bounded-linearizations-required");
      if (own(begin, "attempted") !== true) {
        flag(begin, "attempted", false);
        if (own(packet, "optimizer_finish") !== null || linearizations.length) throw Error("malformed-solver-warmup");
        instance = epoch; lastTarget = target; lastConsumed = consumed; lastEmission = emission; lastCapture = capture;
        return unsupported("optimizer-warmup");
      }
      // The source's attempted flag persists after initialization. Its rolling
      // window legitimately shrinks below five through marginalization.
      if (count(own(begin, "active_states")) < 1 || !linearizations.length) throw Error("solver-window-incomplete");
      let iteration = -1;
      for (const value of linearizations) {
        const row = record(value), next = count(own(row, "iteration"), 127), error = own(row, "linearization_error");
        // Rejected inner LM attempts advance it without relinearizing.
        if ((iteration < 0 && next !== 0) || next <= iteration || own(row, "numerically_valid") !== true || typeof error !== "number" || !Number.isFinite(error)) throw Error("solver-linearization-invalid");
        iteration = next;
      }
      const finish = record(own(packet, "optimizer_finish"));
      const converged = own(finish, "converged"), terminated = own(finish, "terminated");
      if (typeof converged !== "boolean" || typeof terminated !== "boolean") throw Error("solver-finish-flags-unknown");
      flag(finish, "reason_truncated", false);
      const sourceReason = own(finish, "source_reason");
      // Actual Basalt convergence normally leaves its message empty.
      if (typeof sourceReason !== "string" || sourceReason.length > 512 || count(own(finish, "reason_bytes"), 512) !== new TextEncoder().encode(sourceReason).length) throw Error("solver-reason-shape");
      const iterations = count(own(finish, "iterations"), 128), rejected = count(own(finish, "rejected_iterations"), 128);
      // Exhausted iterations can be false/false with every attempt rejected.
      // Actual convergence, however, requires termination and an accepted step.
      if (iterations <= iteration || rejected > iterations || (converged && (!terminated || rejected === iterations))) throw Error("solver-finish-invalid");
      if (iterations > 8) throw Error("exact-config7-solver-budget-mismatch");
      const retainedAcceptedBudget = !converged && !terminated && iterations === 8 && rejected < iterations && sourceReason === "";
      if (retainedAcceptedBudget && (linearizations.length < iterations - rejected || linearizations.length > iterations - rejected + 1)) throw Error("retained-solver-callback-count-mismatch");
      instance = epoch; lastTarget = target; lastConsumed = consumed; lastEmission = emission; lastCapture = capture;
      if (!originalVisualSupport) return unsupported("original-current-visual-support-insufficient");
      if (!converged && !retainedAcceptedBudget) return unsupported("optimizer-no-admitted-retained-iterate");
      // Mature keys must exist before triangulation and survive after optimization.
      const mature = new Set([...before].filter(key => after.has(key)));
      matureWindow.push(mature);
      if (matureWindow.length > BASALT_PROVIDER_POLICY.consecutiveSupportedEmissions + 1) matureWindow.shift();
      let chain = new Set(matureWindow[0]);
      for (const set of matureWindow.slice(1)) chain = new Set([...chain].filter(key => set.has(key)));
      // Eight exact landmark-host identities must span EVERY one of three
      // transitions (four emissions); pairwise counts alone cannot qualify.
      const continuousLandmarks = new Set([...chain].map(key => key.slice(key.indexOf(":") + 1))).size;
      if (continuousLandmarks < BASALT_PROVIDER_POLICY.minimumContinuousLandmarks) {
        matureWindow = [mature]; streak = 0;
        return everConditional ? lose("current-landmark-lineage-lost") : (last = result("waiting", "awaiting-continuous-existing-landmarks"));
      }
      streak = Math.min(matureWindow.length - 1, BASALT_PROVIDER_POLICY.consecutiveSupportedEmissions);
      if (streak < BASALT_PROVIDER_POLICY.consecutiveSupportedEmissions) return last = result("waiting", "qualifying-current-graph-lineage");
      everConditional = true;
      const candidate: BasaltConditionalCandidate = Object.freeze({
        qualificationPolicy: BASALT_RETAINED_ITERATE_POLICY,
        optimizerAdmission: Object.freeze({ policy: BASALT_RETAINED_ITERATE_POLICY,
          solverClass: converged ? "source-tolerance-converged" : "fixed-budget-retained-accepted-iterate",
          rawConverged: converged, rawTerminated: terminated, configMaxIterations: 7, maximumAttempts: 8,
          configSha256: declaration.configSha256, attempts: iterations, rejectedAttempts: rejected, acceptedAttempts: iterations - rejected,
          allTrialCostsFinite: null, restorationEqualityVerified: null, finalRetainedCost: null }),
        lineagePolicy: BASALT_LINEAGE_POLICY,
        xM: position[0], yM: position[1], upM: position[2], quaternionWxyz: Object.freeze(quaternion),
        qualification: "conditional", qualificationBasis: "explicit-unmeasured-Basalt-retained-accepted-iterate-and-current-graph-lineage/v1",
        coordinateBasis: "Basalt-world-XY-and-positive-Z-from-configured-gravity-model",
        physicalUp: null, reportedErrorM: null, walkingHeading: null, physicalFloor: null,
        nativeQualified: false, geometricInlierVerification: null, visualObservability: null, sameWorldRecoveryQualified: null,
        ...owner, profileId: declaration.profileId, profileRestartKey: declaration.profileRestartKey,
        observerInstanceEpoch: epoch, targetNs: input.expectedTargetNs, consumedImuNs: consumed.toString(),
        emissionSteadyNs: emission.toString(), receiptSteadyNs: receipt.toString(), captureId: capture,
        continuousLandmarks, consecutiveSupportedEmissions: streak,
      });
      return last = result("conditional", "experimental-current-source-candidate", candidate);
    } catch (error) { return lose(error instanceof Error ? error.message : "malformed-source-diagnostic"); }
  }
  return Object.freeze({ accept, lose, snapshot: () => last });
}
