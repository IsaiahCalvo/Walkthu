// SPDX-License-Identifier: MIT
import selectedCv from '../../../../../../../../../experiments/visual-features/vendor/jsfeat-selected.cjs';
import { attachOrb } from './vendor-orb/orb-wrapper.mjs';
import { ORB_EXTRACTOR_PROFILE as PROFILE, ORB_EXTRACTOR_PROFILE_SHA256 } from './extractor-profile.mjs';

const typed = Object.getPrototypeOf(Uint8Array.prototype);
const typedLength = Object.getOwnPropertyDescriptor(typed, 'length').get;
const typedBuffer = Object.getOwnPropertyDescriptor(typed, 'buffer').get;
function fields(value, names, array = false) {
  if (!value || typeof value !== 'object') throw Error('record');
  const proto = Object.getPrototypeOf(value);
  if (array ? !Array.isArray(value) || proto !== Array.prototype :
      Array.isArray(value) || proto !== Object.prototype && proto !== null) throw Error('prototype');
  const own = Object.getOwnPropertyDescriptors(value), keys = Reflect.ownKeys(own);
  if (keys.length !== names.length || keys.some(key => typeof key !== 'string' || !names.includes(key)) ||
      names.some(key => !Object.hasOwn(own, key) || !Object.hasOwn(own[key], 'value'))) throw Error('fields');
  return own;
}
function pointSnapshot(value, width, height) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw Error('points');
  const length = Object.getOwnPropertyDescriptor(value, 'length');
  if (!length || !Object.hasOwn(length, 'value') || !Number.isSafeInteger(length.value) ||
      length.value < 0 || length.value > PROFILE.maximumPoints) throw Error('point-count');
  const names = ['length', ...Array.from({ length: length.value }, (_, i) => String(i))];
  const own = fields(value, names, true);
  if (own.length.value !== length.value) throw Error('point-count-changed');
  const ids = new Set();
  return names.slice(1).map(key => {
    const entry = fields(own[key].value, ['id', 'x', 'y']);
    const id = entry.id.value, x = entry.x.value, y = entry.y.value;
    if (!Number.isSafeInteger(id) || id < 0 || ids.has(id) ||
        typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x >= width ||
        typeof y !== 'number' || !Number.isFinite(y) || y < 0 || y >= height) throw Error('point');
    ids.add(id);
    return { id, x, y };
  }).sort((a, b) => a.id - b.id);
}
function imageSnapshot(value) {
  const own = fields(value, ['width', 'height', 'data']);
  const width = own.width.value, height = own.height.value, data = own.data.value;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || width > PROFILE.maximumWidth || height < 1 || height > PROFILE.maximumHeight ||
      !data || Object.getPrototypeOf(data) !== Uint8Array.prototype ||
      typedLength.call(data) !== width * height) throw Error('image');
  const buffer = typedBuffer.call(data);
  if (Object.getPrototypeOf(buffer) !== ArrayBuffer.prototype) throw Error('shared-or-foreign-buffer');
  const keys = Reflect.ownKeys(data);
  if (keys.length !== width * height || keys.some((key, i) => key !== String(i))) throw Error('pixel-fields');
  const pixels = new Uint8Array(width * height);
  Uint8Array.prototype.set.call(pixels, data);
  return { width, height, pixels };
}
function orientation(pixels, width, x, y) {
  const cx = Math.floor(x + .5), cy = Math.floor(y + .5);
  let m10 = 0, m01 = 0;
  // Original integer-disk intensity centroid; zero radians is a valid direction.
  for (let dy = -15; dy <= 15; dy++) {
    const reach = Math.floor(Math.sqrt(225 - dy * dy));
    for (let dx = -reach; dx <= reach; dx++) {
      const intensity = pixels[(cy + dy) * width + cx + dx];
      m10 += dx * intensity; m01 += dy * intensity;
    }
  }
  return m10 === 0 && m01 === 0 ? null : { radians: Math.atan2(m01, m10), centerX: cx, centerY: cy };
}
function output(state, reason, descriptors = [], orientations = [], rejected = []) {
  return Object.freeze({ protocol: PROFILE.protocol, profileSha256: ORB_EXTRACTOR_PROFILE_SHA256,
    state, reason, geometryQualified: false,
    descriptors: Object.freeze(descriptors), orientations: Object.freeze(orientations),
    rejected: Object.freeze(rejected) });
}
/** Volatile image-to-descriptor candidates. No detector, IDs, clocks or geometry are synthesized. */
export function createBinaryDescriptorExtractor() {
  // Upstream assigns orb on this namespace only. Its scratch patch belongs to this instance.
  const cv = { ...selectedCv, imgproc: { ...selectedCv.imgproc } };
  const orb = attachOrb(cv);
  let busy = false, reentered = false;
  return Object.freeze({
    extract(image, providedPoints) {
      if (busy) { reentered = true; return output('invalid-input', 'reentrant-extraction'); }
      busy = true; reentered = false;
      try {
        const { width, height, pixels } = imageSnapshot(image);
        const points = pointSnapshot(providedPoints, width, height);
        if (reentered) return output('invalid-input', 'reentrant-extraction');
        const corners = [], accepted = [], orientations = [], rejected = [];
        for (const point of points) {
          if (point.x < 24 || point.y < 24 || point.x >= width - 24 || point.y >= height - 24) {
            rejected.push(Object.freeze({ id: point.id, reason: 'incomplete-descriptor-support' })); continue;
          }
          const angle = orientation(pixels, width, point.x, point.y);
          if (angle === null) { rejected.push(Object.freeze({ id: point.id, reason: 'zero-orientation-moment' })); continue; }
          corners.push({ x: point.x, y: point.y, angle: angle.radians });
          accepted.push(point);
          orientations.push(Object.freeze({ id: point.id, radians: angle.radians,
            centerX: angle.centerX, centerY: angle.centerY }));
        }
        if (!accepted.length) return output('abstained', 'no-valid-descriptor-patches', [], [], rejected);
        const gray = new cv.matrix_t(width, height, cv.U8_t | cv.C1_t);
        gray.data.set(pixels);
        const bytes = new cv.matrix_t(32, accepted.length, cv.U8_t | cv.C1_t);
        orb.describe(gray, corners, accepted.length, bytes);
        if (reentered) return output('invalid-input', 'reentrant-extraction');
        const descriptors = accepted.map((point, i) => Object.freeze({ id: point.id,
          bytes: Object.freeze(Array.from(bytes.data.subarray(i * 32, i * 32 + 32))) }));
        return output('candidates', 'image-descriptors-only', descriptors, orientations, rejected);
      } catch {
        return output('invalid-input', reentered ? 'reentrant-extraction' : 'invalid-extractor-input');
      } finally { busy = false; reentered = false; }
    },
  });
}
