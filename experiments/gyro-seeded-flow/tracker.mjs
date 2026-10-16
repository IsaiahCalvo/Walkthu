import cv from '../visual-features/vendor/jsfeat-selected.cjs';
import { createSeededLK } from './seeded-lk.mjs';
import { causalRotation, projectRotation, transpose, exactNs } from './rotation-seed.mjs';
const localLK = createSeededLK(cv);

export const VISUAL_FEATURE_CONFIG = Object.freeze({ protocol: 'visual-feature-frontend-v1',
  minWidth: 64, minHeight: 64, maxWidth: 640, maxHeight: 480, maxPixels: 307200,
  maxFeatures: 80, fastThreshold: 20, border: 12, spacing: 8, pyramidLevels: 3,
  lkWindow: 15, lkIterations: 30, lkEpsilon: .01, lkMinEigen: .0001,
  maxForwardBackwardErrorPx: 1, minTracks: 8, minTrackRatio: .5, maxReceiptGapMs: 250 });
const finite = x => typeof x === 'number' && Number.isFinite(x);
const id = x => typeof x === 'string' && x.trim().length > 0;
const copy = x => JSON.parse(JSON.stringify(x));
const clockNames = ['receiptClock', 'presentationClock', 'mediaClock', 'captureClock'];
function validClock(clock, required = false) {
  if (clock == null) return !required;
  return clock && typeof clock === 'object' && !Array.isArray(clock) && id(clock.id) && id(clock.epoch) &&
    ['ms', 's', 'unknown'].includes(clock.unit) &&
    (finite(clock.value) && clock.value >= 0 || !required && clock.value === null) &&
    (!required || ['ms', 's'].includes(clock.unit)) &&
    Object.values(clock).every(v => v === null || typeof v === 'string' || typeof v === 'boolean' || finite(v));
}
const clockKey = clock => clock == null ? null : JSON.stringify([clock.id, clock.epoch, clock.unit]);
const receiptMs = clock => clock.value * (clock.unit === 's' ? 1000 : 1);

/** Fixed pixel-only frontend. Pixels never become a user position or a walking heading. */
export class GyroSeededFeatureTracker {
  constructor(profile = null) {
    this.gyroProfile = profile === null ? null : structuredClone(profile);
    this.seedSourceNs = null; this.motionWatermark = null; this.motionFailed = false;
    this.lastGyroSeed = null;
    this.seedCounters = { availableFrames: 0, unavailableFrames: 0, invalidFrames: 0, forwardUsed: 0, backwardUsed: 0, fallbackPoints: 0, overflow: false };
    this.previous = null;
    this.context = null;
    this.clocks = null;
    this.watermarks = {};
    this.lastNativeFrameId = null;
    this.readAttempt = 0;
  }
  clear() { this.previous = null; this.seedSourceNs = null; }
  reset() { this.motionWatermark = null; this.motionFailed = false; this.clear(); this.context = null; this.clocks = null; this.watermarks = {}; this.lastNativeFrameId = null; }
  accept(frame, motion = null) {
    this.lastGyroSeed = { state: 'unavailable', reason: 'no-current-flow-pair', forwardUsed: 0, backwardUsed: 0, fallbackPoints: 0 };
    const output = { protocol: VISUAL_FEATURE_CONFIG.protocol, state: 'unknown', reason: 'invalid-frame',
      readAttempt: this.readAttempt++, provenance: null, coordinateUnit: 'pixels', tracks: [],
      quality: { seeded: 0, previous: 0, forwardAccepted: 0, retained: 0, retainedRatio: null },
      acquisitionQualification: 'unknown', nativeFrameIdentity: 'unknown', metricPose: null,
      walkingHeadingRad: null, walkingState: 'unknown' };
    const fail = reason => { this.clear(); output.reason = reason; return output; };
    const c = VISUAL_FEATURE_CONFIG;
    if (!frame || typeof frame !== 'object' || !id(frame.frameId) || !id(frame.epoch) || !id(frame.imageTransformId)) return fail('invalid-source-identity');
    const { width, height, format, data } = frame;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < c.minWidth || height < c.minHeight ||
        width > c.maxWidth || height > c.maxHeight || width * height > c.maxPixels || !['rgba8', 'gray8'].includes(format)) return fail('invalid-image-dimensions-or-format');
    if (!clockNames.every(name => validClock(frame[name], name === 'receiptClock')) || !finite(receiptMs(frame.receiptClock))) return fail('invalid-clock-contract');
    if (frame.nativeFrameId != null && !id(frame.nativeFrameId)) return fail('invalid-native-frame-id');
    if (frame.callbackFrameId != null && !id(frame.callbackFrameId) ||
        frame.callbackSequence != null && (!Number.isSafeInteger(frame.callbackSequence) || frame.callbackSequence < 0)) return fail('invalid-callback-identity');
    const rowBytes = width * (format === 'rgba8' ? 4 : 1);
    const stride = frame.stride ?? rowBytes;
    const clocks = Object.fromEntries(clockNames.map(name => [name, frame[name] == null ? null : copy(frame[name])]));
    const context = JSON.stringify([frame.frameId, frame.epoch, frame.imageTransformId, width, height,
      ...clockNames.map(name => clockKey(clocks[name]))]);
    const changed = context !== this.context;
    // One numeric watermark per slot survives absent/unknown values and bad pixels.
    // Explicit clock identity changes replace only that slot; this is not a per-epoch history map.
    let rollback = false;
    let unknownValue = false;
    for (const name of clockNames) {
      const after = clocks[name];
      if (!after) continue;
      if (!finite(after.value)) { unknownValue = true; continue; }
      const key = clockKey(after), before = this.watermarks[name];
      if (before && before.key === key && (after.value < before.value || name === 'receiptClock' && after.value === before.value)) {
        rollback = true;
      } else this.watermarks[name] = { key, value: after.value };
    }
    const gap = !changed && this.clocks && receiptMs(clocks.receiptClock) - receiptMs(this.clocks.receiptClock) > c.maxReceiptGapMs;
    const duplicateNative = !changed && frame.nativeFrameId != null && frame.nativeFrameId === this.lastNativeFrameId;
    this.clocks = clocks;
    this.context = context;
    this.lastNativeFrameId = frame.nativeFrameId ?? null;
    if (changed) this.clear();
    if (!Number.isSafeInteger(stride) || stride < rowBytes || stride > rowBytes + 4096 ||
        !(data instanceof Uint8Array || data instanceof Uint8ClampedArray) ||
        data.length < stride * (height - 1) + rowBytes || data.length > c.maxPixels * 8) return fail('invalid-pixel-buffer');
    output.provenance = { frameId: frame.frameId, epoch: frame.epoch, imageTransformId: frame.imageTransformId,
      width, height, format, stride, nativeFrameId: frame.nativeFrameId ?? null,
      callbackFrameId: frame.callbackFrameId ?? null, callbackSequence: frame.callbackSequence ?? null, ...copy(clocks) };
    output.nativeFrameIdentity = frame.nativeFrameId == null ? 'unknown' : 'source-reported-not-hardware-verified';
    if (rollback) return fail('nonincreasing-source-clock');
    if (unknownValue) return fail('unknown-source-clock-value');
    if (gap) return fail('receipt-gap');
    if (duplicateNative) return fail('duplicate-source-reported-native-frame');
    const packed = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++) packed.set(data.subarray(y * stride, y * stride + rowBytes), y * rowBytes);
    const gray = new cv.matrix_t(width, height, cv.U8_t | cv.C1_t);
    if (format === 'rgba8') cv.imgproc.grayscale(packed, width, height, gray, cv.COLOR_RGBA2GRAY);
    else gray.data.set(packed);
    if (this.previous && frame.nativeFrameId == null && gray.data.length === this.previous.gray.length &&
        gray.data.every((v, i) => v === this.previous.gray[i])) return fail('repeated-pixels-capture-freshness-unknown');
    let motionOwned = false;
    if (this.gyroProfile !== null) {
      try {
        motionOwned = this.gyroProfile.imageWidth === width && this.gyroProfile.imageHeight === height &&
          motion !== null && motion.frameId === frame.frameId && motion.frameEpoch === frame.epoch &&
          motion.imageTransformId === frame.imageTransformId && motion.callbackFrameId === frame.callbackFrameId &&
          motion.callbackSequence === frame.callbackSequence && typeof frame.callbackFrameId === 'string' &&
          Number.isSafeInteger(frame.callbackSequence) && motion.scope.imageTransformId === frame.imageTransformId &&
          motion.scope.cameraFrame === frame.frameId &&
          Object.keys(motion.scope).sort().join() === Object.keys(this.gyroProfile.scope).sort().join() &&
          Object.keys(this.gyroProfile.scope).every(key => motion.scope[key] === this.gyroProfile.scope[key]);
        if (motionOwned) {
          const stamp = exactNs(motion.currentNs);
          if (this.motionWatermark !== null && stamp <= this.motionWatermark) this.motionFailed = true;
          else this.motionWatermark = stamp;
          motionOwned = !this.motionFailed;
        }
      } catch { motionOwned = false; }
    }
    const nextSeedNs = motionOwned ? motion.currentNs : null;
    const pyramid = new cv.pyramid_t(c.pyramidLevels);
    pyramid.allocate(width, height, cv.U8_t | cv.C1_t);
    pyramid.build(gray, false);
    if (!this.previous) {
      // Pinned FAST reads an unwritten scratch slot zero. Fresh pool prevents prior calls
      // influencing the detector; keep upstream source untouched and bound the pool.
      cv.cache.allocate(30, 640 * 4);
      const corners = Array.from({ length: width * height }, () => new cv.keypoint_t(0, 0, 0, 0));
      cv.fast_corners.set_threshold(c.fastThreshold);
      const count = cv.fast_corners.detect(gray, corners, c.border);
      const ranked = corners.slice(0, count).sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
      const selected = [];
      for (const point of ranked) {
        if (selected.every(other => Math.hypot(point.x - other.x, point.y - other.y) >= c.spacing)) selected.push({ x: point.x, y: point.y });
        if (selected.length >= c.maxFeatures) break;
      }
      output.quality.seeded = selected.length;
      if (selected.length < c.minTracks) return fail('insufficient-seed-features');
      this.previous = { pyramid, gray: gray.data.slice(), points: selected }; this.seedSourceNs = nextSeedNs;
      output.state = 'seeded'; output.reason = changed ? 'source-context-seeded' : 'features-reseeded';
      return output;
    }
    const points = this.previous.points;
    const from = new Float32Array(points.flatMap(p => [p.x, p.y]));
    const forward = new Float32Array(from.length), backward = new Float32Array(from.length);
    const forwardStatus = new Uint8Array(points.length), backwardStatus = new Uint8Array(points.length);
    let forwardSeed = null, backwardSeed = null, rotation = null;
    this.lastGyroSeed = { state: 'unavailable', reason: this.gyroProfile === null ? 'disabled' : 'current-or-previous-motion-owner-unknown', forwardUsed: 0, backwardUsed: 0, fallbackPoints: points.length*2 };
    if (this.gyroProfile !== null && motionOwned && this.seedSourceNs !== null) {
      this.lastGyroSeed = causalRotation({ previousNs: this.seedSourceNs, currentNs: motion.currentNs, samples: motion.samples,
        scope: motion.scope, expectedScope: this.gyroProfile.scope, rotationImuFromCamera: this.gyroProfile.rotationImuFromCamera,
        biasPrior: this.gyroProfile.biasPrior });
      if (this.lastGyroSeed.state === 'available') {
        try {
          const prediction = projectRotation(this.gyroProfile.camera, this.lastGyroSeed.rotation, from, width, height, c.border);
          forwardSeed = prediction.points; rotation = this.lastGyroSeed.rotation;
          this.lastGyroSeed.forwardUsed = prediction.used; this.lastGyroSeed.fallbackPoints = prediction.fallback;
        } catch { this.lastGyroSeed = { state: 'invalid', reason: 'invalid-projection-profile', forwardUsed: 0, fallbackPoints: points.length*2 }; }
      }
    }
    localLK.track(this.previous.pyramid, pyramid, from, forward, points.length, c.lkWindow, c.lkIterations, forwardStatus, c.lkEpsilon, c.lkMinEigen, forwardSeed);
    if (rotation !== null) {
      try {
        const prediction = projectRotation(this.gyroProfile.camera, transpose(rotation), forward, width, height, c.border);
        backwardSeed = prediction.points; this.lastGyroSeed.backwardUsed = prediction.used; this.lastGyroSeed.fallbackPoints += prediction.fallback;
      } catch { this.lastGyroSeed.backwardUsed = 0; this.lastGyroSeed.fallbackPoints += points.length; }
    }
    localLK.track(pyramid, this.previous.pyramid, forward, backward, points.length, c.lkWindow, c.lkIterations, backwardStatus, c.lkEpsilon, c.lkMinEigen, backwardSeed);
    this.lastGyroSeed.backwardUsed ??= 0; this.lastGyroSeed.forwardUsed ??= 0; this.lastGyroSeed.fallbackPoints ??= points.length*2;
    const add = (key, count) => { if (this.seedCounters[key] > Number.MAX_SAFE_INTEGER-count) this.seedCounters.overflow = true; this.seedCounters[key] = Math.min(Number.MAX_SAFE_INTEGER, this.seedCounters[key]+count); };
    add(this.lastGyroSeed.state+'Frames', 1); add('forwardUsed', this.lastGyroSeed.forwardUsed); add('backwardUsed', this.lastGyroSeed.backwardUsed); add('fallbackPoints', this.lastGyroSeed.fallbackPoints);
    output.quality.previous = points.length;
    output.quality.forwardAccepted = Array.from(forwardStatus).filter(Boolean).length;
    const tracks = [];
    for (let i = 0; i < points.length; i++) {
      const x = forward[2 * i], y = forward[2 * i + 1];
      const error = Math.hypot(backward[2 * i] - from[2 * i], backward[2 * i + 1] - from[2 * i + 1]);
      if (forwardStatus[i] && backwardStatus[i] && finite(x) && finite(y) && finite(error) &&
          x >= c.border && x < width - c.border && y >= c.border && y < height - c.border && error <= c.maxForwardBackwardErrorPx) {
        tracks.push({ from: { ...points[i] }, to: { x, y }, forwardBackwardErrorPx: error });
      }
    }
    output.quality.retained = tracks.length; output.quality.retainedRatio = tracks.length / points.length;
    if (tracks.length < c.minTracks || output.quality.retainedRatio < c.minTrackRatio) return fail('insufficient-consistent-tracks');
    this.previous = { pyramid, gray: gray.data.slice(), points: tracks.map(t => ({ ...t.to })) }; this.seedSourceNs = nextSeedNs;
    output.tracks = tracks;
    output.state = 'tracked'; output.reason = 'pixel-correspondences-only';
    return output;
  }
}
