import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const dataURL = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const textHelpers = dataURL(`
  export const getFontString = () => 'test-font';
  export const getLineHeight = () => 20;
  export const getTextWidth = text => text.length * 10;
  export const wrapText = (text, _font, width) => text.split('\\n').flatMap(line => {
    if (!line) return [''];
    const count = Math.max(1, Math.floor(width / 10));
    return Array.from({ length: Math.ceil(line.length / count) }, (_, index) => line.slice(index * count, (index + 1) * count));
  }).join('\\n');
`);
const source = ts.transpileModule(await readFile(new URL("../src/eraser-hit-test.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText.replace('"@blocksuite/affine/gfx/text"', JSON.stringify(textHelpers));
const { sweptNotesElementHit: hit } = await import(dataURL(source));
const rect = { type: "shape", shapeType: "rect", x: 0, y: 0, w: 100, h: 80, strokeWidth: 4, filled: false, fillColor: "#fff", strokeColor: "#000" };
const point = (element, xy, radius = 1) => hit(element, xy, xy, radius);

test("hollow shapes erase only on painted outlines, filled shapes include their interiors", () => {
  for (const shapeType of ["rect", "ellipse", "triangle", "diamond"]) {
    const shape = { ...rect, shapeType };
    assert.equal(point(shape, [50, 40]), false, `${shapeType} hollow center`);
    assert.equal(point({ ...shape, filled: true }, [50, 40]), true, `${shapeType} painted center`);
    assert.equal(point({ ...shape, filled: true, fillColor: "#ffffff00" }, [50, 40]), false, `${shapeType} transparent fill`);
    assert.equal(point(shape, [50, 2]), true, `${shapeType} outline`);
  }
  assert.equal(point(rect, [-4.1, 40], 4), false);
  assert.equal(point(rect, [-3.9, 40], 4), true);
  assert.equal(point(rect, [0.1, 0.1], 0), true, "native rectangular miter corner is painted");
  assert.equal(point({ ...rect, strokeStyle: "none" }, [0, 40]), false);
});

test("shape rotation and native half-stroke inset agree with rendered bounds", () => {
  const shape = { ...rect, w: 100, h: 20, rotate: 90 };
  assert.equal(point(shape, [50, 10]), false);
  assert.equal(point(shape, [50, -39]), true);
  assert.equal(point(shape, [1, 10]), false, "unrotated left edge is no longer painted");
  assert.equal(point({ ...rect, radius: 20 }, [0, 0], 2), false, "rounded corner has no rectangular corner ink");
});

test("whole fast sweeps find crossed outlines without sampling gaps or AABB false positives", () => {
  assert.equal(hit(rect, [-1_000_000, 40], [1_000_000, 40], .5), true);
  assert.equal(hit(rect, [10, 40], [90, 40], .5), false);
  assert.equal(hit({ ...rect, shapeType: "ellipse" }, [-1_000_000, -3], [1_000_000, -3], .5), false);
  assert.equal(hit(rect, [-1_000_000, -2], [1_000_000, -2], 2), true);
});

test("native connector control vectors define curve geometry rather than the endpoint chord", () => {
  const start = Object.assign([0, 0], { absOut: [0, 100] }), end = Object.assign([100, 0], { absIn: [100, 100] });
  const curve = { type: "connector", mode: 2, absolutePath: [start, end], strokeWidth: 2, rearEndpointStyle: "None" };
  assert.equal(point(curve, [50, 75], .5), true);
  assert.equal(point(curve, [50, 0], .5), false);
  assert.equal(hit(curve, [50, -1_000_000], [50, 1_000_000], .5), true);
  const local = { ...curve, absolutePath: undefined, path: [start, end], x: 200, y: 80 };
  assert.equal(point(local, [250, 155], .5), true);
  assert.equal(point(local, [50, 75], .5), false);
});

test("arrowheads count as ink away from the connector shaft and dash gaps remain empty", () => {
  const line = { type: "connector", mode: 0, absolutePath: [[0, 0], [100, 0]], strokeWidth: 2, rearEndpointStyle: "None" };
  assert.equal(point(line, [89.4, 10.6], .4), false);
  assert.equal(point({ ...line, rearEndpointStyle: "Arrow" }, [89.4, 10.6], .4), true);
  assert.equal(point({ ...line, rearEndpointStyle: "Triangle" }, [92, 2], .2), true);
  assert.equal(point({ ...line, strokeStyle: "dash" }, [18, 0], 1), false);
  assert.equal(point({ ...line, strokeStyle: "dash" }, [7, 0], 1), true);
  assert.equal(point({ ...line, strokeStyle: "dash" }, [13, 0], .1), true, "round connector dash cap extends one half-width");
  assert.equal(point({ ...rect, strokeStyle: "dash" }, [19, 2], .1), false, "native shape dash uses butt caps");
  assert.equal(point({ ...rect, shapeType: "ellipse", strokeStyle: "dash" }, [50, 40]), false, "fractional curved dash lengths terminate and preserve the hollow center");
});

test("text line geometry respects alignment, blank lines, wrapping, rotation and swept radius", () => {
  const text = { type: "text", x: 0, y: 0, w: 100, h: 60, text: "abc\n\nx", fontSize: 16, textAlign: "left" };
  assert.equal(point(text, [15, 10]), true);
  assert.equal(point(text, [70, 10]), false);
  assert.equal(point(text, [15, 30]), false);
  assert.equal(hit(text, [-10000, 10], [10000, 10], .1), true);
  assert.equal(point({ ...text, textAlign: "right" }, [85, 10]), true);
  assert.equal(point({ ...text, textAlign: "right" }, [15, 10]), false);
  assert.equal(point({ ...text, rotate: 90 }, [70, -5]), true);
  assert.equal(point({ ...text, text: "abcdefghijkl", w: 100, textAlign: "left" }, [15, 30]), true);
  assert.equal(point({ ...text, color: "rgba(0,0,0,0)" }, [15, 10]), false);
});

test("unsupported ink models and invalid gestures stay outside this atomic-geometry helper", () => {
  for (const type of ["brush", "highlighter", "affine:note"]) assert.equal(point({ ...rect, type, filled: true }, [50, 40]), false);
  assert.equal(hit(rect, [NaN, 0], [10, 10], 2), false);
  assert.equal(hit(rect, [0, 0], [10, 10], Infinity), false);
  assert.equal(point({ ...rect, opacity: 0 }, [50, 2]), false);
});
