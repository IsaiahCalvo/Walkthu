import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const require = createRequire(import.meta.url), Y = require("yjs");
const project = fileURLToPath(new URL("../../../", import.meta.url));
const nativeFile = suffix => fileURLToPath(new URL(`../../../node_modules/@blocksuite/${suffix}`, import.meta.url));
// Exercise the real tool, clipping, native ink fields and Yjs undo together.
// Only the editor host, tool base and font measurements need browser stand-ins.
const bundle = await build({
  stdin: { contents: `
    export * from './packages/notes-engine/src/eraser.ts';
    export * from './packages/notes-engine/src/ink-model.ts';
  `, loader: "ts", resolveDir: project },
  bundle: true, write: false, platform: "node", format: "cjs", target: "node22", logLevel: "silent",
  external: ["yjs", "rxjs", "@preact/signals-core"],
  plugins: [{ name: "eraser-editor-host", setup(builder) {
    const modules = {
      "@blocksuite/std/gfx": `
        export class BaseTool { constructor({gfx,std,doc,option}) { Object.assign(this,{gfx,std,doc,activatedOption:option,active:true}); } }
        ${["std/src/gfx/model/surface/decorators/index.ts", "std/src/gfx/model/surface/element-model.ts", "std/src/gfx/model/surface/local-element-model.ts", "std/src/gfx/model/surface/surface-model.ts", "std/src/gfx/model/gfx-block-model.ts", "std/src/gfx/model/base.ts"].map(path => `export * from ${JSON.stringify(nativeFile(path))};`).join("\n")}
      `,
      "@blocksuite/affine/model": ["brush/brush", "highlighter/highlighter"].map(path => `export * from ${JSON.stringify(nativeFile(`affine-model/src/elements/${path}.ts`))};`).join("\n"),
      "@blocksuite/affine/gfx/text": `
        export const getFontString = () => 'test-font';
        export const getLineHeight = () => 20;
        export const getTextWidth = text => String(text).length * 10;
        export const wrapText = text => String(text);
      `,
      "./callout-model": "export const notesCalloutFor = (gfx,model) => gfx.testCallouts.get(model.id) ?? null;",
    };
    builder.onResolve({ filter: /^(?:@blocksuite\/(?:std\/gfx|affine\/(?:model|gfx\/text))|\.\/callout-model)$/ }, args => ({ path: args.path, namespace: "eraser-editor-host" }));
    builder.onLoad({ filter: /.*/, namespace: "eraser-editor-host" }, args => ({ contents: modules[args.path], loader: "ts", resolveDir: project }));
  } }],
});
const compiled = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, compiled, compiled.exports);
const { NotesEraserTool, finishNotesErasing, NotesBrushElementModel, NotesHighlighterElementModel, inkPolygons } = compiled.exports;
const rectangle = (w = 100, h = 20) => [[[[0, 0], [w, 0], [w, h], [0, h], [0, 0]]]];
const rect = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
const ringArea = ring => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + ring[i][0] * p[1] - p[0] * ring[i][1], 0)) / 2;
const inkArea = model => inkPolygons(model).reduce((sum, polygon) => sum + ringArea(polygon[0]) - polygon.slice(1).reduce((holes, ring) => holes + ringArea(ring), 0), 0);

function fixture({ mode = "partial", size = 4, zoom = 1 } = {}) {
  const ydoc = new Y.Doc({ gc: false }), root = ydoc.getMap("test");
  root.set("elements", new Y.Map()); root.set("blocks", new Y.Map());
  const elements = root.get("elements"), blocks = root.get("blocks"), models = new Map(), views = new Map(), updates = [], viewportListeners = new Set();
  const history = new Y.UndoManager([elements, blocks], { trackedOrigins: new Set([ydoc.clientID]), captureTimeout: 500 });
  ydoc.on("update", update => updates.push(update));
  const doc = {
    readonly: false,
    transact(fn) { ydoc.transact(fn, ydoc.clientID); },
    captureSync() { history.stopCapturing(); },
    hasBlock: id => blocks.has(id),
    deleteBlock: model => blocks.delete(model.id),
    getModelsByFlavour: flavour => [...models.values()].filter(model => model.flavour === flavour && blocks.has(model.id)),
  };
  const surface = {
    store: doc, _decoratorState: { creating: false, deriving: false, skipField: false },
    hasElementById: id => elements.has(id), getGroup: () => null, getGroups: () => [],
    get elementModels() { return [...models.values()].filter(model => elements.has(model.id)); },
    deleteElement: id => elements.delete(id),
  };
  const ownerDocument = new EventTarget(), hostRect = rect(30, 45, 1000, 700), children = [];
  ownerDocument.createElement = () => ({ dataset: {}, style: {}, setAttribute() {}, remove() { children.splice(children.indexOf(this), 1); } });
  ownerDocument.createRange = () => ({ selectNodeContents(node) { this.node = node; }, getClientRects() { return this.node.rects; } });
  const host = { ownerDocument, getBoundingClientRect: () => hostRect, append: element => children.push(element) };
  const selection = { elements: ["previous-selection"], editing: true, set(value) { Object.assign(this, value); } };
  const std = { host, selection: { clears: 0, clear() { this.clears++; } }, view: { getBlock: id => blocks.has(id) ? views.get(id) : undefined } };
  const gfx = {
    surface, selection, testCallouts: new Map(), cursor$: { value: "default" },
    viewport: { zoom, toModelCoord(x, y) { return [x / this.zoom, y / this.zoom]; }, viewportUpdated: { subscribe(fn) { viewportListeners.add(fn); return { unsubscribe: () => viewportListeners.delete(fn) }; } } },
  };
  const tool = new NotesEraserTool({ gfx, std, doc, option: { mode, size } }); tool.activate();
  function addInk(id, { x = 0, y = 0, w = 100, h = 20, type = "brush", native = false, rotate = 0 } = {}) {
    surface._decoratorState.creating = true;
    const Model = type === "highlighter" ? NotesHighlighterElementModel : NotesBrushElementModel;
    const model = new Model({ id, yMap: new Y.Map(), model: surface, stashedStore: new Map(), onChange() {} });
    model.points = [[0, 10, .5], [100, 10, .5]]; model.lineWidth = 20;
    model.xywh = JSON.stringify([x, y, w, h]); model.rotate = rotate; model.index = "a1";
    model.yMap.set("id", id); model.yMap.set("type", type);
    if (!native) model.walkthruInk = rectangle().map(polygon => polygon.map(ring => ring.map(([px, py]) => [px / 100, py / 20])));
    elements.set(id, model.yMap); models.set(id, model);
    surface._decoratorState.creating = false;
    model.isLocked = () => Boolean(model.testLocked);
    return model;
  }
  function addShape(id, { x = 0, y = 0, w = 20, h = 20, ...extra } = {}) {
    const model = { id, type: "shape", shapeType: "rect", x, y, w, h, rotate: 0, filled: true, strokeWidth: 0, display: true, index: "b1", isLocked() { return Boolean(this.testLocked); }, ...extra };
    models.set(id, model); elements.set(id, new Y.Map([["id", id], ["type", model.type]])); return model;
  }
  function addBlock(id, { flavour = "affine:note", box = [0, 0, 100, 80], lines = [[0, 0, 60, 20]], tables = [], visibility = "visible" } = {}) {
    const model = { id, flavour, xywh: JSON.stringify(box), isLocked() { return Boolean(this.testLocked); } };
    const clientRect = values => rect(hostRect.left + values[0] * gfx.viewport.zoom, hostRect.top + values[1] * gfx.viewport.zoom, values[2] * gfx.viewport.zoom, values[3] * gfx.viewport.zoom);
    const view = { style: { visibility, opacity: "" }, getBoundingClientRect: () => clientRect(box), querySelectorAll(selector) {
      if (selector === "[contenteditable=true]") return [{ rects: lines.map(clientRect) }];
      if (selector === "affine-table") return tables.map(table => ({ getBoundingClientRect: () => clientRect(table) }));
      return [];
    } };
    models.set(id, model); blocks.set(id, new Y.Map([["id", id], ["flavour", flavour]])); views.set(id, view); return model;
  }
  function event(x, y, options = {}) {
    const state = { x: x * gfx.viewport.zoom, y: y * gfx.viewport.zoom, button: 0, raw: { isPrimary: true }, ...options };
    state.raw = { isPrimary: true, clientX: hostRect.left + state.x, clientY: hostRect.top + state.y, ...options.raw };
    return state;
  }
  return { tool, gfx, std, doc, history, updates, elements, blocks, views, children, addInk, addShape, addBlock, event,
    seal() { history.clear(); updates.length = 0; },
    start(x, y) { const e = event(x, y); tool.pointerDown(e); tool.dragStart(e); },
    zoom(value) { gfx.viewport.zoom = value; viewportListeners.forEach(fn => fn()); },
    dispose() { tool.deactivate(); history.destroy(); ydoc.destroy(); },
  };
}

test("right button and nonprimary contacts leave content and selection untouched", () => {
  for (const options of [{ button: 2 }, { raw: { isPrimary: false } }]) {
    const f = fixture({ mode: "whole" });
    try {
      const ink = f.addInk("ink"); f.seal();
      const event = f.event(50, 10, options);
      f.tool.pointerDown(event); f.tool.dragStart(event); f.tool.dragMove(event); f.tool.dragEnd(event); f.tool.click(event);
      assert.equal(f.elements.has(ink.id), true); assert.equal(ink.display, true);
      assert.deepEqual(f.gfx.selection.elements, ["previous-selection"]); assert.equal(f.std.selection.clears, 0);
      assert.equal(f.updates.length, 0); assert.equal(f.history.undoStack.length, 0);
    } finally { f.dispose(); }
  }
});

test("a gesture snapshots mode and diameter while pauses change only the local native preview", async () => {
  const f = fixture({ size: 4 });
  try {
    const ink = f.addInk("ink"), original = structuredClone(ink.walkthruInk), originalArea = inkArea(ink); f.seal();
    f.tool.pointerDown(f.event(50, -10));
    Object.assign(f.tool.activatedOption, { mode: "whole", size: 100 });
    f.tool.dragStart(f.event(50, -10)); f.tool.dragMove(f.event(50, 30));
    assert.equal(f.elements.has(ink.id), true); assert.ok(inkArea(ink) < originalArea);
    assert.ok(Math.abs(inkArea(ink) - 1920) < .01, "The original four-unit diameter governs this sweep");
    assert.deepEqual(ink.yMap.get("walkthruInk"), original);
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(f.updates.length, 0); assert.equal(f.history.undoStack.length, 0);
    f.tool.dragEnd(f.event(50, 30));
    assert.equal(f.updates.length, 1); assert.equal(f.history.undoStack.length, 1);
    assert.notDeepEqual(ink.yMap.get("walkthruInk"), original);
  } finally { f.dispose(); }
});

test("release includes the final fast segment and the subsequent native click cannot erase twice", () => {
  const f = fixture({ mode: "whole", size: 2 });
  try {
    f.addShape("crossed", { x: 900, y: 0 }); f.addShape("second-gesture", { x: 1100, y: 0 }); f.seal();
    f.start(-1000, 10); f.tool.dragMove(f.event(0, 10));
    assert.equal(f.elements.has("crossed"), true);
    f.tool.dragEnd(f.event(1000, 10));
    assert.equal(f.elements.has("crossed"), false); assert.equal(f.updates.length, 1);
    f.tool.click(f.event(1110, 10));
    assert.equal(f.elements.has("second-gesture"), true); assert.equal(f.updates.length, 1);
    f.tool.pointerDown(f.event(1110, 10)); f.tool.click(f.event(1110, 10));
    assert.equal(f.elements.has("second-gesture"), false); assert.equal(f.history.undoStack.length, 2);
  } finally { f.dispose(); }
});

test("one sweep over native ink, a selected shape and a rendered note makes one reversible Yjs edit", () => {
  const f = fixture();
  try {
    const ink = f.addInk("ink"), shape = f.addShape("shape", { x: 120 }), note = f.addBlock("note", { box: [160, 0, 100, 80], lines: [[160, 0, 60, 20]] });
    const original = structuredClone(ink.walkthruInk); f.gfx.selection.elements = [shape.id]; f.seal();
    f.start(-10, 10); f.tool.dragMove(f.event(230, 10));
    assert.ok(inkArea(ink) < 2000); assert.equal(shape.display, true); assert.equal(shape.opacity, .3); assert.equal(f.views.get(note.id).style.opacity, "0.3");
    assert.equal(f.elements.has(shape.id), true); assert.equal(f.blocks.has(note.id), true); assert.equal(f.updates.length, 0);
    f.tool.dragEnd(f.event(230, 10));
    assert.equal(f.elements.has(shape.id), false); assert.equal(f.blocks.has(note.id), false); assert.equal(shape.display, true);
    assert.equal(f.views.get(note.id).style.visibility, "visible"); assert.equal(f.updates.length, 1); assert.equal(f.history.undoStack.length, 1);
    f.history.undo();
    assert.equal(f.elements.has(shape.id), true); assert.equal(f.blocks.has(note.id), true); assert.deepEqual(ink.yMap.get("walkthruInk"), original);
    f.history.redo(); assert.equal(f.elements.has(shape.id), false); assert.equal(f.blocks.has(note.id), false); assert.ok(inkArea(ink) < 2000);
  } finally { f.dispose(); }
});

test("revoking edit access restores all local previews without a Yjs write or undo entry", () => {
  const f = fixture();
  try {
    const ink = f.addInk("ink", { native: true }), shape = f.addShape("shape", { x: 120 }), note = f.addBlock("note", { lines: [[160, 0, 60, 20]] });
    const original = structuredClone(ink.walkthruInk); f.seal(); f.start(-10, 10); f.tool.dragMove(f.event(230, 10));
    assert.equal(shape.display, true); assert.equal(shape.opacity, .3); assert.equal(f.views.get(note.id).style.opacity, "0.3");
    f.doc.readonly = true; f.tool.dragMove(f.event(240, 10));
    assert.deepEqual(ink.walkthruInk, original); assert.equal(shape.display, true); assert.equal(f.views.get(note.id).style.visibility, "visible");
    assert.equal(ink.yMap.has("walkthruInk"), false, "Restoring native ink must not materialize an optional Yjs field");
    assert.equal(f.elements.has(shape.id), true); assert.equal(f.blocks.has(note.id), true); assert.equal(f.updates.length, 0); assert.equal(f.history.undoStack.length, 0);
  } finally { f.dispose(); }
});

test("tool change, explicit cancellation, zoom and Space each finish the existing preview once", () => {
  for (const interruption of [f => f.tool.deactivate(), f => finishNotesErasing(f.gfx), f => f.zoom(2), f => {
    const event = new Event("keydown"); Object.defineProperty(event, "code", { value: "Space" }); f.std.host.ownerDocument.dispatchEvent(event);
  }]) {
    const f = fixture();
    try {
      f.addInk("ink"); f.seal(); f.start(50, -10); f.tool.dragMove(f.event(50, 30));
      assert.equal(f.updates.length, 0); interruption(f);
      assert.equal(f.updates.length, 1); assert.equal(f.history.undoStack.length, 1);
      f.tool.dragEnd(f.event(90, 30)); assert.equal(f.updates.length, 1);
      f.history.undo(); assert.equal(inkArea(f.gfx.surface.elementModels[0]), 2000);
    } finally { f.dispose(); }
  }
});

test("partial erasing retains each native brush/highlighter identity, order and style", () => {
  for (const type of ["brush", "highlighter"]) {
    const f = fixture();
    try {
      const ink = f.addInk("ink", { type, native: true }), before = ink.serialize(); f.seal();
      assert.equal(ink.yMap.has("walkthruInk"), false);
      f.start(50, -20); f.tool.dragMove(f.event(50, 40));
      assert.equal(ink.yMap.has("walkthruInk"), false); assert.equal(f.updates.length, 0);
      f.tool.dragEnd(f.event(50, 40));
      assert.equal(f.gfx.surface.elementModels[0], ink); assert.equal(f.elements.size, 1);
      assert.deepEqual({ ...ink.serialize(), walkthruInk: undefined }, { ...before, walkthruInk: undefined });
      assert.equal(inkPolygons(ink).length, 2); assert.equal(f.history.undoStack.length, 1);
      f.history.undo(); assert.equal(ink.walkthruInk, undefined); assert.equal(ink.yMap.has("walkthruInk"), false);
    } finally { f.dispose(); }
  }
});

test("block hit tests use painted text lines and media bounds at the current zoom", () => {
  const f = fixture({ zoom: 2, mode: "whole", size: 2 });
  try {
    f.addBlock("writing", { box: [0, 0, 100, 100], lines: [[0, 0, 30, 20]] });
    f.addBlock("image", { flavour: "affine:image", box: [150, 0, 40, 40] }); f.seal();
    f.tool.pointerDown(f.event(70, 70)); f.tool.click(f.event(70, 70)); assert.equal(f.blocks.has("writing"), true);
    f.tool.pointerDown(f.event(10, 10)); f.tool.click(f.event(10, 10)); assert.equal(f.blocks.has("writing"), false);
    f.tool.pointerDown(f.event(170, 20)); f.tool.click(f.event(170, 20)); assert.equal(f.blocks.has("image"), false);
    assert.equal(f.history.undoStack.length, 2);
  } finally { f.dispose(); }
});

test("a bent path follows successive start/coalesced points without cutting an untraveled diagonal", () => {
  const f = fixture({ size: 1 });
  try {
    const untouched = f.addShape("diagonal", { x: 48, y: 48, w: 4, h: 4 });
    f.addShape("coalesced", { x: 98, y: 48, w: 4, h: 4 }); f.seal();
    f.tool.pointerDown(f.event(0, 0)); f.tool.dragStart(f.event(100, 0));
    const sample = f.event(100, 100).raw;
    f.tool.dragMove(f.event(0, 100, { raw: { getCoalescedEvents: () => [sample] } }));
    f.tool.dragEnd(f.event(0, 100));
    assert.equal(f.elements.has(untouched.id), true); assert.equal(f.elements.has("coalesced"), false);
  } finally { f.dispose(); }
});

test("new locks restore protected previews while other swept content still commits", () => {
  const f = fixture();
  try {
    const ink = f.addInk("ink"), locked = f.addShape("locked", { x: 120 }), other = f.addShape("other", { x: 160 });
    const original = structuredClone(ink.walkthruInk); f.seal(); f.start(-10, 10); f.tool.dragMove(f.event(200, 10));
    ink.testLocked = true; locked.testLocked = true; f.tool.dragEnd(f.event(200, 10));
    assert.deepEqual(ink.walkthruInk, original); assert.equal(locked.display, true); assert.equal(f.elements.has(locked.id), true);
    assert.equal(f.elements.has(other.id), false); assert.equal(f.history.undoStack.length, 1);
  } finally { f.dispose(); }
});

test("whole-ink fade stays local and restores the original opacity if access changes", () => {
  const f = fixture({ mode: "whole", size: 4 });
  try {
    const ink = f.addInk("whole-ink"); ink.opacity = .4; const storedOpacity=ink.yMap.get("opacity"); f.seal();
    f.start(50, -10); f.tool.dragMove(f.event(50, 30));
    assert.equal(ink.opacity, .12); assert.equal(ink.yMap.get("opacity"), storedOpacity);
    assert.equal(ink.display, true); assert.equal(f.updates.length, 0);
    f.doc.readonly = true; finishNotesErasing(f.gfx);
    assert.equal(ink.opacity, .4); assert.equal(ink.yMap.get("opacity"), storedOpacity);
    assert.equal(f.elements.has(ink.id), true); assert.equal(f.updates.length, 0);
    assert.equal(f.history.undoStack.length, 0);
  } finally { f.dispose(); }
});
