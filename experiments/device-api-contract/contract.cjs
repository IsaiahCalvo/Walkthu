'use strict';

const G = 9.80665;
const DEG = Math.PI / 180;
const STATES = new Set(['granted', 'denied', 'restricted', 'undetermined', 'not-required']);
const FEATURES = ['acceleration', 'gyroscope', 'magnetic-field', 'pressure', 'steps', 'location', 'ble-advertisements', 'ble-authorized-device', 'wifi-scan', 'wifi-current-network', 'wifi-rtt', 'uwb-ranging', 'ar-pose', 'scene-depth'];

// A platform label never asserts that physical hardware is present. Probe each feature.
function assessCapabilities({ platform, runtime, probes = {}, permissions = {}, secureContext = true, userGesture = false, visible = true, backgroundVerified = {} }) {
  if (!['ios', 'android', 'windows', 'chromeos'].includes(platform)) throw new TypeError('Unknown platform');
  if (!['native', 'expo-go', 'browser'].includes(runtime)) throw new TypeError('Unknown runtime');
  return Object.fromEntries(FEATURES.map(feature => {
    const permission = permissions[feature] ?? 'undetermined';
    if (!STATES.has(permission)) throw new TypeError(`Invalid permission for ${feature}`);
    let status = 'ready';
    const browserUnsupported = ['wifi-scan', 'wifi-current-network', 'wifi-rtt', 'uwb-ranging', 'ble-advertisements', 'pressure', 'steps'].includes(feature);
    const expoUnsupported = ['ble-advertisements', 'ble-authorized-device', 'wifi-scan', 'wifi-current-network', 'wifi-rtt', 'uwb-ranging', 'ar-pose', 'scene-depth'].includes(feature);
    const unsupportedExpoPlatform = runtime === 'expo-go' && !['ios', 'android'].includes(platform);
    const appleWifiScan = platform === 'ios' && feature === 'wifi-scan';
    const unsupportedRtt = feature === 'wifi-rtt' && platform !== 'android';
    if ((runtime === 'browser' && browserUnsupported) || (runtime === 'expo-go' && expoUnsupported) || appleWifiScan || unsupportedRtt || unsupportedExpoPlatform) status = 'unsupported-runtime';
    else if (runtime === 'browser' && !secureContext) status = 'insecure-context';
    else if (probes[feature] === false) status = 'absent';
    else if (probes[feature] !== true) status = 'not-probed';
    else if (permission === 'denied' || permission === 'restricted') status = 'permission-denied';
    else if (permission === 'undetermined') status = 'permission-required';
    else if (runtime === 'browser' && platform === 'ios' && ['acceleration', 'gyroscope', 'ar-pose', 'scene-depth'].includes(feature) && !userGesture) status = 'requires-user-gesture';
    else if (!visible && backgroundVerified[feature] !== true) status = 'background-unverified';
    return [feature, { platform, runtime, status, permission, available: status === 'ready', verification: 'runtime-probe-required', physicalAccuracyVerified: false }];
  }));
}

function finite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} must be finite`);
  return value;
}

function vector(value, keys = ['x', 'y', 'z'], factor = 1) {
  if (!value || typeof value !== 'object') throw new TypeError('Missing vector');
  return Object.fromEntries(['x', 'y', 'z'].map((key, index) => [key, finite(finite(value[keys[index]], keys[index]) * factor, `normalized ${key}`)]));
}

function integer(value, label) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new TypeError(`${label} must be an exact integer or decimal string`);
}

function createClock({ clockId, unit, sourceAnchor, sessionAnchorMs, basis = 'monotonic', uncertaintyMs = 0 }) {
  if (!clockId || !['s', 'ms', 'ns', 'unix-ms'].includes(unit)) throw new TypeError('Explicit clock ID and supported unit required');
  finite(sessionAnchorMs, 'sessionAnchorMs');
  if (sessionAnchorMs < 0 || finite(uncertaintyMs, 'uncertaintyMs') < 0) throw new RangeError('Clock anchor and uncertainty must be nonnegative');
  if (!['monotonic', 'wall'].includes(basis) || ((unit === 'unix-ms') !== (basis === 'wall'))) throw new TypeError('Wall timestamps require explicit wall clock basis');
  const anchor = unit === 'ns' ? integer(sourceAnchor, 'sourceAnchor') : finite(sourceAnchor, 'sourceAnchor');
  return {
    clockId, unit, basis, uncertaintyMs,
    map(value, id = clockId) {
      if (id !== clockId) throw new TypeError('Clock domain mismatch');
      const deltaMs = unit === 'ns' ? Number(integer(value, 'timestamp') - anchor) / 1e6 : (finite(value, 'timestamp') - anchor) * (unit === 's' ? 1000 : 1);
      const sessionMs = sessionAnchorMs + deltaMs;
      if (!Number.isFinite(sessionMs) || sessionMs < 0) throw new RangeError('Timestamp precedes session or exceeds range');
      return { sessionMs, uncertaintyMs, basis, clockId, sourceUnit: unit, sourceValue: typeof value === 'bigint' ? value.toString() : value };
    },
  };
}

const PROFILES = {
  'expo-ios-acceleration': { kind: 'acceleration', unit: 'm/s2', frame: 'ios-core-motion-device', gravity: 'included', groups: ['accelerometer'], scale: G, clock: 's' },
  'expo-android-acceleration': { kind: 'acceleration', unit: 'm/s2', frame: 'android-sensor-device', gravity: 'included', groups: ['accelerometer'], scale: G, clock: 's' },
  'expo-ios-gyroscope': { kind: 'angular-velocity', unit: 'rad/s', frame: 'ios-core-motion-device', groups: ['gyroscope'], scale: 1, clock: 's' },
  'expo-android-gyroscope': { kind: 'angular-velocity', unit: 'rad/s', frame: 'android-sensor-device', groups: ['gyroscope'], scale: 1, clock: 's' },
  'expo-ios-magnetic': { kind: 'magnetic-field', unit: 'T', frame: 'ios-core-motion-device', groups: ['magnetometer', 'device-motion-fusion'], scale: 1e-6, clock: 's' },
  'expo-ios-magnetic-raw': { kind: 'magnetic-field', unit: 'T', frame: 'ios-core-motion-device', groups: ['magnetometer'], scale: 1e-6, clock: 's' },
  'expo-android-magnetic': { kind: 'magnetic-field', unit: 'T', frame: 'android-sensor-device', groups: ['magnetometer'], scale: 1e-6, clock: 's' },
  'expo-ios-pressure': { kind: 'pressure', unit: 'Pa', frame: 'scalar', groups: ['barometer'], clock: 's' },
  'expo-android-pressure': { kind: 'pressure', unit: 'Pa', frame: 'scalar', groups: ['barometer'], clock: 's' },
  'android-native-acceleration': { kind: 'acceleration', unit: 'm/s2', frame: 'android-sensor-device', gravity: 'included', groups: ['accelerometer'], scale: 1, clock: 'ns' },
  'android-native-magnetic': { kind: 'magnetic-field', unit: 'T', frame: 'android-sensor-device', groups: ['magnetometer'], scale: 1e-6, clock: 'ns' },
  'android-native-pressure': { kind: 'pressure', unit: 'Pa', frame: 'scalar', groups: ['barometer'], clock: 'ns' },
  'android-native-gyroscope': { kind: 'angular-velocity', unit: 'rad/s', frame: 'android-sensor-device', groups: ['gyroscope'], scale: 1, clock: 'ns' },
  'windows-acceleration': { kind: 'acceleration', unit: 'm/s2', frame: 'windows-sensor-device', gravity: 'included', groups: ['accelerometer'], keys: ['AccelerationX', 'AccelerationY', 'AccelerationZ'], scale: G, clock: 'unix-ms' },
  'windows-gyroscope': { kind: 'angular-velocity', unit: 'rad/s', frame: 'windows-sensor-device', groups: ['gyroscope'], keys: ['AngularVelocityX', 'AngularVelocityY', 'AngularVelocityZ'], scale: DEG, clock: 'unix-ms' },
  'windows-magnetic': { kind: 'magnetic-field', unit: 'T', frame: 'windows-sensor-device', groups: ['magnetometer'], keys: ['MagneticFieldX', 'MagneticFieldY', 'MagneticFieldZ'], scale: 1e-6, clock: 'unix-ms' },
  'windows-pressure': { kind: 'pressure', unit: 'Pa', frame: 'scalar', groups: ['barometer'], clock: 'unix-ms' },
  'web-acceleration': { kind: 'acceleration', unit: 'm/s2', frame: 'web-device-motion-device', gravity: 'excluded', groups: ['accelerometer', 'device-motion-fusion'], scale: 1, clock: 'ms' },
  'web-acceleration-gravity': { kind: 'acceleration', unit: 'm/s2', frame: 'web-device-motion-device', gravity: 'included', groups: ['accelerometer'], scale: 1, clock: 'ms' },
  'arkit-pose': { kind: 'pose', unit: 'm', frame: 'arkit-session-local', groups: ['camera', 'accelerometer', 'gyroscope', 'vision-inertial-fusion'], clock: 's' },
  'arcore-pose': { kind: 'pose', unit: 'm', frame: 'arcore-session-local', groups: ['camera', 'accelerometer', 'gyroscope', 'vision-inertial-fusion'], clock: 'ns' },
  'webxr-pose': { kind: 'pose', unit: 'm', frame: 'webxr-session-local', groups: ['camera', 'vision-inertial-fusion'], clock: 'ms' },
  'web-gyroscope': { kind: 'angular-velocity', unit: 'rad/s', frame: 'web-device-motion-device', groups: ['gyroscope', 'device-motion-fusion'], keys: ['beta', 'gamma', 'alpha'], scale: DEG, clock: 'ms' },
};

function capabilityForKind(kind) { return kind === 'angular-velocity' ? 'gyroscope' : kind === 'pose' ? 'ar-pose' : kind; }

function createNormalizer({ sessionId, deviceId, clock, capabilities }) {
  if (!sessionId || !deviceId || !clock?.map || !capabilities) throw new TypeError('Session, device, clock and capabilities required');
  const previous = new Map();
  return {
    ingest({ profile: profileName, streamId, timestamp, clockId, arrivalSessionMs, value, sourceSequence = null, verification = 'simulated' }) {
      const profile = PROFILES[profileName];
      if (!profile) return { accepted: false, reason: 'unknown-profile' };
      if (clockId !== clock.clockId) return { accepted: false, reason: 'clock-domain-mismatch' };
      if (!streamId) return { accepted: false, reason: 'missing-stream-id' };
      const capability = capabilities[capabilityForKind(profile.kind)];
      if (!capability?.available) return { accepted: false, reason: capability?.status ?? 'capability-unknown' };
      const expectedPlatform = profileName.startsWith('expo-ios-') || profileName === 'arkit-pose' ? 'ios' : profileName.startsWith('expo-android-') || profileName.startsWith('android-native-') || profileName === 'arcore-pose' ? 'android' : profileName.startsWith('windows-') ? 'windows' : null;
      if (expectedPlatform && capability.platform !== expectedPlatform) return { accepted: false, reason: 'profile-platform-mismatch' };
      const webProfile = profileName.startsWith('web-') || profileName.startsWith('webxr-');
      if (webProfile !== (capability.runtime === 'browser')) return { accepted: false, reason: 'profile-runtime-mismatch' };
      if (!['simulated', 'physical'].includes(verification)) return { accepted: false, reason: 'invalid-verification-level' };
      if (clock.unit !== profile.clock) return { accepted: false, reason: 'source-clock-unit-mismatch' };
      try {
        finite(arrivalSessionMs, 'arrivalSessionMs');
        const time = clock.map(timestamp, clockId);
        if (arrivalSessionMs < 0 || time.sessionMs > arrivalSessionMs + time.uncertaintyMs) throw new RangeError('Sample time cannot exceed arrival outside clock uncertainty');
        let measurement;
        if (profile.kind === 'pressure') {
          const hPa = profileName.startsWith('windows-') ? value?.StationPressureInHectopascals : value?.pressure;
          const pressure = finite(finite(hPa, 'pressure') * 100, 'normalized pressure');
          if (pressure <= 0) throw new RangeError('Pressure must be positive');
          measurement = { pressure };
          if (value.relativeAltitude != null) measurement.relativeAltitudeM = finite(value.relativeAltitude, 'relativeAltitude');
        } else if (profile.kind === 'pose') {
          const position = vector(value?.position);
          if (!value.referenceId || !['tracking', 'limited', 'lost'].includes(value.trackingState)) throw new TypeError('Pose reference ID and tracking state required');
          const quaternion = Object.fromEntries(['x', 'y', 'z', 'w'].map(key => [key, finite(value.quaternion?.[key], `quaternion.${key}`)]));
          if (Math.abs(Math.hypot(...Object.values(quaternion)) - 1) > 0.01) throw new RangeError('Quaternion must be normalized');
          if (profileName === 'arcore-pose' && !value.frameId) throw new TypeError('ARCore pose requires captured frame identity');
          measurement = { position, quaternion, referenceId: value.referenceId, frameId: value.frameId ?? null, anchorId: value.anchorId ?? null, trackingState: value.trackingState, floorPlanRegistration: 'not-provided' };
        } else measurement = vector(value, profile.keys, profile.scale);
        const sample = { sessionId, deviceId, streamId, profile: profileName, sourceSequence, kind: profile.kind, unit: profile.unit, frame: profile.frame, gravity: profile.gravity ?? 'not-applicable', measurement, time, arrivalSessionMs, deliveryDelayMs: arrivalSessionMs - time.sessionMs, correlationGroups: profile.groups.map(group => `${deviceId}:${group}`), verification };
        if (profile.kind === 'pose' && measurement.trackingState === 'lost') return { accepted: false, reason: 'tracking-lost', sample };
        const prior = previous.get(streamId);
        if (prior && prior.profile !== profileName) return { accepted: false, reason: 'stream-profile-changed', sample };
        if (prior && time.sessionMs <= prior.sessionMs) return { accepted: false, reason: time.sessionMs === prior.sessionMs ? 'duplicate-timestamp' : 'out-of-order', sample };
        previous.set(streamId, { profile: profileName, sessionMs: time.sessionMs });
        return { accepted: true, sample };
      } catch (error) { return { accepted: false, reason: 'invalid-measurement', detail: error.message }; }
    },
  };
}

// Extract each native component's timestamp; an Expo motion callback is not one
// synchronous IMU frame. No derived Android gravity channel is emitted here.
function splitExpoMotion(platform, event) {
  if (!['ios', 'android'].includes(platform)) throw new TypeError('Expo native platform required');
  const output = [];
  if (event.acceleration) output.push({ channel: 'linear-acceleration', timestamp: event.acceleration.timestamp, value: vector(event.acceleration), unit: 'm/s2', frame: platform === 'ios' ? 'ios-core-motion-device' : 'android-sensor-device', correlationGroups: ['accelerometer', 'device-motion-fusion'] });
  if (event.rotationRate) {
    const keys = platform === 'ios' ? ['gamma', 'beta', 'alpha'] : ['alpha', 'beta', 'gamma'];
    output.push({ channel: 'angular-velocity', timestamp: event.rotationRate.timestamp, value: vector(event.rotationRate, keys, DEG), unit: 'rad/s', frame: platform === 'ios' ? 'ios-core-motion-device' : 'android-sensor-device', correlationGroups: ['gyroscope', 'device-motion-fusion'] });
  }
  return { channels: output, requestedNativeIntervalMs: event.interval == null ? null : finite(event.interval, 'interval') * (platform === 'ios' ? 1000 : 1), quarantinedChannels: event.accelerationIncludingGravity && platform === 'android' ? ['accelerationIncludingGravity: native implementation subtracts 2*gravity; frame/sign needs independent qualification'] : [] };
}

function intervalArgument({ platform, packageVersion, sensor, desiredMs, nativeBuildFingerprint = null, cadenceEvidence = null }) {
  if (finite(desiredMs, 'desiredMs') <= 0) throw new RangeError('Interval must be positive');
  if (sensor === 'barometer' && platform === 'ios') return { configurable: false, argument: null, reason: 'CMAltimeter cadence is system-controlled' };
  const rawCandidate = platform === 'ios' && packageVersion === '57.0.3' && sensor === 'magnetometerUncalibrated';
  const measuredUnitMismatch = rawCandidate && nativeBuildFingerprint && cadenceEvidence?.nativeBuildFingerprint === nativeBuildFingerprint && cadenceEvidence?.requestedIntervalMs === desiredMs && Number.isFinite(cadenceEvidence?.observedIntervalMs) && cadenceEvidence.observedIntervalMs / desiredMs > 900 && cadenceEvidence.observedIntervalMs / desiredMs < 1100;
  return {
    configurable: true,
    argument: measuredUnitMismatch ? desiredMs / 1000 : desiredMs,
    workaround: measuredUnitMismatch ? 'observed-ios-raw-magnetic-seconds' : null,
    reportedJsPackageVersion: packageVersion,
    detectedNativeModuleVersion: 'unknown',
    nativeBuildFingerprint,
    requiresCadenceQualification: rawCandidate && !measuredUnitMismatch,
    actualRateMustBeMeasured: true,
    nativeCadenceAfterChangeRequired: Boolean(measuredUnitMismatch),
  };
}

function sharedEvidenceGroups(a, b) {
  return a.correlationGroups.filter(group => b.correlationGroups.includes(group));
}

module.exports = { G, DEG, FEATURES, PROFILES, assessCapabilities, createClock, createNormalizer, splitExpoMotion, intervalArgument, sharedEvidenceGroups };
