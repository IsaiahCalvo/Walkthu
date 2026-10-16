'use strict';
// Original capture-metadata admission helpers. Pixels remain local to their existing capture source.
const finite = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER;
const text = x => typeof x === 'string' && x.length > 0 && x.length <= 256;
const integer = x => Number.isSafeInteger(x) && x >= 0;
const size = x => integer(x) && x > 0 && x <= 16384;
const clockSemantics = new Set(['receipt-only', 'callback-execution', 'presentation-media-time',
  'presentation-submission', 'expected-display-prediction', 'source-reported-acquisition', 'source-reported-receive']);
function freeze(x) { if (x && typeof x === 'object') { for (const v of Object.values(x)) freeze(v); Object.freeze(x); } return x; }
function clock(value, required = false) {
  if (value == null) { if (required) throw TypeError('required-clock'); return null; }
  if (!text(value.id) || !text(value.epoch) || !finite(value.value) || !['ms', 's'].includes(value.unit) || !clockSemantics.has(value.semantics)) throw TypeError('invalid-clock');
  // Copy only primitive raw identity. Incoming mapping/calibration flags cannot qualify acquisition.
  return { id: value.id, epoch: value.epoch, value: value.value, unit: value.unit, semantics: value.semantics,
    domain: value.domain === 'dom-performance' || value.domain === 'video-media-timeline' ? value.domain : null,
    reportedMappedSessionMs: finite(value.mappedSessionMs) ? value.mappedSessionMs : null,
    reportedMappingErrorMs: finite(value.mappingErrorMs) ? value.mappingErrorMs : null,
    mappedSessionMs: null, mappingErrorMs: null, acquisitionQualified: false };
}
function dimensions(width, height) { if (!size(width) || !size(height)) throw TypeError('invalid-dimensions'); return { width, height }; }
function common(route, value) {
  if (!value || typeof value !== 'object' || !text(value.frameId) || !text(value.epoch) || !integer(value.callbackSequence)) throw TypeError('invalid-frame-identity');
  return { protocol: 'go-vio-capture-metadata-v1', route, frameId: value.frameId, epoch: value.epoch,
    callbackSequence: value.callbackSequence, callbackFrameId: text(value.callbackFrameId) ? value.callbackFrameId : null, callbackIdentitySemantics: 'adapter-ordinal-not-native-capture-id',
    ...dimensions(value.width, value.height), nativeCaptureId: null, exposureDurationSeconds: null,
    exposureTimestampConvention: 'unknown', intrinsics: null, cameraModel: null, cameraToImuExtrinsics: null,
    cameraToImuClockMapping: null, imuAxisQualification: 'unknown', physicalSensorToPresentedRotation: null,
    physicalMirroring: 'unknown', nativeBuildIdentity: null, acquisitionQualification: 'unknown',
    metricProviderEligible: false, metricPose: null, walkingHeadingRad: null,
    blockers: ['camera-intrinsics-and-model-unknown', 'camera-to-imu-extrinsics-unknown',
      'camera-acquisition-uncertainty-unknown', 'camera-to-imu-source-clock-mapping-unknown',
      'physical-camera-to-output-axis-qualification-unknown', 'actual-installed-runtime-unqualified'] };
}
function summarizeBrowserFrame(value) {
  const out = common('expo-dom-browser-camera', value);
  if (!['video-frame-callback', 'animation-frame-fallback'].includes(value.timingMode) || !text(value.imageTransformId)) throw TypeError('invalid-browser-presentation');
  const p = value.pixelTransform;
  if (!p || typeof p.scale !== 'number' || !Number.isFinite(p.scale) || p.scale <= 0 ||
    !Number.isFinite(p.translateX) || !Number.isFinite(p.translateY) || p.convention !== 'source-video-pixels-to-output-pixels' ||
    p.padding !== 'transparent-letterbox') throw TypeError('invalid-browser-transform');
  out.sourceDimensions = dimensions(value.sourceWidth, value.sourceHeight);
  const orientation = value.orientation;
  if (!orientation || orientation.basis !== 'browser-presented-video-pixels' || orientation.rotationAppliedDegrees !== 0 || orientation.mirrorApplied !== false ||
    !(orientation.screenAngleDegrees === null || typeof orientation.screenAngleDegrees === 'number' && Number.isFinite(orientation.screenAngleDegrees))) throw TypeError('invalid-presented-orientation');
  out.orientation = { basis: orientation.basis, rotationAppliedDegrees: 0, mirrorApplied: false, screenAngleDegrees: orientation.screenAngleDegrees,
    physicalSensorToPresentedRotation: null };
  out.imageTransformId = value.imageTransformId;
  out.pixelTransform = { scale: p.scale, translateX: p.translateX, translateY: p.translateY,
    convention: p.convention, padding: p.padding };
  out.timingMode = value.timingMode;
  // Image Capture extends getSettings in some UAs; these are track settings, never per-frame telemetry/K.
  const settings = value.settings ?? {};
  out.reportedTrackSettings = { facingMode: ['environment', 'user', 'left', 'right'].includes(settings.facingMode) ? settings.facingMode : null,
    frameRate: finite(settings.frameRate) ? settings.frameRate : null, aspectRatio: finite(settings.aspectRatio) ? settings.aspectRatio : null,
    zoom: finite(settings.zoom) ? settings.zoom : null, focusDistanceSetting: finite(settings.focusDistance) ? settings.focusDistance : null,
    exposureMode: ['none', 'manual', 'single-shot', 'continuous'].includes(settings.exposureMode) ? settings.exposureMode : null,
    exposureTime: finite(settings.exposureTime) ? { value: settings.exposureTime, unit: '100-microseconds', semantics: 'track-setting-not-per-frame-exposure' } : null };
  out.opticalConfigurationId = JSON.stringify([out.reportedTrackSettings.facingMode, out.reportedTrackSettings.zoom, out.reportedTrackSettings.focusDistanceSetting]);
  out.receiptClock = clock(value.receiptClock, true);
  if (out.receiptClock.semantics !== 'receipt-only' || out.receiptClock.domain !== 'dom-performance') throw TypeError('invalid-browser-receipt');
  out.callbackClock = clock(value.callbackClock, true);
  out.captureClock = clock(value.captureClock);
  if (out.captureClock && (out.captureClock.semantics !== 'source-reported-acquisition' || out.captureClock.domain !== 'dom-performance')) throw TypeError('invalid-capture-semantics');
  out.presentationClock = clock(value.presentationClock);
  out.mediaClock = clock(value.mediaClock, true);
  out.expectedDisplayClock = clock(value.expectedDisplayClock);
  out.receiveClock = clock(value.receiveClock);
  const expected = { receiptClock: ['receipt-only', 'ms', 'dom-performance'], callbackClock: ['callback-execution', 'ms', 'dom-performance'],
    captureClock: ['source-reported-acquisition', 'ms', 'dom-performance'], presentationClock: ['presentation-submission', 'ms', 'dom-performance'],
    mediaClock: ['presentation-media-time', 's', 'video-media-timeline'], expectedDisplayClock: ['expected-display-prediction', 'ms', 'dom-performance'],
    receiveClock: ['source-reported-receive', 'ms', 'dom-performance'] };
  for (const [key, [semantics, unit, domain]] of Object.entries(expected)) {
    const c = out[key];
    if (c && (c.epoch !== out.epoch || c.semantics !== semantics || c.unit !== unit || c.domain !== domain)) throw TypeError('browser-clock-field-contract');
  }
  const raw = value.raw;
  if (!raw || !(raw.presentedFrames === null || integer(raw.presentedFrames))) throw TypeError('invalid-composition-counter');
  out.reportedMediaDimensions = { width: finite(raw.metadataWidth) ? raw.metadataWidth : null, height: finite(raw.metadataHeight) ? raw.metadataHeight : null };
  out.presentedFrames = raw.presentedFrames;
  out.presentedFramesSemantics = 'composition-counter-not-native-capture-id';
  out.sourceReportedCaptureTime = out.captureClock !== null;
  out.pixelAvailability = 'outside-this-metadata-envelope';
  out.scope = 'browser-presented-pixels-exact-output-transform-not-physical-sensor-calibration';
  return freeze(out);
}
function summarizeNativeCamera(value) {
  if (value?.kind !== 'camera-pixel-candidate') throw TypeError('invalid-native-camera-kind');
  const out = common('expo-camera-gl-summary', value);
  if (!text(value.pixelTransform) || value.previewCropUsedForCalibration !== false ||
    !value.readbackPerformance || !finite(value.readbackPerformance.beforeMs) ||
    !finite(value.readbackPerformance.afterMs) || value.readbackPerformance.afterMs < value.readbackPerformance.beforeMs) throw TypeError('invalid-native-readback');
  out.receiptClock = clock(value.receiptClock, true);
  if (out.receiptClock.value < value.readbackPerformance.afterMs) throw TypeError('receipt-precedes-readback-completion');
  if (out.receiptClock.domain !== null || out.receiptClock.id !== 'expo-js-performance' || out.receiptClock.epoch !== out.epoch || out.receiptClock.semantics !== 'receipt-only' || out.receiptClock.unit !== 'ms') throw TypeError('invalid-native-receipt');
  out.callbackClock = null; out.captureClock = null; out.presentationClock = null; out.mediaClock = null;
  out.expectedDisplayClock = null; out.receiveClock = null;
  out.imageTransformId = value.pixelTransform; out.sourceDimensions = null;
  out.readbackPerformance = { beforeMs: value.readbackPerformance.beforeMs, afterMs: value.readbackPerformance.afterMs,
    semantics: 'js-draw-readback-processing-bounds-not-camera-acquisition' };
  out.sourceReportedCaptureTime = false;
  out.pixelAvailability = 'existing-native-summary-has-no-pixels-or-current-feature-observations';
  out.scope = 'native-summary-diagnostic-not-per-frame-backend-input';
  out.blockers.push('native-camera-texture-timestamp-and-freshness-not-exported', 'per-frame-observations-not-in-summary');
  return freeze(out);
}
/** Exactly one current context and seven clock watermarks; reset must also reset the backend. */
function createCaptureEpochGuard({ route, epoch }) {
  if (!text(epoch) || !['expo-dom-browser-camera', 'expo-camera-gl-summary'].includes(route)) throw TypeError('explicit-route-epoch-required');
  let expectedEpoch = epoch, context = null, lastSequence = null, invalid = null;
  const watermarks = new Map();
  function reset(nextEpoch) {
    if (!text(nextEpoch) || nextEpoch === expectedEpoch) throw TypeError('fresh-capture-epoch-required');
    expectedEpoch = nextEpoch; context = null; lastSequence = null; invalid = null; watermarks.clear();
  }
  function accept(raw) {
    if (invalid) return freeze({ accepted: false, reason: invalid, metadata: null });
    try {
      const value = route === 'expo-dom-browser-camera' ? summarizeBrowserFrame(raw) : summarizeNativeCamera(raw);
      const signature = JSON.stringify([value.frameId, value.width, value.height, value.sourceDimensions, value.imageTransformId, value.pixelTransform ?? null, value.orientation ?? null, value.opticalConfigurationId ?? null]);
      if (value.epoch !== expectedEpoch) throw TypeError('capture-epoch-changed-reset-required');
      if (context !== null && context !== signature) throw TypeError('camera-geometry-or-source-changed-reset-required');
      if (lastSequence !== null && value.callbackSequence <= lastSequence) throw TypeError('callback-ordinal-not-increasing');
      for (const name of ['receiptClock', 'callbackClock', 'captureClock', 'presentationClock', 'mediaClock', 'expectedDisplayClock', 'receiveClock']) {
        const c = value[name]; if (!c) continue; const old = watermarks.get(name);
        if (old && (old.id !== c.id || old.epoch !== c.epoch || old.unit !== c.unit || old.semantics !== c.semantics || c.value < old.value)) throw TypeError('raw-clock-context-or-order-changed-reset-required');
      }
      context = signature; lastSequence = value.callbackSequence;
      for (const name of ['receiptClock', 'callbackClock', 'captureClock', 'presentationClock', 'mediaClock', 'expectedDisplayClock', 'receiveClock']) if (value[name]) watermarks.set(name, value[name]);
      return freeze({ accepted: true, reason: 'metadata-diagnostic-only', metadata: value });
    } catch (error) { invalid = error instanceof TypeError ? error.message : 'invalid-capture-metadata'; return freeze({ accepted: false, reason: invalid, metadata: null }); }
  }
  return { accept, reset };
}
// Enclose arithmetic on the exact received binary64 values; native clock precision remains unknown.
function nextUp(value) {
  if (value === Infinity) return value;
  if (value === 0) return Number.MIN_VALUE;
  const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value, false);
  const bits = view.getBigUint64(0, false); view.setBigUint64(0, value > 0 ? bits + 1n : bits - 1n, false);
  return view.getFloat64(0, false);
}
const nextDown = value => -nextUp(-value);
function exactNonnegativeFloatUnits(value) {
  const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value, false);
  const bits = view.getBigUint64(0, false), exponent = Number((bits >> 52n) & 2047n);
  const significand = (bits & ((1n << 52n) - 1n)) + (exponent === 0 ? 0n : 1n << 52n);
  return significand << BigInt(exponent === 0 ? 0 : exponent - 1);
}
/** Reuse Expo DOM RPC for this four-timestamp probe; this helper is not a transport or source-clock mapper. */
function createReceiptRoundTrip({ nativeClockId, nativeEpoch, domClockId, domEpoch, maxRoundTripMs = 250 }) {
  if (![nativeClockId, nativeEpoch, domClockId, domEpoch].every(text) || !finite(maxRoundTripMs) || maxRoundTripMs <= 0 || maxRoundTripMs > 1000) throw TypeError('invalid-receipt-context');
  let generation = 0, sequence = 0, pending = null, bound = null, lastNative = null, lastDom = null;
  function invalidate() { generation++; pending = null; bound = null; lastNative = null; lastDom = null; }
  function begin(nativeSendMs) {
    if (!finite(nativeSendMs) || (lastNative !== null && nativeSendMs < lastNative)) { invalidate(); return null; }
    if (pending || !Number.isSafeInteger(sequence)) return null;
    lastNative = nativeSendMs; bound = null;
    pending = { generation, sequence: sequence++, nativeSendMs, nativeClockId, nativeEpoch, domClockId, domEpoch };
    return freeze({ ...pending });
  }
  function finish(reply, nativeReceiveMs, { equalRateClocksAttested = false } = {}) {
    const p = pending; pending = null; bound = null;
    if (!p || !reply || reply.generation !== p.generation || reply.sequence !== p.sequence ||
      reply.nativeClockId !== nativeClockId || reply.nativeEpoch !== nativeEpoch || reply.domClockId !== domClockId || reply.domEpoch !== domEpoch ||
      !finite(nativeReceiveMs) || nativeReceiveMs < p.nativeSendMs || !finite(reply.domReceiveMs) || !finite(reply.domSendMs) ||
      reply.domSendMs < reply.domReceiveMs || (lastDom !== null && reply.domReceiveMs < lastDom)) { invalidate(); return freeze({ accepted: false, reason: 'invalid-or-stale-receipt-probe', mapping: null }); }
    lastNative = nativeReceiveMs; lastDom = reply.domSendMs;
    const lowerOffsetMs = nextDown(reply.domSendMs - nativeReceiveMs), upperOffsetMs = nextUp(reply.domReceiveMs - p.nativeSendMs);
    const impossibleDelay = exactNonnegativeFloatUnits(reply.domSendMs) - exactNonnegativeFloatUnits(reply.domReceiveMs) >
      exactNonnegativeFloatUnits(nativeReceiveMs) - exactNonnegativeFloatUnits(p.nativeSendMs);
    if (exactNonnegativeFloatUnits(nativeReceiveMs) - exactNonnegativeFloatUnits(p.nativeSendMs) > exactNonnegativeFloatUnits(maxRoundTripMs) || impossibleDelay || equalRateClocksAttested !== true) return freeze({ accepted: false, reason: equalRateClocksAttested === true ? 'receipt-probe-outside-bounds' : 'equal-rate-clock-assumption-unattested', mapping: null });
    bound = freeze({ nativeClockId, nativeEpoch, domClockId, domEpoch, generation,
      lowerOffsetMs, upperOffsetMs, nativeSendMs: p.nativeSendMs, nativeReceiveMs,
      semantics: 'conditional-receipt-offset-interval', arithmetic: 'outward-rounded-binary64-subtraction-and-addition', assumptions: 'equal-rate-clocks-nonnegative-transport-delay-exact-probe-timestamps',
      timestampPrecisionErrorMs: null, driftBoundPpm: null, sourceAcquisitionMapping: null, acquisitionQualified: false });
    return freeze({ accepted: true, reason: 'conditional-receipt-offset-only', mapping: bound });
  }
  function mapReceipt({ id, epoch, value, unit, semantics }) {
    if (!bound || id !== nativeClockId || epoch !== nativeEpoch || unit !== 'ms' || semantics !== 'receipt-only' || !finite(value) || value < bound.nativeSendMs || value > bound.nativeReceiveMs) return null;
    return freeze({ lowerDomMs: nextDown(value + bound.lowerOffsetMs), upperDomMs: nextUp(value + bound.upperOffsetMs),
      semantics: 'conditional-receipt-coordinate-not-acquisition', acquisitionQualified: false, mappingErrorMs: null });
  }
  return { begin, finish, mapReceipt, invalidate };
}
/** Raw standalone streams are asynchronous: this does not manufacture a paired backend ImuData sample. */
function summarizeIOSImu(kind, sample, receipt, sourceEpoch) {
  if (!['accelerometer', 'gyroscope'].includes(kind) || !text(sourceEpoch) || !sample ||
    !finite(sample.timestamp) || ![sample.x, sample.y, sample.z].every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1000000)) throw TypeError('invalid-ios-imu');
  const r = clock(receipt, true);
  if (r.domain !== null || r.id !== 'expo-js-performance' || r.unit !== 'ms' || r.semantics !== 'receipt-only') throw TypeError('invalid-ios-imu-receipt');
  return freeze({ protocol: 'go-vio-native-imu-metadata-v1', kind, values: [sample.x, sample.y, sample.z],
    unit: kind === 'accelerometer' ? 'g' : 'rad/s', gravityIncluded: kind === 'accelerometer' ? true : null,
    sourceClock: { id: 'ios-coremotion-time-since-device-boot', epoch: sourceEpoch, value: sample.timestamp, unit: 's',
      semantics: 'source-reported-sample-time', numericRepresentation: 'source-binary64-seconds-not-exact-integer-nanoseconds' },
    receiptClock: r, cameraClockMapping: null, sourceToReceiptClockMapping: null, cameraToImuExtrinsics: null,
    nativeBuildIdentity: null, pairedAccelerometerGyroscopeSample: null, backendInput: null,
    metricProviderEligible: false, axisFrame: 'native-device-axes-camera-alignment-unqualified' });
}
/** Mechanical conversion of the received binary64 number, not recovery of native sensor precision. */
function binary64SecondsToNanoseconds(value) {
  if (!finite(value) || Object.is(value, -0)) throw TypeError('nonnegative-source-seconds-required');
  const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value, false);
  const bits = view.getBigUint64(0, false), exponent = Number((bits >> 52n) & 2047n);
  let significand = bits & ((1n << 52n) - 1n);
  if (exponent !== 0) significand += 1n << 52n;
  const shift = exponent === 0 ? -1074 : exponent - 1023 - 52;
  let numerator = significand * 1000000000n, denominator = 1n;
  if (shift >= 0) numerator <<= BigInt(shift); else denominator <<= BigInt(-shift);
  let result = numerator / denominator; const remainder = numerator % denominator;
  if (2n * remainder > denominator || (2n * remainder === denominator && result % 2n === 1n)) result++;
  if (result > 9223372036854775807n) throw TypeError('source-nanosecond-int64-overflow');
  return freeze({ rawSeconds: value, rawBinary64Hex: bits.toString(16).padStart(16, '0'), integerNanoseconds: result.toString(),
    conversion: 'nearest-even-of-exact-received-binary64-seconds-times1e9', conversionRoundingBoundNs: .5,
    nativeAcquisitionUncertaintyNs: null, sourceClockMapping: null });
}
module.exports = { summarizeBrowserFrame, summarizeNativeCamera, summarizeIOSImu, createCaptureEpochGuard, createReceiptRoundTrip, binary64SecondsToNanoseconds };
