import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const canvasURL = data(compile(await readFile(new URL("../src/canvas-session.ts", import.meta.url), "utf8")));
const source = compile(await readFile(new URL("../src/callout-geometry.ts", import.meta.url), "utf8")).replace('"./canvas-session"', JSON.stringify(canvasURL));
const { notesCalloutCreation, notesCalloutDrag, notesCalloutEdge, notesCalloutValid, notesCalloutTextGrowth } = await import(data(source));
const original = { box: [200, 100, 120, 32], knee: [140, 116], tip: [100, 116] };

test("tip-first creation preserves fixed tip, 120×32 box, 40-unit knee and sheet bounds in every drag direction", () => {
  for (const origin of [[0, 0], [-800, -400]]) for (const radius of [3, 5.5, 17]) for (const delta of [[140, 60], [0, 0], [-140, 60], [140, -60], [-140, -60]]) {
    const tip = [origin[0] + 300, origin[1] + 200], point = tip.map((value, axis) => value + delta[axis]);
    const result = notesCalloutCreation(tip, point, origin, radius);
    assert.ok(result); assert.deepEqual(result.tip, tip); assert.equal(result.box[2], 120); assert.equal(result.box[3], 32);
    assert.ok(Math.abs(Math.hypot(result.knee[0] - tip[0], result.knee[1] - tip[1]) - 40) < 1e-8); assert.equal(notesCalloutValid(result, origin, radius), true);
  }
  const corner = notesCalloutCreation([0, 0], [0, 0]); assert.ok(corner); assert.ok(corner.box[0] >= 0 && corner.box[1] >= 0); assert.equal(notesCalloutValid(corner), true);
});

test("box movement keeps knee/tip fixed while leader movement translates all geometry", () => {
  const box = notesCalloutDrag(original, "box", 70, 50), whole = notesCalloutDrag(original, "whole", 70, 50);
  assert.deepEqual(box.box, [270, 150, 120, 32]); assert.deepEqual(box.knee, original.knee); assert.deepEqual(box.tip, original.tip);
  assert.deepEqual(whole.box, box.box); assert.deepEqual(whole.knee, [210, 166]); assert.deepEqual(whole.tip, [170, 166]);
  assert.deepEqual(notesCalloutDrag(original, "knee", 0, 30).tip, original.tip); assert.deepEqual(notesCalloutDrag(original, "tip", -30, 0).knee, original.knee);
});

test("eight resize handles anchor opposite edges, permit flips and keep native text geometry positive", () => {
  assert.deepEqual(notesCalloutDrag(original, "top-left", 150, 50).box, [320, 132, 30, 20]);
  assert.deepEqual(notesCalloutDrag(original, "right", -200, 0).box, [120, 100, 80, 32]);
  assert.deepEqual(notesCalloutDrag(original, "bottom", 0, -80).box, [200, 52, 120, 48]);
  const minimum = notesCalloutDrag(original, "right", -119, 0); assert.equal(minimum.box[2], 20); assert.equal(minimum.box[0], original.box[0]);
  for (const handle of ["top-left", "top", "top-right", "right", "bottom-right", "bottom", "bottom-left", "left"]) {
    const resized = notesCalloutDrag(original, handle, 50, 40); assert.ok(resized.box[2] >= 20 && resized.box[3] >= 20); assert.deepEqual(resized.knee, original.knee); assert.deepEqual(resized.tip, original.tip);
  }
});

test("invalid collisions, crossed leader segments and out-of-sheet moves fail before commit", () => {
  assert.equal(notesCalloutValid(original), true);
  assert.equal(notesCalloutValid({ ...original, knee: [240, 110] }), false);
  assert.equal(notesCalloutValid({ ...original, tip: [142, 116] }), false);
  assert.equal(notesCalloutValid({ ...original, knee: [360, 116] }), false);
  assert.equal(notesCalloutValid(notesCalloutDrag(original, "whole", -201, 0)), false);
  assert.equal(notesCalloutValid({ ...original, knee: [NaN, 116] }), false);
});

test("rich text can grow without moving knee/tip; growth below the knee preserves the bottom anchor", () => {
  const above = { box: [200, 100, 120, 32], knee: [260, 190], tip: [260, 230] };
  const grown = notesCalloutTextGrowth(above, 80); assert.deepEqual(grown.box, [200, 52, 120, 80]); assert.deepEqual(grown.knee, above.knee); assert.deepEqual(grown.tip, above.tip);
  const below = { box: [200, 200, 120, 32], knee: [260, 140], tip: [260, 100] };
  assert.deepEqual(notesCalloutTextGrowth(below, 80).box, [200, 200, 120, 80]);
  assert.deepEqual(notesCalloutEdge(original.box, original.knee), [200, 116]);
});
