import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";

const require = createRequire(import.meta.url);
const nativeURL = pathToFileURL(require.resolve("@blocksuite/global/gfx").replace("/src/", "/dist/").replace(/\.ts$/, ".js"));
const { getSolidStrokePoints, getSvgPathFromStroke } = await import(nativeURL.href);
const code = buildSync({
  entryPoints: [fileURLToPath(new URL("../src/ink-geometry.ts", import.meta.url))],
  bundle: true, write: false, platform: "node", format: "cjs", target: "node22", logLevel: "silent",
}).outputFiles[0].text;
const compiled = { exports: {} };
new Function("module", "exports", "require", code)(compiled, compiled.exports, require);
const { flattenNativeInk, subtractInk, isValidInkPolygons, INK_FLATTEN_TOLERANCE, MAX_INK_VERTICES } = compiled.exports;

const rectangle = (left = 0, top = 0, right = 100, bottom = 20) => [[[[left, top], [right, top], [right, bottom], [left, bottom], [left, top]]]];
const ringArea = ring => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + (ring[i][0] - ring[0][0]) * (p[1] - ring[0][1]) - (p[0] - ring[0][0]) * (ring[i][1] - ring[0][1]), 0)) / 2;
const area = polygons => polygons.reduce((total, polygon) => total + ringArea(polygon[0]) - polygon.slice(1).reduce((sum, ring) => sum + ringArea(ring), 0), 0);
const distance = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const outlineDistance = (p, ring) => {
  let nearest = Infinity;
  for (let i = 1; i < ring.length; i++) nearest = Math.min(nearest, distance(p, ring[i - 1], ring[i]));
  return nearest;
};
function winding(p, ring) {
  let value = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i], side = (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
    if (a[1] <= p[1] && b[1] > p[1] && side > 0) value++;
    else if (a[1] > p[1] && b[1] <= p[1] && side < 0) value--;
  }
  return value;
}
const contains = (p, polygons) => polygons.some(polygon => winding(p, polygon[0]) !== 0 && polygon.slice(1).every(ring => winding(p, ring) === 0));

// Sample the actual installed renderer's SVG, rather than an independently
// generated brush. SVG T reflects the preceding control, including rounding.
function nativeSamples(points, width) {
  const svg = getSvgPathFromStroke(getSolidStrokePoints(points, width));
  const [head, tail] = svg.split("T");
  const first = head.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const endpoints = tail.replace("Z", "").match(/-?\d+(?:\.\d+)?/g).map(Number);
  let start = first.slice(0, 2), control = first.slice(2, 4);
  const curves = [[start, control, first.slice(4, 6)]];
  for (let i = 0; i < endpoints.length; i += 2) {
    start = curves.at(-1)[2];
    control = [2 * start[0] - control[0], 2 * start[1] - control[1]];
    curves.push([start, control, endpoints.slice(i, i + 2)]);
  }
  return curves.flatMap(([a, b, c]) => Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    return [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * b[0] + t ** 2 * c[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * b[1] + t ** 2 * c[1]];
  }));
}

test("native dots, sparse lines, curves and pressure outlines stay within .05 of the installed Q/T renderer", () => {
  for (const [points, width] of [
    [[[10, 10]], 2],
    [[[100, 100], [20100, 100]], 2],
    [[[10, 10], [30, 50], [70, 20], [100, 60], [150, 10]], 16],
    [[[10, 10, .1], [30, 50, .2], [70, 20, 1], [100, 60, .7], [150, 10, .3]], 64],
  ]) {
    const polygons = flattenNativeInk(points, width);
    assert.ok(isValidInkPolygons(polygons));
    for (const sample of nativeSamples(points, width)) assert.ok(contains(sample, polygons) || polygons.flat().some(ring => outlineDistance(sample, ring) <= INK_FLATTEN_TOLERANCE + 1e-7));
  }
});

test("crossed and retraced native brush paths retain nonzero fill before and after erasing", () => {
  for (const points of [
    [[10, 10], [110, 110], [10, 110], [110, 10], [10, 10]],
    [[10, 50], [100, 50], [10, 50], [100, 50]],
    [[10, 10], [100, 100], [10, 100], [100, 10], [10, 10], [100, 100]],
  ]) {
    const native = nativeSamples(points, 20); native.push([...native[0]]);
    const source = flattenNativeInk(points, 20);
    assert.ok(isValidInkPolygons(source));
    const result = subtractInk(source, [60, 60], [60, 60], 8);
    assert.ok(result && isValidInkPolygons(result));
    for (let x = .43; x < 125; x += 3) for (let y = .72; y < 125; y += 3) {
      const p = [x, y], painted = winding(p, native) !== 0;
      const farFromBoundary = outlineDistance(p, native) > .1;
      if (farFromBoundary) assert.equal(contains(p, source), painted, `native fill changed at ${p}`);
      if (farFromBoundary && Math.abs(Math.hypot(x - 60, y - 60) - 8) > .1) assert.equal(contains(p, result), painted && Math.hypot(x - 60, y - 60) > 8, `untouched fill changed at ${p}`);
    }
  }
});

test("partial erasing nibbles the edge without deleting the untouched stroke thickness", () => {
  const source = rectangle(), copy = structuredClone(source);
  const result = subtractInk(source, [50, 1], [50, 1], 2);
  assert.ok(isValidInkPolygons(result));
  assert.equal(result.length, 1);
  assert.ok(area(source) - area(result) > 8 && area(source) - area(result) < 12);
  assert.ok(result[0][0].some(([x, y]) => x === 0 && y === 20));
  assert.ok(result[0][0].some(([x, y]) => x === 100 && y === 20));
  assert.deepEqual(source, copy);
});

test("an interior eraser creates a hole and repeated erasing inside that hole is unchanged", () => {
  const result = subtractInk(rectangle(), [50, 10], [50, 10], 2);
  assert.equal(result.length, 1);
  assert.equal(result[0].length, 2);
  assert.ok(Math.abs(2000 - area(result) - Math.PI * 4) < .5);
  assert.equal(subtractInk(result, [50, 10], [50, 10], 1), null);
});

test("a swept capsule creates islands, preserves existing holes and removes fully covered ink", () => {
  const holed = subtractInk(rectangle(), [10, 10], [10, 10], 2);
  const result = subtractInk(holed, [50, -100], [50, 100], 2);
  assert.equal(result.length, 2);
  assert.equal(result.reduce((sum, polygon) => sum + polygon.length, 0), 3);
  assert.ok(Math.abs(area(holed) - area(result) - 80) < 1e-7);
  assert.deepEqual(subtractInk(rectangle(), [50, 10], [50, 10], 64), []);
});

test("long sparse native strokes are hit between their endpoints", () => {
  const source = flattenNativeInk([[100, 100], [20100, 100]], 2);
  const result = subtractInk(source, [10101.5, 100], [10101.5, 100], 1);
  assert.ok(result && result.length >= 2);
  assert.ok(area(source) > area(result));
});

test("million-unit sweeps use bounded capsule geometry and match short sweeps over the same ink", () => {
  const source = rectangle();
  const short = subtractInk(source, [-10, 10], [110, 10], 1);
  const long = subtractInk(source, [-1_000_000, 10], [1_000_000, 10], 1);
  assert.equal(long.length, 2);
  assert.ok(long.flat(2).length < 32);
  assert.ok(Math.abs(area(short) - area(long)) < 1e-7);
  const dot = flattenNativeInk([[10, 10, .5]], 4);
  assert.ok(area(dot) > 0);
  assert.deepEqual(subtractInk(dot, [10, 10], [10, 10], 12), []);
});

test("explicit native pressure changes the painted outline instead of using a constant line width", () => {
  const points = [[10, 10], [50, 10], [100, 10], [150, 10], [200, 10]];
  const low = flattenNativeInk(points.map(p => [...p, .1]), 16);
  const high = flattenNativeInk(points.map(p => [...p, .9]), 16);
  assert.ok(area(high) > area(low) * 1.5);
});

test("far-origin small cuts remain stable and unrelated erasing returns unchanged", () => {
  const source = rectangle(1_000_000, 1_000_000, 1_000_100, 1_000_020);
  const local = subtractInk(rectangle(), [50, 10], [50, 10], 2);
  const shifted = subtractInk(source, [1_000_050, 1_000_010], [1_000_050, 1_000_010], 2);
  assert.ok(Math.abs(area(local) - area(shifted)) < 1e-6);
  assert.equal(subtractInk(source, [0, 0], [1, 1], 2), null);
});

test("malformed or oversized geometry leaves ink untouched", () => {
  for (const value of [null, {}, [[[]]], [[[[0, 0], [10, 0], [0, 0]]]], [[[[0, 0], [10, 0], [10, NaN], [0, 0]]]], [[[[0, 0], [10, 0], [10, 10], [0, 10]]]]]) assert.equal(isValidInkPolygons(value), false);
  const tooMany = [[Array.from({ length: MAX_INK_VERTICES + 1 }, (_, i) => [i, i % 2])]];
  assert.equal(subtractInk(tooMany, [0, 0], [10, 10], 2), null);
  for (const invalid of [NaN, Infinity, -1, 0, 129]) assert.equal(subtractInk(rectangle(), [0, 0], [10, 10], invalid), null);
  assert.equal(flattenNativeInk([[NaN, 0]], 4), null);
  assert.equal(flattenNativeInk([[0, 0, 2]], 4), null);
  assert.equal(flattenNativeInk([[0, 0]], Infinity), null);
  assert.equal(flattenNativeInk(Array.from({ length: 100_001 }, () => [0, 0]), 4), null);
  const crossed = [[[[0, 0], [100, 100], [0, 100], [100, 0], [10, 0], [0, 0]]]];
  assert.equal(subtractInk(crossed, [50, 50], [50, 50], 2), null);
});
