import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const installed = entry => pathToFileURL(require.resolve(entry).replace("/src/", "/dist/").replace(/\.ts$/, ".js"));
const mathURL = installed("@blocksuite/global/gfx");
const { getBezierPoint, getBezierParameters, getBezierNearestPoint, getBezierCurveBoundingBox } = await import(mathURL.href);
const source = await readFile(new URL("../src/connector-curve.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("connector-curve.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const names = ["notesConnectorCurvePath", "notesConnectorBend", "notesConnectorStraightBend", "clampNotesConnectorCurve"];
const methods = ast.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text)).map(node => node.getText(ast)).join("\n");
assert.equal(ast.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text)).length, names.length);
const compiled = ts.transpileModule(`import {PointLocation,getBezierCurveBoundingBox,getBezierParameters} from ${JSON.stringify(mathURL.href)};const NOTES_COORDINATE_LIMIT=10_000_000;${methods}`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { notesConnectorCurvePath, notesConnectorBend, notesConnectorStraightBend, clampNotesConnectorCurve } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const near = (actual, expected) => { assert.equal(actual.length, expected.length); actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-6, `${value} differs from ${expected[index]}`)); };

test("both headless lines and arrows pass through the draggable midpoint in the pinned native Bézier math", () => {
  for (const [source, target, bend] of [
    [[100, 100], [300, 100], [0, 80]],
    [[100, 100], [100, 300], [70, 0]],
    [[320, 290], [100, 120], [-35, 60]],
    [[100, 100], [200, 200], [30, -20]],
  ]) {
    const path = notesConnectorCurvePath(source, target, bend), native = getBezierParameters(path), midpoint = notesConnectorBend(source, target, bend);
    near(getBezierPoint(native, 0), source); near(getBezierPoint(native, 1), target); near(getBezierPoint(native, .5), midpoint);
    near(getBezierNearestPoint(native, midpoint), midpoint);
  }
});

test("moving endpoints by one delta preserves the stored bend and translates every native path point", () => {
  const source = [100, 160], target = [360, 220], bend = [25, 80], delta = [123, -40];
  const old = getBezierParameters(notesConnectorCurvePath(source, target, bend));
  const moved = getBezierParameters(notesConnectorCurvePath(source.map((value, index) => value + delta[index]), target.map((value, index) => value + delta[index]), bend));
  for (const time of [0, .1, .25, .5, .75, .9, 1]) near(getBezierPoint(moved, time), getBezierPoint(old, time).map((value, index) => value + delta[index]));
});

test("live straightening uses chord distance in every direction and moving back out restores a bend", () => {
  for (const [source, target, small, large] of [
    [[100, 100], [300, 100], [60, 10], [60, 10.1]],
    [[100, 100], [100, 300], [10, 60], [10.1, 60]],
    [[100, 100], [200, 200], [-5, 5], [-10, 10]],
  ]) {
    assert.equal(notesConnectorStraightBend(source, target, small), true);
    assert.equal(notesConnectorStraightBend(source, target, large), false);
  }
});

test("bounds constrain the actual curve extrema and tolerate the persisted negative sheet origin", () => {
  for (const [source, target, bend, origin] of [
    [[20, 20], [200, 20], [0, -200], [0, 0]],
    [[20, 20], [20, 200], [-200, 0], [0, 0]],
    [[9_999_800, 100], [9_999_950, 300], [800, 10], [0, 0]],
    [[-500, -200], [-300, -100], [-1000, -1000], [-800, -400]],
  ]) {
    const clamped = clampNotesConnectorCurve(source, target, bend, origin);
    const bound = getBezierCurveBoundingBox(getBezierParameters(notesConnectorCurvePath(source, target, clamped)));
    assert.ok(bound.x >= origin[0] - 1e-6 && bound.y >= origin[1] - 1e-6);
    assert.ok(bound.maxX <= 10_000_000 + 1e-6 && bound.maxY <= 10_000_000 + 1e-6);
  }
  assert.deepEqual(clampNotesConnectorCurve([100, 100], [200, 100], [0, NaN], [0, 0]), [0, 0]);
});
