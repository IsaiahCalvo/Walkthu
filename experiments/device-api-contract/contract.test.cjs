'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { G, DEG, FEATURES, assessCapabilities, createClock, createNormalizer, splitExpoMotion, intervalArgument, sharedEvidenceGroups } = require('./contract.cjs');
const ready = platform => assessCapabilities({ platform, runtime: 'native', probes: Object.fromEntries(FEATURES.map(name => [name, true])), permissions: Object.fromEntries(FEATURES.map(name => [name, 'granted'])) });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function normalizer(platform = 'ios', unit = 's', sourceAnchor = 100, basis = 'monotonic') {
  return createNormalizer({ sessionId: 'walk-1', deviceId: 'device-1', capabilities: ready(platform), clock: createClock({ clockId: 'native-boot', unit, sourceAnchor, sessionAnchorMs: 0, basis }) });
}
function input(profile, extra = {}) { return { profile, streamId: profile, timestamp: 100.1, clockId: 'native-boot', arrivalSessionMs: 120, value: { x: 1, y: 2, z: 3 }, ...extra }; }

test('platform families do not manufacture hardware or permission', () => {
  for (const platform of ['ios', 'android', 'windows', 'chromeos']) {
    const result = assessCapabilities({ platform, runtime: 'native' });
    assert.equal(result.pressure.status, 'not-probed');
    const absent = assessCapabilities({ platform, runtime: 'native', probes: { pressure: false } });
    assert.equal(absent.pressure.status, 'absent');
  }
});

test('permission denied and missing sensors produce no measurements', () => {
  for (const [permission, probe, expected] of [['denied', true, 'permission-denied'], ['granted', false, 'absent'], ['undetermined', true, 'permission-required']]) {
    const capabilities = assessCapabilities({ platform: 'ios', runtime: 'native', probes: { acceleration: probe }, permissions: { acceleration: permission } });
    const source = createNormalizer({ sessionId: 's', deviceId: 'd', capabilities, clock: createClock({ clockId: 'native-boot', unit: 's', sourceAnchor: 100, sessionAnchorMs: 0 }) });
    assert.equal(source.ingest(input('expo-ios-acceleration')).reason, expected);
  }
});

test('Expo Go cannot gain native radios/AR from a JavaScript capability claim', () => {
  const caps = assessCapabilities({ platform: 'ios', runtime: 'expo-go', probes: { 'wifi-scan': true, 'ble-advertisements': true, 'ar-pose': true }, permissions: { 'wifi-scan': 'granted', 'ble-advertisements': 'granted', 'ar-pose': 'granted' } });
  for (const key of ['wifi-scan', 'ble-advertisements', 'ar-pose']) assert.equal(caps[key].status, 'unsupported-runtime');
  assert.equal(ready('ios')['wifi-scan'].status, 'unsupported-runtime');
  assert.equal(ready('android')['wifi-scan'].available, true);
});

test('web fallback checks HTTPS, user interaction and background eligibility', () => {
  const config = { platform: 'ios', runtime: 'browser', probes: { acceleration: true, 'ar-pose': true }, permissions: { acceleration: 'granted', 'ar-pose': 'granted' } };
  assert.equal(assessCapabilities({ ...config, secureContext: false }).acceleration.status, 'insecure-context');
  assert.equal(assessCapabilities(config).acceleration.status, 'requires-user-gesture');
  assert.equal(assessCapabilities({ ...config, userGesture: true }).acceleration.available, true);
  assert.equal(assessCapabilities({ ...config, userGesture: true, visible: false }).acceleration.status, 'background-unverified');
  assert.equal(assessCapabilities(config).pressure.status, 'unsupported-runtime');
});

test('g acceleration, radians and microteslas normalize to explicit SI units', () => {
  const source = normalizer();
  const acceleration = source.ingest(input('expo-ios-acceleration')).sample;
  close(acceleration.measurement.z, 3 * G);
  assert.equal(acceleration.gravity, 'included');
  const gyro = source.ingest(input('expo-ios-gyroscope')).sample;
  assert.equal(gyro.measurement.y, 2);
  const magnetic = source.ingest(input('expo-ios-magnetic')).sample;
  close(magnetic.measurement.z, 3e-6);
  assert.equal(magnetic.unit, 'T');
  close(acceleration.time.sessionMs, 100);
  close(acceleration.deliveryDelayMs, 20);
});

test('pressure and altitude preserve the real timestamp and independent units', () => {
  const result = normalizer().ingest(input('expo-ios-pressure', { value: { pressure: 1013.25, relativeAltitude: 2.3 } }));
  assert.equal(result.sample.measurement.pressure, 101325);
  assert.equal(result.sample.measurement.relativeAltitudeM, 2.3);
  assert.equal(result.sample.unit, 'Pa');
  assert.equal(result.sample.verification, 'simulated');
});

test('native Android nanosecond clocks subtract exact integer anchor before conversion', () => {
  const source = normalizer('android', 'ns', '10000000000000001');
  const result = source.ingest(input('android-native-acceleration', { timestamp: '10000000001000001', arrivalSessionMs: 2 }));
  assert.equal(result.accepted, true);
  assert.equal(result.sample.time.sessionMs, 1);
  assert.equal(source.ingest(input('android-native-acceleration', { timestamp: 10000000000000001 })).reason, 'invalid-measurement');
});

test('clock origin and unit mismatches never silently mix native, wall and web times', () => {
  const source = normalizer();
  assert.equal(source.ingest(input('expo-ios-acceleration', { clockId: 'web-performance-origin' })).reason, 'clock-domain-mismatch');
  assert.equal(source.ingest(input('expo-ios-acceleration', { clockId: undefined })).reason, 'clock-domain-mismatch');
  assert.equal(normalizer('windows').ingest(input('windows-acceleration')).reason, 'source-clock-unit-mismatch');
  assert.throws(() => createClock({ clockId: 'wall', unit: 'unix-ms', sourceAnchor: 0, sessionAnchorMs: 0 }), /Wall/);
  const clock = createClock({ clockId: 'boot', unit: 's', sourceAnchor: 10, sessionAnchorMs: 0 });
  assert.throws(() => clock.map(9), /precedes/);
});

test('out-of-order/duplicate samples remain inspectable but cannot enter estimator order', () => {
  const source = normalizer();
  assert.equal(source.ingest(input('expo-ios-gyroscope', { timestamp: 100.2, arrivalSessionMs: 210 })).accepted, true);
  const late = source.ingest(input('expo-ios-gyroscope'));
  assert.equal(late.reason, 'out-of-order');
  assert.equal(late.sample.measurement.x, 1);
  assert.equal(source.ingest(input('expo-ios-gyroscope', { timestamp: 100.2, arrivalSessionMs: 220 })).reason, 'duplicate-timestamp');
  assert.equal(source.ingest(input('expo-ios-gyroscope', { timestamp: 100.3, arrivalSessionMs: 310 })).accepted, true);
});

test('invalid null/NaN vectors, future samples and invalid pressure fail closed', () => {
  const source = normalizer();
  for (const value of [{ x: NaN, y: 0, z: 0 }, { x: null, y: 0, z: 0 }, null]) assert.equal(source.ingest(input('expo-ios-gyroscope', { value })).accepted, false);
  assert.equal(source.ingest(input('expo-ios-gyroscope', { arrivalSessionMs: 50 })).accepted, false);
  assert.equal(source.ingest(input('expo-ios-pressure', { value: { pressure: -1 } })).accepted, false);
});

test('Windows gyroscope degrees convert to radians using an explicit wall-clock anchor', () => {
  const source = normalizer('windows', 'unix-ms', 1700000000000, 'wall');
  const result = source.ingest(input('windows-gyroscope', { timestamp: 1700000000100, value: { AngularVelocityX: 180, AngularVelocityY: 0, AngularVelocityZ: -90 } }));
  assert.equal(result.accepted, true);
  close(result.sample.measurement.x, Math.PI);
  close(result.sample.measurement.z, -Math.PI / 2);
  assert.equal(result.sample.time.basis, 'wall');
});

test('web DeviceMotion axis names and milliseconds have their own profile', () => {
  const capabilities = assessCapabilities({ platform: 'chromeos', runtime: 'browser', probes: { gyroscope: true }, permissions: { gyroscope: 'granted' } });
  const source = createNormalizer({ sessionId: 's', deviceId: 'c', capabilities, clock: createClock({ clockId: 'web', unit: 'ms', sourceAnchor: 2000, sessionAnchorMs: 0 }) });
  const result = source.ingest(input('web-gyroscope', { timestamp: 2100, clockId: 'web', value: { alpha: 30, beta: 10, gamma: 20 } }));
  assert.equal(result.accepted, true);
  close(result.sample.measurement.x, 10 * DEG);
  close(result.sample.measurement.z, 30 * DEG);
  assert.equal(result.sample.frame, 'web-device-motion-device');
});

test('Expo nested motion timestamps and OS-specific axis/interval differences remain explicit', () => {
  const event = { acceleration: { x: 1, y: 2, z: 3, timestamp: 10 }, rotationRate: { alpha: 30, beta: 20, gamma: 10, timestamp: 9.9 }, interval: 0.05, accelerationIncludingGravity: {} };
  const ios = splitExpoMotion('ios', event);
  close(ios.channels[1].value.x, 10 * DEG);
  assert.equal(ios.channels[0].timestamp, 10);
  assert.equal(ios.channels[1].timestamp, 9.9);
  assert.equal(ios.requestedNativeIntervalMs, 50);
  const android = splitExpoMotion('android', { ...event, interval: 50 });
  close(android.channels[1].value.x, 30 * DEG);
  assert.equal(android.requestedNativeIntervalMs, 50);
  assert.equal(android.quarantinedChannels.length, 1);
});

test('calibrated and raw magnetic streams are explicitly correlated, not two independent votes', () => {
  const source = normalizer();
  const calibrated = source.ingest(input('expo-ios-magnetic')).sample;
  const raw = source.ingest(input('expo-ios-magnetic-raw')).sample;
  assert.deepEqual(sharedEvidenceGroups(calibrated, raw), ['device-1:magnetometer']);
});

test('barometer cadence is not configurable and raw magnetic workaround is version-specific', () => {
  assert.equal(intervalArgument({ platform: 'ios', packageVersion: '57.0.3', sensor: 'barometer', desiredMs: 50 }).configurable, false);
  const request = { platform: 'ios', packageVersion: '57.0.3', sensor: 'magnetometerUncalibrated', desiredMs: 50 };
  assert.equal(intervalArgument(request).argument, 50);
  assert.equal(intervalArgument(request).detectedNativeModuleVersion, 'unknown');
  const evidence = { nativeBuildFingerprint: 'expo-go-build-1', requestedIntervalMs: 50, observedIntervalMs: 49996.8 };
  assert.equal(intervalArgument({ ...request, nativeBuildFingerprint: 'expo-go-build-1', cadenceEvidence: evidence }).argument, 0.05);
  assert.equal(intervalArgument({ ...request, nativeBuildFingerprint: 'expo-go-build-2', cadenceEvidence: evidence }).argument, 50);
  for (const [platform, packageVersion] of [['android', '57.0.3'], ['ios', '57.0.4'], ['ios', '58.0.0']]) assert.equal(intervalArgument({ platform, packageVersion, sensor: 'magnetometerUncalibrated', desiredMs: 50 }).argument, 50);
});

test('AR poses retain local reference and tracking state and cannot claim floor-plan coordinates', () => {
  const result = normalizer().ingest(input('arkit-pose', { value: { position: { x: 1, y: 0, z: 2 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, referenceId: 'ar-session-1', trackingState: 'limited' } }));
  assert.equal(result.accepted, true);
  assert.equal(result.sample.measurement.trackingState, 'limited');
  assert.equal(result.sample.measurement.floorPlanRegistration, 'not-provided');
  assert.equal(result.sample.frame, 'arkit-session-local');
  const invalid = normalizer().ingest(input('arkit-pose', { value: { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 3 }, referenceId: 'r', trackingState: 'tracking' } }));
  assert.equal(invalid.accepted, false);
});


test('profile names cannot silently mislabel a physical platform or browser data', () => {
  assert.equal(normalizer('android').ingest(input('expo-ios-acceleration')).reason, 'profile-platform-mismatch');
  assert.equal(normalizer('ios', 'ms', 0).ingest(input('web-acceleration')).reason, 'profile-runtime-mismatch');
});

test('lost AR tracking is retained as diagnostic evidence but excluded from estimator', () => {
  const result = normalizer().ingest(input('arkit-pose', { value: { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, referenceId: 'r', trackingState: 'lost' } }));
  assert.equal(result.accepted, false);
  assert.equal(result.reason, 'tracking-lost');
  assert.equal(result.sample.measurement.referenceId, 'r');
});


test('device variants independently gate AR, depth, RTT, and absent barometers', () => {
  const variants = [
    { family: 'iPhone with ARKit without LiDAR', platform: 'ios', runtime: 'native', probes: { 'ar-pose': true, 'scene-depth': false, pressure: true }, expected: { 'ar-pose': true, 'scene-depth': false, 'wifi-rtt': false } },
    { family: 'iPad with LiDAR', platform: 'ios', runtime: 'native', probes: { 'ar-pose': true, 'scene-depth': true }, expected: { 'ar-pose': true, 'scene-depth': true } },
    { family: 'Android tablet without ARCore', platform: 'android', runtime: 'native', probes: { 'ar-pose': false, 'scene-depth': false, pressure: false, 'wifi-rtt': false }, expected: { 'ar-pose': false, pressure: false, 'wifi-rtt': false } },
    { family: 'ARCore phone without ToF but depth-supported', platform: 'android', runtime: 'native', probes: { 'ar-pose': true, 'scene-depth': true, 'wifi-rtt': true }, expected: { 'ar-pose': true, 'scene-depth': true, 'wifi-rtt': true } },
    { family: 'Surface with absent pressure sensor', platform: 'windows', runtime: 'native', probes: { acceleration: true, pressure: false, 'wifi-rtt': true }, expected: { acceleration: true, pressure: false, 'wifi-rtt': false } },
    { family: 'Laptop or ChromeOS browser', platform: 'chromeos', runtime: 'browser', probes: { acceleration: false, 'wifi-rtt': true, 'ble-advertisements': true }, expected: { acceleration: false, 'wifi-rtt': false, 'ble-advertisements': false } },
  ];
  for (const variant of variants) {
    const result = assessCapabilities({ ...variant, permissions: Object.fromEntries(FEATURES.map(feature => [feature, 'granted'])) });
    for (const [feature, expected] of Object.entries(variant.expected)) assert.equal(result[feature].available, expected, `${variant.family}: ${feature}`);
  }
});


test('Expo Go is not a Windows or ChromeOS native runtime claim', () => {
  for (const platform of ['windows', 'chromeos']) assert.equal(assessCapabilities({ platform, runtime: 'expo-go', probes: { acceleration: true }, permissions: { acceleration: 'granted' } }).acceleration.status, 'unsupported-runtime');
});


test('finite source values that overflow during SI conversion are rejected', () => {
  const source = normalizer();
  const pressure = source.ingest(input('expo-ios-pressure', { value: { pressure: 1e308 } }));
  assert.equal(pressure.accepted, false);
  assert.equal(pressure.reason, 'invalid-measurement');
  assert.match(pressure.detail, /normalized pressure must be finite/);
  const acceleration = source.ingest(input('expo-ios-acceleration', { value: { x: 1e308, y: 0, z: 0 } }));
  assert.equal(acceleration.accepted, false);
  assert.equal(acceleration.reason, 'invalid-measurement');
  assert.match(acceleration.detail, /normalized x must be finite/);
  // A rejected value does not advance stream order or poison later valid data.
  assert.equal(source.ingest(input('expo-ios-pressure', { value: { pressure: 1013 } })).accepted, true);
  assert.equal(source.ingest(input('expo-ios-acceleration')).accepted, true);
});
