// Original MIT adapter logic; existing JSfeat/vendor licenses remain separate.
import { VISUAL_FEATURE_CONFIG, PARTIAL_FEATURE_POLICY } from './tracker.js';

export const FEATURE_OBSERVATION_PROTOCOL = 'visual-feature-individual-observations-quota80-v1';
const CLOCKS = ['receiptClock', 'presentationClock', 'mediaClock', 'captureClock'];
const finite = value => typeof value === 'number' && Number.isFinite(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const text = (value, maximum = 256) => typeof value === 'string' && value.trim().length > 0 && value.length <= maximum;
const primitive = value => value === null || typeof value === 'boolean' || finite(value) || typeof value === 'string' && value.length <= 1024;
function record(value, maximum = 32) {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.getOwnPropertySymbols(value).length) return null;
    const fields = Object.getOwnPropertyDescriptors(value);
    if (Object.keys(fields).length > maximum || Object.values(fields).some(field => !('value' in field))) return null;
    return Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));
  } catch { return null; }
}
function trackArray(value) {
  try {
    if (!Array.isArray(value)) return null;
    const length = Object.getOwnPropertyDescriptor(value, 'length');
    if (!length || !('value' in length) || !integer(length.value) || length.value > 80) return null;
    const copied = [];
    for (let index = 0; index < length.value; index++) {
      const entry = Object.getOwnPropertyDescriptor(value, String(index));
      if (!entry || !('value' in entry)) return null;
      copied.push(entry.value);
    }
    return copied;
  } catch { return null; }
}
function clock(value, required) {
  if (value === null) return required ? undefined : null;
  const result = record(value);
  if (!result || !text(result.id) || !text(result.epoch) || !['ms', 's', 'unknown'].includes(result.unit) ||
      !(result.value === null && !required || finite(result.value) && result.value >= 0) ||
      required && !['ms', 's'].includes(result.unit) || !Object.values(result).every(primitive)) return undefined;
  return result;
}
function provenance(value) {
  const result = record(value);
  if (!result || !text(result.frameId) || !text(result.epoch) || !text(result.imageTransformId) ||
      !integer(result.width) || !integer(result.height) || result.width < 64 || result.height < 64 ||
      result.width > 640 || result.height > 480 || result.width * result.height > 307200 ||
      !['gray8', 'rgba8'].includes(result.format)) return null;
  const row = result.width * (result.format === 'rgba8' ? 4 : 1);
  if (!integer(result.stride) || result.stride < row || result.stride > row + 4096 ||
      !(result.nativeFrameId === null || text(result.nativeFrameId)) ||
      !(result.callbackFrameId === null || text(result.callbackFrameId)) ||
      !(result.callbackSequence === null || integer(result.callbackSequence))) return null;
  const copied = Object.fromEntries(['frameId', 'epoch', 'imageTransformId', 'width', 'height', 'format', 'stride',
    'nativeFrameId', 'callbackFrameId', 'callbackSequence'].map(name => [name, result[name]]));
  for (const name of CLOCKS) {
    const copiedClock = clock(result[name], name === 'receiptClock');
    if (copiedClock === undefined) return null;
    copied[name] = copiedClock;
  }
  if (!finite(milliseconds(copied.receiptClock))) return null;
  return copied;
}
function quality(value) {
  const source = record(value, 8);
  if (!source || !['seeded', 'previous', 'forwardAccepted', 'retained'].every(name => integer(source[name]) && source[name] <= 80) ||
      !(source.retainedRatio === null || finite(source.retainedRatio) && source.retainedRatio >= 0 && source.retainedRatio <= 1)) return null;
  return Object.fromEntries(['seeded', 'previous', 'forwardAccepted', 'retained', 'retainedRatio'].map(name => [name, source[name]]));
}
const milliseconds = value => value.value * (value.unit === 's' ? 1000 : 1);
const clockKey = value => value === null ? null : JSON.stringify([value.id, value.epoch, value.unit, value.semantics ?? null]);
const contextKey = value => JSON.stringify([value.frameId, value.epoch, value.imageTransformId,
  value.width, value.height, value.format, value.stride, ...CLOCKS.map(name => clockKey(value[name]))]);
// Signed zero denotes the same pixel; every other finite number retains its exact value.
const pointKey = point => `${point.x}:${point.y}`;
function point(value, source) {
  const result = record(value, 2);
  return result && finite(result.x) && finite(result.y) && result.x >= 0 && result.y >= 0 &&
    result.x < source.width && result.y < source.height ? { x: result.x, y: result.y } : null;
}
// All copied values below were validated as bounded plain records/arrays/primitives.
const owned = value => value === null || typeof value !== 'object' ? value : Array.isArray(value) ? value.map(owned) :
  Object.fromEntries(Object.entries(value).map(([name, child]) => [name, owned(child)]));

/** Software identities for current pixel observations; never camera calibration or position. */
export class Partial80FeatureObservationAdapter {
  #active = new Map();
  #context = null;
  #watermarks = {};
  #consumed = null;
  #lastReadAttempt = null;
  #nextFeatureId;
  #exhausted = false;
  #streamId;
  constructor(options) {
    const checked = record(options, 2);
    if (!checked || Object.keys(checked).some(name => !['streamId', 'firstFeatureId'].includes(name)) ||
        !text(checked.streamId) || checked.firstFeatureId !== undefined &&
        (!Number.isSafeInteger(checked.firstFeatureId) || checked.firstFeatureId < 1)) throw new TypeError('invalid feature identity scope');
    this.#streamId = checked.streamId;
    this.#nextFeatureId = checked.firstFeatureId ?? 1;
  }
  /** Retire continuity, retaining ordinal/clock/ID watermarks. A new producer needs a new streamId/adapter. */
  reset() {
    const retired = [...this.#active.values()].map(value => value.featureId);
    this.#active.clear(); this.#context = null;
    return retired;
  }
  snapshot() {
    return owned({ streamId: this.#streamId, active: [...this.#active.values()],
      lastReadAttempt: this.#lastReadAttempt, consumedWatermark: this.#consumed,
      nextFeatureId: this.#exhausted ? null : this.#nextFeatureId, idExhausted: this.#exhausted });
  }
  accept(input) {
    const output = { protocol: FEATURE_OBSERVATION_PROTOCOL, streamId: this.#streamId, state: 'unknown',
      reason: 'invalid-feature-result', inputReadAttempt: null, inputState: null, inputReason: null,
      provenance: null, consumedWatermark: owned(this.#consumed), observationWatermark: null,
      coordinateUnit: 'pixels', observations: [], retiredFeatureIds: [], continuityResetReasons: [], quality: null,
      identityQualification: 'software-exact-pixel-lineage', acquisitionQualification: 'unknown',
      nativeFrameIdentity: 'unknown', cameraCalibration: null, cameraImuExtrinsics: null,
      metricPose: null, walkingHeadingRad: null, walkingState: 'unknown', policy: null };
    const retire = reason => {
      output.retiredFeatureIds.push(...[...this.#active.values()].map(value => value.featureId));
      this.#active.clear(); output.continuityResetReasons.push(reason);
    };
    const fail = reason => { retire(reason); output.reason = reason; return output; };
    const result = record(input, 24);
    if (!result || result.protocol !== VISUAL_FEATURE_CONFIG.protocol || !['unknown', 'seeded', 'tracked', 'partial'].includes(result.state) ||
        !text(result.reason) || !integer(result.readAttempt) || result.coordinateUnit !== 'pixels' ||
        result.acquisitionQualification !== 'unknown' || !['unknown', 'source-reported-not-hardware-verified'].includes(result.nativeFrameIdentity) ||
        result.metricPose !== null || result.walkingHeadingRad !== null || result.walkingState !== 'unknown') return fail('invalid-feature-result');
    const policy = record(result.policy, 6);
    if (!policy || Object.keys(policy).length !== 6 || policy.id !== PARTIAL_FEATURE_POLICY.id ||
        policy.minimumIndividualTracks !== VISUAL_FEATURE_CONFIG.minTracks ||
        policy.canonicalCohortMinimumRatio !== VISUAL_FEATURE_CONFIG.minTrackRatio ||
        ![null, 80].includes(policy.futurePoolTarget) ||
        policy.canonicalGateStateForCurrentCohort !== (result.state === 'partial' ? 'unknown' : result.state) ||
        policy.canonicalGateReasonForCurrentCohort !== (result.state === 'partial' ? 'insufficient-consistent-tracks' : result.reason))
      return fail('invalid-individual-policy');
    output.policy = owned(policy);
    output.inputReadAttempt = result.readAttempt; output.inputState = result.state; output.inputReason = result.reason;
    const source = result.provenance === null ? null : provenance(result.provenance);
    const checkedQuality = quality(result.quality);
    output.provenance = owned(source); output.quality = checkedQuality;
    if (this.#lastReadAttempt !== null && result.readAttempt <= this.#lastReadAttempt) return fail('nonincreasing-read-attempt');
    const inputGap = this.#lastReadAttempt !== null && result.readAttempt - this.#lastReadAttempt !== 1;
    this.#lastReadAttempt = result.readAttempt;
    if (result.provenance !== null && !source || result.state !== 'unknown' && !source) return fail('invalid-result-provenance-or-quality');
    if (!source) return fail('source-unknown-without-provenance');
    output.nativeFrameIdentity = source.nativeFrameId === null ? 'unknown' : 'source-reported-not-hardware-verified';
    if (result.nativeFrameIdentity !== output.nativeFrameIdentity) return fail('inconsistent-native-identity-contract');
    let rollback = false, unknownClock = false;
    for (const name of CLOCKS) {
      const after = source[name];
      if (!after) continue;
      if (after.value === null) { unknownClock = true; continue; }
      const key = clockKey(after), before = this.#watermarks[name];
      if (before && before.key === key && (after.value < before.value || name === 'receiptClock' && after.value === before.value)) rollback = true;
      else this.#watermarks[name] = { key, value: after.value };
    }
    if (rollback) return fail('nonincreasing-source-clock');
    const context = contextKey(source);
    const changed = this.#context !== context;
    const previous = this.#consumed?.provenance;
    const receiptGap = !changed && previous && milliseconds(source.receiptClock) - milliseconds(previous.receiptClock) > VISUAL_FEATURE_CONFIG.maxReceiptGapMs;
    const duplicateNative = !changed && source.nativeFrameId !== null && source.nativeFrameId === previous?.nativeFrameId;
    this.#context = context;
    this.#consumed = { inputReadAttempt: result.readAttempt, provenance: owned(source) };
    output.consumedWatermark = owned(this.#consumed);
    if (!checkedQuality) return fail('invalid-result-provenance-or-quality');
    if (unknownClock) return fail('unknown-source-clock-value');
    if (duplicateNative) return fail('duplicate-source-reported-native-frame');
    if (changed) retire('source-context-change');
    if (inputGap) retire('input-read-gap');
    if (receiptGap) retire('receipt-gap');
    if (this.#exhausted) return fail('feature-id-exhausted');
    const sourceTracks = trackArray(result.tracks);
    if (!sourceTracks) return fail('invalid-track-array');
    if (result.state !== 'tracked' && result.state !== 'partial') {
      if (sourceTracks.length) return fail('tracks-on-unobserved-result');
      retire(result.state === 'seeded' ? 'source-seeded' : 'source-unknown');
      output.state = result.state === 'seeded' ? 'seeded' : 'unknown';
      output.reason = result.state === 'seeded' ? 'source-seeded' : 'source-unknown';
      return output;
    }
    if (sourceTracks.length < VISUAL_FEATURE_CONFIG.minTracks || checkedQuality.retained !== sourceTracks.length ||
        checkedQuality.previous < sourceTracks.length || checkedQuality.forwardAccepted < sourceTracks.length ||
        checkedQuality.retainedRatio !== sourceTracks.length / checkedQuality.previous ||
        (result.state === 'partial') !== (checkedQuality.retainedRatio < VISUAL_FEATURE_CONFIG.minTrackRatio)) return fail('inconsistent-tracked-quality');
    const tracks = [], fromKeys = new Set(), toKeys = new Set();
    for (let index = 0; index < sourceTracks.length; index++) {
      const track = record(sourceTracks[index], 3);
      const from = track && point(track.from, source), to = track && point(track.to, source);
      if (!track || !from || !to || !finite(track.forwardBackwardErrorPx) || track.forwardBackwardErrorPx < 0 ||
          track.forwardBackwardErrorPx > VISUAL_FEATURE_CONFIG.maxForwardBackwardErrorPx) return fail('invalid-feature-track');
      const fromKey = pointKey(from), toKey = pointKey(to);
      if (fromKeys.has(fromKey)) return fail('ambiguous-from-coordinates');
      if (toKeys.has(toKey)) return fail('ambiguous-current-coordinates');
      fromKeys.add(fromKey); toKeys.add(toKey); tracks.push({ fromKey, toKey, to, error: track.forwardBackwardErrorPx });
    }
    const newCount = tracks.filter(track => !this.#active.has(track.fromKey)).length;
    if (newCount && newCount - 1 > Number.MAX_SAFE_INTEGER - this.#nextFeatureId) {
      this.#exhausted = true; return fail('feature-id-exhausted');
    }
    const next = new Map(), retainedIds = new Set();
    for (const track of tracks) {
      const prior = this.#active.get(track.fromKey);
      const featureId = prior ? prior.featureId : this.#nextFeatureId;
      if (!prior) {
        if (this.#nextFeatureId === Number.MAX_SAFE_INTEGER) this.#exhausted = true;
        else this.#nextFeatureId++;
      }
      retainedIds.add(featureId);
      next.set(track.toKey, { featureId, ...track.to });
      output.observations.push({ featureId, ...track.to, forwardBackwardErrorPx: track.error,
        lineage: prior ? 'continued' : 'new' });
    }
    for (const value of this.#active.values()) if (!retainedIds.has(value.featureId)) output.retiredFeatureIds.push(value.featureId);
    this.#active = next;
    output.state = result.state === 'partial' ? 'partial-observed' : 'observed';
    output.reason = result.state === 'partial' ? 'individual-pixel-observations-cohort-retention-low' : 'current-pixel-observations-only';
    output.observationWatermark = owned(this.#consumed);
    return output;
  }
}
