// SPDX-License-Identifier: MIT
// Authored controls only; deliberately unexecuted during root's V4 CPU lease.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeStillPhotoPriors } = require('./priors.cjs');
const photo = (exif = {}) => ({ width: 4032, height: 3024, exif });
function unknownVideo(out) {
  for (const name of ['videoIntrinsics', 'cameraModel', 'distortion', 'cameraToImuExtrinsics', 'sourceCaptureTimestamp', 'nativeCaptureFrameId', 'cameraImuClockMapping', 'videoFrameExposureDurationSeconds', 'stillToVideoPixelTransform']) assert.equal(out[name], null);
  assert.equal(out.backendCalibrationEligible, false); assert.equal(out.stillToVideoSameLens, 'unknown');
}
test('native Android scalar aliases have explicit still-only units and never create video calibration', () => {
  const out = decodeStillPhotoPriors(photo({ FocalLength: 4.2, FocalLengthIn35mmFilm: 26, ExposureTime: 1 / 120, Orientation: 6, PixelXDimension: 4032, PixelYDimension: 3024 }), { platform: 'android', additionalExifUsed: false });
  assert.equal(out.state, 'prior-observed'); assert.equal(out.priorFields.focalLengthMm.value, 4.2);
  assert.equal(out.priorFields.equivalent35mmFocalLengthMm.value, 26); assert.equal(out.priorFields.exposureDurationSeconds.unit, 's');
  assert.equal(out.stillExifOrientation.value, 6); unknownVideo(out);
});
test('iOS ImageIO alias remains distinct from Android alias, no silent alias guessing', () => {
  const p = photo({ FocalLenIn35mmFilm: 24, FocalLengthIn35mmFilm: 999 });
  assert.equal(decodeStillPhotoPriors(p, { platform: 'ios' }).priorFields.equivalent35mmFocalLengthMm.value, 24);
  assert.equal(decodeStillPhotoPriors(p, { platform: 'android' }).priorFields.equivalent35mmFocalLengthMm.value, 999);
});
test('unknown-zero35mm sentinel is unknown, not a usable zero focal length', () => {
  const out = decodeStillPhotoPriors(photo({ FocalLengthIn35mmFilm: 0 }), { platform: 'android' });
  assert.equal(out.priorFields.equivalent35mmFocalLengthMm.state, 'unknown-zero-sentinel');
  assert.equal(out.priorFields.equivalent35mmFocalLengthMm.value, null); unknownVideo(out);
});
test('web exif is not interpreted as native camera metadata', () => {
  const out = decodeStillPhotoPriors(photo({ FocalLength: 4.2, deviceId: 'authored-secret' }), { platform: 'web' });
  assert.equal(out.state, 'unknown'); assert.equal(out.reason, 'web-exif-is-track-settings-not-native-exif');
  assert.deepEqual(out.priorFields, {}); unknownVideo(out);
});
test('missing and malformed EXIF are explicit without guessing', () => {
  assert.equal(decodeStillPhotoPriors({}, { platform: 'ios' }).reason, 'exif-not-supplied');
  for (const input of [null, [], true, new Date(0)]) assert.equal(decodeStillPhotoPriors(input, { platform: 'ios' }).state, 'invalid-input');
  for (const exif of [[], 'authored', 5]) assert.equal(decodeStillPhotoPriors(photo(exif), { platform: 'ios' }).state, 'invalid-input');
});
test('strict numerical values reject strings, rationals, objects and nonfinite values', () => {
  for (const value of ['4.2', '42/10', new Number(4.2), NaN, Infinity, -1, 0]) {
    const out = decodeStillPhotoPriors(photo({ FocalLength: value }), { platform: 'ios' });
    assert.equal(out.priorFields.focalLengthMm.state, 'invalid'); assert.equal(out.priorFields.focalLengthMm.value, null); unknownVideo(out);
  }
});
test('dimension/orientation bounds and safe integers remain separate from optical values', () => {
  const out = decodeStillPhotoPriors({ width: Number.MAX_SAFE_INTEGER, height: '3024', exif: { FocalLength: 4.2, Orientation: 9, PixelXDimension: 1.5 } }, { platform: 'ios' });
  assert.equal(out.processedPhotoDimensions.widthState, 'invalid'); assert.equal(out.processedPhotoDimensions.heightState, 'invalid');
  assert.equal(out.stillExifOrientation.state, 'invalid'); assert.equal(out.priorFields.exifPixelWidth.state, 'invalid');
  assert.equal(out.priorFields.focalLengthMm.value, 4.2); unknownVideo(out);
});
test('sensitive fields, images and wall-clock strings are never accessed or copied', () => {
  const exif = { FocalLength: 4.2 };
  for (const key of ['GPSLatitude', 'GPSLongitude', 'MakerNote', 'LensSerialNumber', 'BodySerialNumber', 'Make', 'Model', 'DateTimeOriginal', 'ImageUniqueID']) Object.defineProperty(exif, key, { get() { throw Error('must not inspect sensitive fields'); } });
  const input = photo(exif);
  for (const key of ['uri', 'base64', 'deviceId', 'groupId']) Object.defineProperty(input, key, { get() { throw Error('must not inspect image/identifier'); } });
  const out = decodeStillPhotoPriors(input, { platform: 'ios' });
  const serialized = JSON.stringify(out); assert(!/GPS|Serial|MakerNote|DateTime|ImageUniqueID|base64|deviceId|groupId|uri/.test(serialized)); unknownVideo(out);
});
test('known-key getters never execute; inherited metadata is rejected', () => {
  const exif = {}; Object.defineProperty(exif, 'FocalLength', { get() { throw Error('getter must not execute'); } });
  assert.equal(decodeStillPhotoPriors(photo(exif), { platform: 'ios' }).priorFields.focalLengthMm.state, 'invalid');
  assert.equal(decodeStillPhotoPriors(photo(Object.create({ FocalLength: 4.2 })), { platform: 'ios' }).state, 'invalid-input');
});
test('caller inputs are never frozen or mutated; outputs own their scalar copies', () => {
  const input = photo({ FocalLength: 4.2 }); const out = decodeStillPhotoPriors(input, { platform: 'ios' });
  assert(!Object.isFrozen(input)); assert(!Object.isFrozen(input.exif)); input.exif.FocalLength = 7;
  assert.equal(out.priorFields.focalLengthMm.value, 4.2); assert(Object.isFrozen(out)); assert(Object.isFrozen(out.priorFields));
});
test('caller overrides never authenticate metadata or enable calibration', () => {
  const out = decodeStillPhotoPriors(photo({ FocalLength: 50 }), { platform: 'android', additionalExifUsed: true });
  assert.equal(out.source.metadataAuthenticity, 'unattested'); assert.match(out.reason, /caller-overrides/); unknownVideo(out);
});
test('null/options accessors/revoked proxy inputs fail explicitly without uncaught errors', () => {
  assert.equal(decodeStillPhotoPriors(photo(), null).source.platform, 'unknown');
  const options = {}; Object.defineProperty(options, 'platform', { get() { throw Error('must not execute'); } });
  assert.equal(decodeStillPhotoPriors(photo(), options).source.platform, 'unknown');
  const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
  assert.equal(decodeStillPhotoPriors(proxy, { platform: 'ios' }).state, 'invalid-input');
});
