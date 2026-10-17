// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import selectedCv from '../visual-features/vendor/jsfeat-selected.cjs';
import { createBinaryDescriptorExtractor } from './extractor.mjs';
import { ORB_EXTRACTOR_PROFILE, ORB_EXTRACTOR_PROFILE_SHA256 } from './extractor-profile.mjs';
import { matchBinaryDescriptors } from './matcher.mjs';
import { verifyOrbSources } from './extractor-verify-sources.mjs';

const point = (id = 1, x = 48, y = 48) => ({ id, x, y });
function texture(width = 97, height = 97) {
  let state = 123456789;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; data[i] = state >>> 24; }
  return { width, height, data };
}
function gradient(width = 97, height = 97) {
  return { width, height, data: Uint8Array.from({ length: width * height }, (_, i) => i % width % 256) };
}
function clockwise(image) {
  const n = image.width; assert.equal(image.height, n);
  const data = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[x * n + n - 1 - y] = image.data[y * n + x];
  return { width: n, height: n, data };
}
function translated(image, dx, dy) {
  const width = image.width + dx + 9, height = image.height + dy + 11, data = new Uint8Array(width * height);
  for (let y = 0; y < image.height; y++) data.set(image.data.subarray(y * image.width, (y + 1) * image.width), (y + dy) * width + dx);
  return { width, height, data };
}
function hamming(a, b) {
  let count = 0;
  for (let i = 0; i < a.length; i++) for (let bit = 0; bit < 8; bit++) count += ((a[i] ^ b[i]) >>> bit) & 1;
  return count;
}
const angleDistance = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const invalid = (image, points = [point()]) => {
  const result = createBinaryDescriptorExtractor().extract(image, points);
  assert.equal(result.state, 'invalid-input');
  assert.deepEqual(result.descriptors, []);
  assert.deepEqual(result.orientations, []);
};

test('exact upstream source, inverse wrapper, notices and declared profile verify', () => {
  assert.equal(verifyOrbSources().status, 'pass');
  assert.equal(ORB_EXTRACTOR_PROFILE_SHA256, '1fc38e2c6ea20205f9e6e3f42bec0fb06db2a00ac75fbea542777812acb67713');
  assert.equal(ORB_EXTRACTOR_PROFILE.blur, 'none');
  assert.equal(ORB_EXTRACTOR_PROFILE.scale, 'single-scale-1-no-invariance-claim');
});
test('actual upstream ORB extracts 32 ordinary integer bytes for a provided ID', () => {
  const result = createBinaryDescriptorExtractor().extract(texture(), [point(17)]);
  assert.equal(result.state, 'candidates');
  assert.equal(result.geometryQualified, false);
  assert.equal(result.descriptors[0].id, 17);
  assert.equal(result.descriptors[0].bytes.length, 32);
  assert.equal(result.descriptors[0].bytes.every(x => Number.isInteger(x) && x >= 0 && x <= 255), true);
  assert.equal(Object.isFrozen(result.descriptors[0].bytes), true);
});
test('integer translation preserves actual descriptor bytes at fractional point centres', () => {
  const image = texture(), moved = translated(image, 17, 9), extractor = createBinaryDescriptorExtractor();
  const a = extractor.extract(image, [point(1, 48.25, 48.25)]);
  const b = extractor.extract(moved, [point(2, 65.25, 57.25)]);
  assert.equal(a.state, 'candidates'); assert.equal(b.state, 'candidates');
  assert.deepEqual(a.descriptors[0].bytes, b.descriptors[0].bytes);
  assert.equal(a.orientations[0].radians, b.orientations[0].radians);
});
test('quarter-turn image rotations rotate centroid radians and preserve synthetic descriptors', () => {
  const extractor = createBinaryDescriptorExtractor();
  let image = texture();
  const original = extractor.extract(image, [point()]);
  for (let turn = 1; turn <= 4; turn++) {
    image = clockwise(image);
    const result = extractor.extract(image, [point()]);
    assert.equal(result.state, 'candidates');
    assert.ok(angleDistance(result.orientations[0].radians, original.orientations[0].radians + turn * Math.PI / 2) < 1e-12);
    // Declared synthetic tolerance for upstream bilinear rounding, not field accuracy.
    assert.ok(hamming(result.descriptors[0].bytes, original.descriptors[0].bytes) <= 8);
  }
});
test('zero radians is accepted when the orientation moment vector is nonzero', () => {
  const result = createBinaryDescriptorExtractor().extract(gradient(), [point()]);
  assert.equal(result.state, 'candidates');
  assert.equal(result.orientations[0].radians, 0);
});
test('constant and radially symmetric patches abstain without fabricating orientation', () => {
  const image = texture(); image.data.fill(128);
  const symmetric = { width: 97, height: 97,
    data: Uint8Array.from({ length: 97 * 97 }, (_, i) => (((i % 97 - 48) ** 2 + (Math.floor(i / 97) - 48) ** 2) % 256)) };
  for (const input of [image, symmetric]) {
    const result = createBinaryDescriptorExtractor().extract(input, [point()]);
    assert.equal(result.state, 'abstained');
    assert.deepEqual(result.descriptors, []);
    assert.deepEqual(result.rejected, [{ id: 1, reason: 'zero-orientation-moment' }]);
  }
});
test('conservative raw-float border protects complete rotated and orientation support', () => {
  const result = createBinaryDescriptorExtractor().extract(gradient(), [
    point(1, 24, 48), point(2, 23.999, 48), point(3, 72.999, 48), point(4, 73, 48),
    point(5, 48, 23.999), point(6, 48, 73),
  ]);
  assert.deepEqual(result.descriptors.map(x => x.id), [1, 3]);
  assert.deepEqual(result.rejected.map(x => x.id), [2, 4, 5, 6]);
});
test('nearest-pixel-centre orientation is declared separately from floating sampling centres', () => {
  const result = createBinaryDescriptorExtractor().extract(texture(), [point(1, 48.49, 48.5)]);
  assert.equal(result.state, 'candidates');
  assert.equal(result.orientations[0].centerX, 48);
  assert.equal(result.orientations[0].centerY, 49);
});
test('no implicit detector or IDs: empty requested points abstain', () => {
  const result = createBinaryDescriptorExtractor().extract(texture(), []);
  assert.equal(result.state, 'abstained'); assert.deepEqual(result.descriptors, []);
});
test('provided IDs preserve deterministic ordering and exact descriptor matching compatibility', () => {
  const image = texture(129, 129), extractor = createBinaryDescriptorExtractor();
  const points = [point(20, 80, 80), point(10, 48, 48)];
  const a = extractor.extract(image, points), b = extractor.extract(image, [...points].reverse());
  assert.deepEqual(a, b);
  assert.deepEqual(a.descriptors.map(x => x.id), [10, 20]);
  const other = b.descriptors.map(x => ({ id: x.id + 100, bytes: [...x.bytes] })).reverse();
  assert.deepEqual(matchBinaryDescriptors(a.descriptors, other).candidates.map(x => [x.leftId, x.rightId]), [[10, 110], [20, 120]]);
});
test('prior calls and separate instances do not influence later descriptor bytes', () => {
  const extractor = createBinaryDescriptorExtractor(), image = texture(), a = extractor.extract(image, [point()]);
  extractor.extract(gradient(), [point()]);
  assert.deepEqual(extractor.extract(image, [point()]), a);
  assert.deepEqual(createBinaryDescriptorExtractor().extract(image, [point()]), a);
});
test('attaching ORB leaves the sealed selected cv namespace and methods unchanged', () => {
  const keys = Reflect.ownKeys(selectedCv), imgprocKeys = Reflect.ownKeys(selectedCv.imgproc);
  const warp = selectedCv.imgproc.warp_affine, previousOrb = selectedCv.orb;
  createBinaryDescriptorExtractor().extract(texture(), [point()]);
  assert.deepEqual(Reflect.ownKeys(selectedCv), keys);
  assert.deepEqual(Reflect.ownKeys(selectedCv.imgproc), imgprocKeys);
  assert.equal(selectedCv.imgproc.warp_affine, warp);
  assert.equal(selectedCv.orb, previousOrb);
});
test('input mutation after extraction cannot change owned descriptor bytes', () => {
  const image = texture(), points = [point()], result = createBinaryDescriptorExtractor().extract(image, points);
  const before = JSON.stringify(result);
  image.data.fill(0); points[0].id = 9; points[0].x = 0;
  assert.equal(JSON.stringify(result), before);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.orientations[0]), true);
});
test('maximum image and80 provided points remain bounded;81 refuses', () => {
  const image = gradient(640, 480), points = Array.from({ length: 80 }, (_, id) => point(id, 320, 240));
  const result = createBinaryDescriptorExtractor().extract(image, points);
  assert.equal(result.descriptors.length, 80);
  invalid(image, [...points, point(80, 320, 240)]);
});
test('malformed image dimensions, buffers and extra fields are rejected', () => {
  const image = texture();
  for (const value of [
    { ...image, width: 0 }, { ...image, width: 641 }, { ...image, height: 481 },
    { ...image, height: .5 }, { ...image, data: Array.from(image.data) },
    { ...image, data: new Uint8ClampedArray(image.data) }, { ...image, data: new Uint8Array(3) },
    { ...image, extra: 1 }, null, [],
  ]) invalid(value);
  if (typeof SharedArrayBuffer === 'function') invalid({ ...image, data: new Uint8Array(new SharedArrayBuffer(97 * 97)) });
  const extraPixels = texture(); extraPixels.data.extra = true; invalid(extraPixels);
});
test('invalid IDs, points, getters, sparse arrays and record symbols cannot reach ORB', () => {
  const image = texture();
  for (const points of [
    [point(1), point(1)], [point(-1)], [point(Number.MAX_SAFE_INTEGER + 1)],
    [point('1')], [point(1, NaN)], [point(1, -1)], [point(1, 97)],
    [{ ...point(), extra: true }], Array(1), new Uint8Array(1),
  ]) invalid(image, points);
  const symbolic = point(); symbolic[Symbol('extra')] = true; invalid(image, [symbolic]);
  let called = 0;
  const accessor = point(); Object.defineProperty(accessor, 'x', { get() { called++; throw Error('must-not-run'); } });
  invalid(image, [accessor]);
  const imageAccessor = texture(); Object.defineProperty(imageAccessor, 'data', { get() { called++; throw Error('must-not-run'); } });
  invalid(imageAccessor); assert.equal(called, 0);
});
test('reentrant validation refuses both nested and outer extraction; next independent call works', () => {
  const image = texture(), extractor = createBinaryDescriptorExtractor(); let nested;
  const hostile = new Proxy(point(), { ownKeys(target) {
    nested = extractor.extract(image, [point()]);
    return Reflect.ownKeys(target);
  } });
  const outer = extractor.extract(image, [hostile]);
  for (const result of [nested, outer]) {
    assert.equal(result.state, 'invalid-input');
    assert.equal(result.reason, 'reentrant-extraction');
    assert.deepEqual(result.descriptors, []);
  }
  assert.equal(extractor.extract(image, [point()]).state, 'candidates');
});
test('throwing reflection is invalid input; ordinary frozen records stay accepted', () => {
  invalid(new Proxy(texture(), { ownKeys() { throw Error('trap'); } }));
  const image = texture(), points = [Object.freeze(point())];
  Object.freeze(image); Object.freeze(points);
  assert.equal(createBinaryDescriptorExtractor().extract(image, points).state, 'candidates');
});
