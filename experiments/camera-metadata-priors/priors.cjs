// SPDX-License-Identifier: MIT
// Original Walkthu metadata boundary only; source/API references retain their own licenses.
'use strict';
const EXPO_SOURCE = 'ad1efa3fa5802156660198ba5d787f91014d8df3';
function record(value) {
  try { const prototype = value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.getPrototypeOf(value) : undefined;
    return prototype === Object.prototype || prototype === null; } catch { return false; }
}
function own(value, key) {
  try { const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return !descriptor ? { state: 'missing' } : Object.hasOwn(descriptor, 'value') ? { state: 'present', value: descriptor.value } : { state: 'invalid' };
  } catch { return { state: 'invalid' }; }
}
function scalar(value, key, min, max, { integer = false, zeroUnknown = false } = {}) {
  const field = own(value, key);
  if (field.state !== 'present') return { state: field.state, value: null, sourceKey: key };
  if (zeroUnknown && field.value === 0) return { state: 'unknown-zero-sentinel', value: null, sourceKey: key };
  return typeof field.value === 'number' && Number.isFinite(field.value) && field.value >= min && field.value <= max && (!integer || Number.isSafeInteger(field.value)) ?
    { state: 'observed', value: field.value, sourceKey: key } : { state: 'invalid', value: null, sourceKey: key };
}
function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
/**
 * Source-backed native still metadata, never streaming-camera calibration.
 * Fixed property reads only: do not enumerate/copy/serialize the supplied photo or EXIF.
 * The caller must not pass additionalExif or metadata it has modified as camera evidence.
 */
function decodeStillPhotoPriors(picture, options = {}) {
  const platform = record(options) ? own(options, 'platform').value : undefined;
  const override = record(options) ? own(options, 'additionalExifUsed').value : undefined;
  const additionalExifUsed = override === true || override === false ? override : 'unknown';
  const out = { protocol: 'walkthu-still-camera-priors-v1', state: 'unknown', reason: null,
    source: { api: 'expo-camera.CameraView.takePictureAsync({exif:true})', platform: ['ios', 'android', 'web'].includes(platform) ? platform : 'unknown',
      publishedPackageVersion: '57.0.6', sourcePin: EXPO_SOURCE, installedGoBuild: null,
      metadataAuthenticity: 'unattested', additionalExifUsed: ['unknown', true, false].includes(additionalExifUsed) ? additionalExifUsed : 'unknown' },
    processedPhotoDimensions: null, priorFields: {}, stillExifOrientation: null,
    videoIntrinsics: null, cameraModel: null, distortion: null, cameraToImuExtrinsics: null,
    sourceCaptureTimestamp: null, nativeCaptureFrameId: null, cameraImuClockMapping: null,
    videoFrameExposureDurationSeconds: null, stillToVideoPixelTransform: null,
    stillToVideoSameLens: 'unknown', stabilizationCrop: 'unknown', qualification: 'prior-only',
    backendCalibrationEligible: false };
  if (!['ios', 'android'].includes(platform)) { out.reason = platform === 'web' ? 'web-exif-is-track-settings-not-native-exif' : 'unsupported-or-unknown-platform'; return freeze(out); }
  if (!record(picture)) { out.state = 'invalid-input'; out.reason = 'invalid-photo-record'; return freeze(out); }
  const width = scalar(picture, 'width', 1, 65535, { integer: true });
  const height = scalar(picture, 'height', 1, 65535, { integer: true });
  out.processedPhotoDimensions = { width: width.value, height: height.value, widthState: width.state, heightState: height.state,
    semantics: 'reported-processed-still-photo-size-not-stream-frame-size' };
  const metadata = own(picture, 'exif');
  if (metadata.state !== 'present' || metadata.value === null || metadata.value === undefined) { if (metadata.state === 'invalid') out.state = 'invalid-input'; out.reason = metadata.state === 'invalid' ? 'invalid-exif-property' : 'exif-not-supplied'; return freeze(out); }
  if (!record(metadata.value)) { out.state = 'invalid-input'; out.reason = 'invalid-exif-record'; return freeze(out); }
  const value = metadata.value;
  const equivalentKey = platform === 'ios' ? 'FocalLenIn35mmFilm' : 'FocalLengthIn35mmFilm';
  out.priorFields = {
    focalLengthMm: { ...scalar(value, 'FocalLength', Number.MIN_VALUE, 100000), unit: 'mm', semantics: 'unattested-still-lens-focal-length' },
    equivalent35mmFocalLengthMm: { ...scalar(value, equivalentKey, 1, 65535, { integer: true, zeroUnknown: true }), unit: 'mm-equivalent-35mm-film', semantics: 'still-equivalence-prior-not-pixel-focal-length' },
    exposureDurationSeconds: { ...scalar(value, 'ExposureTime', Number.MIN_VALUE, 86400), unit: 's', semantics: 'still-duration-not-capture-time-or-stream-exposure' },
    exifPixelWidth: { ...scalar(value, 'PixelXDimension', 1, 65535, { integer: true }), unit: 'pixels', semantics: 'reported-still-exif-dimension' },
    exifPixelHeight: { ...scalar(value, 'PixelYDimension', 1, 65535, { integer: true }), unit: 'pixels', semantics: 'reported-still-exif-dimension' },
  };
  out.stillExifOrientation = { ...scalar(value, 'Orientation', 1, 8, { integer: true }), semantics: 'stored-still-exif-orientation-not-device-or-stream-rotation' };
  const observed = Object.values(out.priorFields).some(field => field.state === 'observed');
  out.state = observed ? 'prior-observed' : 'unknown';
  out.reason = !observed ? 'no-allowlisted-still-priors-observed' : out.source.additionalExifUsed === false ? 'allowlisted-still-priors-video-calibration-unknown' : 'still-priors-may-include-caller-overrides';
  return freeze(out);
}
module.exports = { decodeStillPhotoPriors };
