// SPDX-License-Identifier: MIT
// Explicit opt-in model compatibility. This module never creates a pose or changes a provider gate.
import type { BasaltConditionalCandidate } from '../../packages/shared/src/indoor/basalt-provider-state';
import { clock, copyOwned, decodeGeometricPacket, digest, integer, need, object, text } from '../../packages/shared/src/indoor/basalt-geometric-quality-packet';
import type { JsonRecord } from '../../packages/shared/src/indoor/basalt-geometric-quality-packet';
export const BASALT_GEOMETRIC_QUALITY_POLICIES = Object.freeze({
  strict: 'older-host-full-huber-pre-post-v1', support: 'post-surviving-host-full-huber-8-host-3-transitions-v2',
} as const);
export type BasaltGeometricQualityPolicy = typeof BASALT_GEOMETRIC_QUALITY_POLICIES[keyof typeof BASALT_GEOMETRIC_QUALITY_POLICIES];
/** From the actual independently owned engine/profile, not copied from its diagnostic packet.
 * The caller verifies artifact/calibration/config bytes and the declared processing profile.
 * Null means this current artifact/profile has no such known context. Never synthesize epochs.
 */
export type BasaltGeometricQualityContext = Readonly<{
  owner_token: string; artifact_sha256: string; calibration_sha256: string; config_sha256: string;
  image_processing_identity: string; source_clock: string; clock_epoch: string; frame_epoch: string;
  local_instance_epoch: string; diagnostic_owner_epoch: string; reactor_handle: number; restart_key: string;
  camera_resolutions: readonly (readonly [number, number])[];
}>;
/** Independently admitted actual camera/pump input. ID0 and decimal int64 times remain exact. */
export type BasaltGeometricCurrentInput = Readonly<{
  owner_token: string; target_ns: string; capture_id: string; capture_sequence: number;
  consumed_raw_imu_ns: string; source_clock: string; clock_epoch: string; frame_epoch: string;
  camera_keys: readonly (readonly number[])[];
}>;
export type BasaltGeometricProviderOwner = Readonly<{
  worldEpoch: string; profileId: string; profileRestartKey: string; coordinateBasis: string; lineagePolicy: string;
}>;
export type BasaltGeometricQualityInput = Readonly<{
  packet: unknown; diagnosticOutput: unknown; currentInput: BasaltGeometricCurrentInput | null;
  /** Actual unchanged rolling provider result; optional/missing never authorizes a candidate. */
  providerResult?: unknown;
}>;
export type BasaltGeometricQualityResult = Readonly<{
  schema: 'walkthu-basalt-surviving-host-quality-v2'; policyVersion: BasaltGeometricQualityPolicy;
  status: 'disabled' | 'unknown' | 'failed' | 'incompatible' | 'compatible'; reason: string;
  targetNs: string | null; modelCompatibilityEligible: boolean; modelLostForOwner: boolean;
  coverage: Readonly<Record<string, unknown>> | null; candidate: BasaltConditionalCandidate | null;
  eligible: boolean; providerLostForOwner: boolean; combinedReason: string | null;
  qualification: 'explicit-model-assumption-only'; rawHuberTransitionPx: 1; observationStddevPx: .5;
  nativeQualified: false; statisticalInlierVerification: null; physicalPoseCovariance: null;
  visualObservability: null; physicalAccuracy: null; sameWorldRecoveryQualification: null; defaultsChanged: false;
}>;
const contextFields = 'owner_token artifact_sha256 calibration_sha256 config_sha256 image_processing_identity source_clock clock_epoch frame_epoch local_instance_epoch diagnostic_owner_epoch reactor_handle restart_key camera_resolutions';
const currentFields = 'owner_token target_ns capture_id capture_sequence consumed_raw_imu_ns source_clock clock_epoch frame_epoch camera_keys';
const strict = BASALT_GEOMETRIC_QUALITY_POLICIES.strict, support = BASALT_GEOMETRIC_QUALITY_POLICIES.support;
function canonical(value: any): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
function context(input: unknown): JsonRecord {
  const c = object(copyOwned(input), contextFields);
  for (const field of ['artifact_sha256', 'calibration_sha256', 'config_sha256']) digest(c[field]);
  for (const field of ['owner_token', 'image_processing_identity', 'source_clock', 'clock_epoch', 'frame_epoch', 'restart_key']) text(c[field]);
  for (const field of ['local_instance_epoch', 'diagnostic_owner_epoch']) need(clock(c[field]) > BigInt(0), 'actual registered instance epoch required');
  need(integer(c.reactor_handle, 4294967295) > 0, 'registered nonzero reactor handle required');
  need(Array.isArray(c.camera_resolutions) && c.camera_resolutions.length >= 1 && c.camera_resolutions.length <= 8, 'bounded calibration cameras');
  for (const dims of c.camera_resolutions) need(Array.isArray(dims) && dims.length === 2 && dims.every(n => integer(n, 65536) > 0), 'exact calibrated dimensions');
  return c;
}
type Classification = [BasaltGeometricQualityResult['status'], string, JsonRecord | null];
export function createSurvivingHostModelQuality(
  ownedContext: BasaltGeometricQualityContext | null = null,
  options: Readonly<{ enabled?: boolean; policy?: BasaltGeometricQualityPolicy; providerOwner?: BasaltGeometricProviderOwner | null }> = {},
) {
  const settings = object(copyOwned(options));
  need(Object.keys(settings).every(k => k === 'enabled' || k === 'policy' || k === 'providerOwner'), 'explicit geometric options');
  const enabled = settings.enabled ?? false, policy = settings.policy ?? support;
  need(typeof enabled === 'boolean' && (policy === strict || policy === support), 'explicit fixed policy');
  // Disabled construction does not inspect caller input/context.
  const c = enabled && ownedContext !== null ? context(ownedContext) : null;
  const providerOwner = enabled && settings.providerOwner != null ? object(settings.providerOwner, 'worldEpoch profileId profileRestartKey coordinateBasis lineagePolicy') : null;
  if (providerOwner) for (const [key, value] of Object.entries(providerOwner)) {
    if (key === 'profileRestartKey') {
      need(typeof value === 'string' && value.length > 0 && value.length <= 16384, 'bounded full native profile restart key');
      const bytes = new TextEncoder().encode(value);
      need(new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes) === value, 'canonical full native restart key');
    } else text(value);
  }
  let closed = false, failed = false, ever = false, lost = false, providerLost = false;
  let lastTarget: bigint | null = null, lastSequence = -1, lastFingerprint: string | null = null;
  let lastGeometry: BasaltGeometricQualityResult | null = null;
  let history: Set<string>[] = [];
  const result = (status: BasaltGeometricQualityResult['status'], reason: string, target: string | null = null, coverage: JsonRecord | null = null): BasaltGeometricQualityResult => ({
    schema: 'walkthu-basalt-surviving-host-quality-v2', policyVersion: policy, status, reason, targetNs: target,
    modelCompatibilityEligible: status === 'compatible', modelLostForOwner: lost, coverage,
    candidate: null, eligible: false, providerLostForOwner: providerLost, combinedReason: 'model-not-compatible',
    qualification: 'explicit-model-assumption-only', rawHuberTransitionPx: 1, observationStddevPx: .5,
    nativeQualified: false, statisticalInlierVerification: null, physicalPoseCovariance: null, visualObservability: null,
    physicalAccuracy: null, sameWorldRecoveryQualification: null, defaultsChanged: false,
  });
  function evidence(packet: JsonRecord, expected: Set<string>, active: Set<number>): [Record<string, Map<string, JsonRecord>> | null, string | null, JsonRecord | null] {
    if (!packet.available || !packet.binding_complete || !packet.metadata_complete) return [null, 'incomplete-observer-evidence', null];
    const phases: Record<string, Map<string, JsonRecord>> = {}, counts: JsonRecord = {};
    for (const name of ['pre', 'post']) {
      const p = packet[name]; if (p === null || !p.metadata_complete || !p.contract_valid) return [null, 'missing-or-incomplete-phase', null];
      need(p.huber_transition_px === 1 && p.observation_stddev_px === .5, 'source model policy differs; no retuning');
      const actual = new Set<string>(p.keys.map((k: JsonRecord) => k.camera + ':' + k.id));
      need(actual.size === expected.size && [...actual].every(k => expected.has(k)) && p.source_keys === expected.size && p.dropped_keys === 0 && p.retained_keys === expected.size, 'current key/count/phase accounting');
      const older = new Map<string, JsonRecord>(); let unverified = 0;
      for (const key of p.keys) {
        if (key.host_kind !== 2 || !key.associated || !key.stored_current) { unverified++; continue; }
        older.set(key.camera + ':' + key.id, key);
        if (key.status !== 'invalid-calibration') need(key.calibrated_width === c!.camera_resolutions[key.camera]?.[0] && key.calibrated_height === c!.camera_resolutions[key.camera]?.[1], 'current calibrated-image dimension binding');
      }
      if (policy !== strict) {
        need(!p.keys.some((k: JsonRecord) => ['invalid-key','invalid-host','invalid-calibration','invalid-projection','missing-state','nonfinite-state','nonfinite-residual'].includes(k.status)), 'surviving-policy-domain-or-nonfinite-fault');
        if (name === 'post') {
          const previous = new Map<string, JsonRecord>(packet.pre.keys.map((k: JsonRecord) => [k.camera + ':' + k.id, k]));
          for (const key of p.keys) {
            const pre = previous.get(key.camera + ':' + key.id)!;
            if (pre.associated && key.associated) need(pre.host_source_ns === key.host_source_ns && pre.host_camera === key.host_camera, 'host-lineage-changed-inside-target');
          }
        }
      }
      phases[name] = older; counts[name] = { source_keys: expected.size, evaluated_older_host_keys: older.size, unverified_other_keys: unverified,
        active_cameras: active.size, cameras_with_older_host_evidence: new Set([...older.values()].map(k => k.camera)).size };
    }
    return [phases, null, counts];
  }
  function classify(packet: JsonRecord, expected: Set<string>, active: Set<number>): Classification {
    const [phases, reason, coverage] = evidence(packet, expected, active); if (!phases) return ['unknown', reason!, coverage];
    if (!active.size || Object.values(phases).some(keys => { const cameras = new Set<number>([...keys.values()].map(k => k.camera)); return cameras.size !== active.size || [...active].some(k => !cameras.has(k)); })) return ['unknown', 'no-older-host-evidence-in-each-active-camera', coverage];
    if (policy === strict && (phases.pre.size !== phases.post.size || [...phases.pre.keys()].some(k => !phases.post.has(k)))) return ['unknown', 'stored-older-host-evidence-changed-across-phases', coverage];
    if (policy === strict) {
      for (const phase of Object.values(phases)) for (const key of phase.values()) {
        if (['invalid-projection', 'nonfinite-residual', 'nonfinite-state'].includes(key.status)) return ['incompatible', 'known-model-domain-or-nonfinite-residual', coverage];
        if (key.status !== 'finite-residual') return ['unknown', 'older-host-residual-unavailable', coverage];
        if (key.norm_px > 1) return ['incompatible', 'outside-source-full-huber-weight-region', coverage];
      }
      return ['compatible', 'all-evaluated-older-host-keys-full-weight-in-both-phases', coverage];
    }
    const removed = [...phases.pre.keys()].filter(k => !phases.post.has(k));
    const gained = [...phases.post.keys()].filter(k => !phases.pre.has(k));
    coverage!.survivingHostAccounting = { policy: support, immutableIncomingKeyAccounting: true,
      preOlderKeys: phases.pre.size, postOlderKeys: phases.post.size,
      survivingOlderKeys: phases.post.size - gained.length,
      removedOlderUnverifiedKeys: removed.length, gainedOlderUnverifiedKeys: gained.length,
      removedResidualsImputed: false, addedAssociationsAdmitted: false };
    const compatible = new Set<string>(); let excluded = 0;
    for (const [id, post] of phases.post) {
      const pre = phases.pre.get(id);
      if (!pre) { excluded++; continue; }
      need(pre.host_source_ns === post.host_source_ns && pre.host_camera === post.host_camera, 'host-lineage-changed-inside-target');
      if (pre.status !== 'finite-residual' || post.status !== 'finite-residual') return ['unknown', 'nonfinite-or-unavailable-older-host-accounting', coverage];
      if (post.norm_px <= 1) compatible.add(JSON.stringify([post.camera, post.id, post.host_source_ns, post.host_camera])); else excluded++;
    }
    history.push(compatible); history = history.slice(-4);
    const chain = [...history[0]].filter(key => history.every(set => set.has(key)));
    const unique = new Set(chain.map(key => JSON.stringify((JSON.parse(key) as unknown[]).slice(1))));
    coverage!.support = { post_compatible_observation_keys: compatible.size, post_outside_region_keys: excluded,
      complete_emissions_in_window: history.length, supported_transitions: Math.max(0, history.length - 1),
      continuous_unique_landmark_host_identities: unique.size, minimum_identities: 8, required_transitions: 3,
      PRE_norms_upper_gated: false, stereo_duplicate_landmarks_counted_once: true };
    if (unique.size < 8) return ['incompatible', 'insufficient-post-compatible-host-lineage', coverage];
    if (history.length < 4) return ['unknown', 'warming-model-support-lineage', coverage];
    return ['compatible', 'post-compatible8-host-identities-through3-transitions', coverage];
  }
  function combine(geometry: BasaltGeometricQualityResult, providerInput: unknown, current: JsonRecord, emission: JsonRecord): BasaltGeometricQualityResult {
    const out = copyOwned(geometry) as any;
    if (providerInput === null || providerInput === undefined) return { ...out, combinedReason: 'provider-unavailable', providerLostForOwner: providerLost };
    const p = object(copyOwned(providerInput)); text(p.state);
    need(['waiting', 'conditional', 'lost'].includes(p.state) && Object.hasOwn(p, 'candidate'), 'actual unchanged provider decision required');
    if (p.state === 'lost') providerLost = true;
    if (p.candidate === null) return { ...out, combinedReason: providerLost ? 'provider-owner-lost' : 'provider-not-conditional', providerLostForOwner: providerLost };
    need(p.state === 'conditional', 'provider candidate/state contradiction'); const candidate = object(p.candidate);
    if (!providerOwner) return { ...out, combinedReason: 'owned-provider-declaration-unavailable', providerLostForOwner: providerLost };
    for (const [key,value] of Object.entries(providerOwner)) need(candidate[key] === value, 'existing-provider/world-profile-declaration');
    const fields: Record<string, unknown> = { targetNs: current.target_ns, captureId: current.capture_id, consumedImuNs: current.consumed_raw_imu_ns,
      sourceClock: c!.source_clock, clockEpoch: c!.clock_epoch, frameEpoch: c!.frame_epoch, artifactSha256: c!.artifact_sha256,
      reactorHandle: c!.reactor_handle, observerInstanceEpoch: c!.local_instance_epoch, nativeQualified: false };
    for (const [key, value] of Object.entries(fields)) need(candidate[key] === value, 'existing-provider/current-owner-binding');
    for (const key of ['physicalUp', 'reportedErrorM', 'walkingHeading', 'physicalFloor', 'geometricInlierVerification', 'visualObservability', 'sameWorldRecoveryQualified']) need(candidate[key] === null, 'provider physical authority promotion');
    need(candidate.qualification === 'conditional' && candidate.qualificationBasis === 'explicit-unmeasured-Basalt-model-and-current-graph-lineage', 'unchanged conditional model declaration required');
    for (const key of ['xM', 'yM', 'upM']) need(typeof candidate[key] === 'number' && Number.isFinite(candidate[key]), 'finite unchanged candidate required');
    need(Array.isArray(candidate.quaternionWxyz) && candidate.quaternionWxyz.length === 4 && candidate.quaternionWxyz.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)) && candidate.quaternionWxyz.some((n: number) => n !== 0), 'finite unchanged orientation required');
    need(Array.isArray(emission.position) && emission.position.length === 3 && emission.position.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)), 'actual finite emission position required');
    need(Array.isArray(emission.quaternion_wxyz) && emission.quaternion_wxyz.length === 4 && emission.quaternion_wxyz.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)), 'actual finite emission orientation required');
    need(candidate.xM === emission.position[0] && candidate.yM === emission.position[1] && candidate.upM === emission.position[2] && candidate.quaternionWxyz.every((n: number, i: number) => n === emission.quaternion_wxyz[i]), 'existing-provider/actual-emission-pose');
    const usable = geometry.modelCompatibilityEligible && !providerLost;
    return { ...out, candidate: usable ? candidate : null, eligible: usable, providerLostForOwner: providerLost,
      combinedReason: providerLost ? 'provider-owner-lost' : usable ? null : 'model-not-compatible' };
  }
  function accept(input: BasaltGeometricQualityInput): BasaltGeometricQualityResult {
    if (!enabled) return result('disabled', 'explicit-opt-in-required');
    if (closed) return result('failed', 'retired-engine-owner');
    if (failed) return result('failed', 'prior-owner-contract-failure');
    if (!c) return result('unknown', 'missing-owned-software-context');
    let target: string | null = null;
    try {
      // Own fields only; packet is copied separately under its structural/byte bounds.
      const envelope = object(input); const descriptor = Object.getOwnPropertyDescriptors(envelope);
      need(Object.keys(descriptor).every(k => ['packet', 'diagnosticOutput', 'currentInput', 'providerResult'].includes(k) && 'value' in descriptor[k]), 'owned input envelope');
      const rawCurrent = descriptor.currentInput?.value, rawEmission = descriptor.diagnosticOutput?.value;
      if (rawCurrent === null || rawCurrent === undefined || rawEmission === null || rawEmission === undefined) return result('unknown', 'current-capture-or-emission-unavailable');
      // Reject an obsolete owner before inspecting its camera arrays or emission.
      // A late callback with foreign getters must not poison the current engine.
      const rawCurrentObject = object(rawCurrent), ownerDescriptor = Object.getOwnPropertyDescriptor(rawCurrentObject, 'owner_token');
      need(ownerDescriptor && 'value' in ownerDescriptor, 'owned current owner token');
      if (text(ownerDescriptor.value) !== c.owner_token) return result('failed', 'stale-external-owner-ignored');
      const current = object(copyOwned(rawCurrent), currentFields), rawDiagnostic = object(rawEmission);
      const emission: JsonRecord = Object.create(null), emitted = Object.getOwnPropertyDescriptors(rawDiagnostic);
      for (const name of ['target_ns','capture_id','consumed_imu_ns','source_clock','clock_epoch','frame_epoch','native_qualified_position','finite','position','quaternion_wxyz']) {
        const field = emitted[name]; if (!field) continue;
        need('value' in field, 'owned actual emission fields'); emission[name] = copyOwned(field.value);
      }
      text(current.owner_token); if (current.owner_token !== c.owner_token) return result('failed', 'stale-external-owner-ignored');
      target = text(current.target_ns); const now = clock(target); need(clock(current.consumed_raw_imu_ns) >= now, 'actual native consumed grid must not precede target');
      text(current.capture_id); const sequence = integer(current.capture_sequence);
      for (const key of ['source_clock', 'clock_epoch', 'frame_epoch']) need(text(current[key]) === c[key] && text(emission[key]) === c[key], 'current-source-clock/frame-scope');
      for (const [name, expected] of [['target_ns', target], ['capture_id', current.capture_id], ['consumed_imu_ns', current.consumed_raw_imu_ns]]) need(text(emission[name]) === expected, 'actual-emission/current-capture-clock-identity');
      need(emission.native_qualified_position === false && typeof emission.finite === 'boolean', 'existing explicit diagnostic authority required');
      const cameras = current.camera_keys; need(Array.isArray(cameras) && cameras.length >= 1 && cameras.length <= c.camera_resolutions.length, 'actual current camera arrays required');
      const expected = new Set<string>(), active = new Set<number>(); cameras.forEach((ids: unknown, camera: number) => {
        need(Array.isArray(ids) && ids.length <= 512, 'bounded current camera keyset'); if (ids.length) active.add(camera);
        for (const id of ids) { const key = camera + ':' + integer(id, 2147483647); need(!expected.has(key), 'duplicate current observation key'); expected.add(key); }
      }); need(expected.size <= 4096, 'current source key cap');
      const raw = descriptor.packet?.value, packet = decodeGeometricPacket(raw);
      const fingerprint = canonical(current) + '\n' + (typeof raw === 'string' ? raw : canonical(packet));
      if (lastTarget !== null) {
        if (now === lastTarget) { need(fingerprint === lastFingerprint, 'changed duplicate emission/current capture'); return combine(lastGeometry!, descriptor.providerResult?.value, current, emission); }
        need(now > lastTarget && sequence > lastSequence, 'retrograde/reused-capture-sequence');
      }
      let status: BasaltGeometricQualityResult['status'] = 'unknown', reason = 'missing-observer-extension', coverage: JsonRecord | null = null;
      if (packet) {
        let missing = false;
        if (packet.diagnostic_target_ns !== null) need(packet.diagnostic_target_ns === target, 'reused/stale-diagnostic-target');
        const binding: Record<string, unknown> = { target_ns: target, consumed_raw_imu_ns: current.consumed_raw_imu_ns, source_emission_revision: 0,
          source_clock: c.source_clock, clock_epoch: c.clock_epoch, frame_epoch: c.frame_epoch, local_instance_epoch: c.local_instance_epoch, reactor_handle: c.reactor_handle };
        for (const [key, value] of Object.entries(binding)) { if (packet.binding[key] === null) missing = true; else need(packet.binding[key] === value, 'actual-emission/packet-binding'); }
        for (const key of ['calibration_sha256', 'config_sha256', 'image_processing_identity', 'restart_key', 'diagnostic_owner_epoch']) {
          if (packet[key] === null || packet[key] === '' || (key === 'diagnostic_owner_epoch' && packet[key] === '0' && !packet.available)) missing = true;
          else need(packet[key] === c[key], 'actual-model/registered-owner-binding');
        }
        if (missing) reason = 'missing-model/owner-binding'; else [status, reason, coverage] = classify(packet, expected, active);
      }
      if (!emission.finite) { status = 'incompatible'; reason = 'existing-state-nonfinite'; }
      if (status === 'incompatible' && ever) lost = true;
      if (lost) { status = 'incompatible'; reason = 'prior-model-incompatibility-for-owner'; }
      if (status === 'compatible') ever = true;
      if (policy === support && status === 'unknown' && reason !== 'warming-model-support-lineage') history = [];
      lastTarget = now; lastSequence = sequence; lastFingerprint = fingerprint; lastGeometry = copyOwned(result(status, reason, target, coverage));
      return combine(lastGeometry!, descriptor.providerResult?.value, current, emission);
    } catch (error) {
      failed = true; history = []; return result('failed', 'contract-invalid:' + (error instanceof Error ? error.message : 'invalid-value'), target);
    }
  }
  return Object.freeze({ accept, close: () => { closed = true; history = []; lastGeometry = null; } });
}
