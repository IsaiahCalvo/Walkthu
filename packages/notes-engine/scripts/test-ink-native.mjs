import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";

const require = createRequire(import.meta.url), project = fileURLToPath(new URL("../../../", import.meta.url));
const Y = require("yjs");
const nativeFile = suffix => fileURLToPath(new URL(`../../../node_modules/@blocksuite/${suffix}`, import.meta.url));
const bundle = await build({
  stdin: { contents: `
    export * from './packages/notes-engine/src/ink-model.ts';
    export * from './packages/notes-engine/src/ink-geometry.ts';
    export {validateNativeDocument} from './packages/notes-engine/src/validate.ts';
    export {assertSafeNotesDocumentJsonString} from './apps/web/src/lib/notes-document-security.ts';
    export {NOTES_NATIVE_BOX_TYPE,notesBlockSnapshotSummary,serializeNotesDocument} from './packages/shared/src/notes-document.ts';
    export {syncElementFromY} from '@blocksuite/std/gfx';
  `, loader: "ts", resolveDir: project },
  bundle: true, write: false, platform: "node", format: "cjs", target: "es2022", external: ["yjs", "rxjs", "@preact/signals-core"],
  alias: { "@walkthrough/shared": fileURLToPath(new URL("../../shared/src/notes-document.ts", import.meta.url)) }, logLevel: "silent",
  plugins: [{ name: "native-model-api", setup(builder) {
    builder.onResolve({ filter: /^@blocksuite\/affine\/model$/ }, () => ({ path: "native-ink-model-api", namespace: "native-ink-model-api" }));
    builder.onLoad({ filter: /.*/, namespace: "native-ink-model-api" }, () => ({ contents: ["brush/brush", "highlighter/highlighter"].map(path => `export * from ${JSON.stringify(nativeFile(`affine-model/src/elements/${path}.ts`))};`).join("\n"), loader: "ts", resolveDir: project }));
    builder.onResolve({ filter: /^@blocksuite\/std\/gfx$/ }, () => ({ path: "native-model-api", namespace: "native-model-api" }));
    builder.onLoad({ filter: /.*/, namespace: "native-model-api" }, () => ({ contents: [
      "std/src/gfx/model/surface/decorators/index.ts", "std/src/gfx/model/surface/element-model.ts", "std/src/gfx/model/surface/local-element-model.ts", "std/src/gfx/model/surface/surface-model.ts", "std/src/gfx/model/gfx-block-model.ts", "std/src/gfx/model/base.ts",
    ].map(path => `export * from ${JSON.stringify(nativeFile(path))};`).join("\n"), loader: "ts", resolveDir: project }));
  } }],
});
const compiled = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, compiled, compiled.exports);
const { NotesBrushElementModel, NotesHighlighterElementModel, inkPolygons, storeInkPolygons, subtractInk, syncElementFromY,
  validateNativeDocument, assertSafeNotesDocumentJsonString, NOTES_NATIVE_BOX_TYPE, notesBlockSnapshotSummary, serializeNotesDocument } = compiled.exports;

function fixture({ type = "brush", lineWidth = 16, update, readOnly = false, gc = false } = {}) {
  const doc = new Y.Doc({ gc }); doc.getMap("blocks"); if (update) Y.applyUpdate(doc, update);
  const blocks = doc.getMap("blocks");
  if (!update) {
    const block = (id, flavour, children = []) => new Y.Map([["sys:id", id], ["sys:flavour", flavour], ["sys:version", flavour === "affine:page" ? 2 : flavour === "affine:surface" ? 5 : 1], ["sys:children", Y.Array.from(children)]]);
    blocks.set("page", block("page", "affine:page", ["surface", "note"])); blocks.get("page").set("prop:title", new Y.Text());
    blocks.set("surface", block("surface", "affine:surface")); blocks.get("surface").set("prop:elements", new Y.Map([["type", NOTES_NATIVE_BOX_TYPE], ["value", new Y.Map()]]));
    blocks.set("note", block("note", "affine:note", ["paragraph"])); blocks.get("note").set("prop:xywh", "[32,32,600,160]");
    blocks.set("paragraph", block("paragraph", "affine:paragraph")); blocks.get("paragraph").set("prop:type", "text"); blocks.get("paragraph").set("prop:text", new Y.Text("Keep native rich text"));
  }
  const elements = blocks.get("surface").get("prop:elements").get("value"), updates = [];
  const beforeModel = Y.encodeStateAsUpdate(doc); doc.on("update", update => updates.push(update));
  let history;
  const store = { readonly: readOnly, transact(fn) { assert.equal(readOnly, false, "Readonly construction wrote a native field"); doc.transact(fn, doc.clientID); } };
  const surface = { store, _decoratorState: { creating: true, deriving: false, skipField: !!update }, hasElementById: id => elements.has(id), getGroup: () => null, getGroups: () => [] };
  const Model = type === "brush" ? NotesBrushElementModel : NotesHighlighterElementModel;
  const model = new Model({ id: "ink", yMap: elements.get("ink") ?? new Y.Map(), model: surface, stashedStore: new Map(), onChange() {} });
  if (!update) {
    model.points = [[10, 15, .25], [150, 15, .75]]; model.lineWidth = lineWidth; model.xywh = "[100,120,160,30]";
    model.rotate = 0; model.index = "a1"; model.yMap.set("id", "ink"); model.yMap.set("type", type); elements.set("ink", model.yMap);
  }
  surface._decoratorState.creating = false; surface._decoratorState.skipField = false;
  const stop = syncElementFromY(model, () => {});
  history = readOnly ? null : new Y.UndoManager(elements, { trackedOrigins: new Set([doc.clientID]), captureTimeout: 0 });
  return { doc, model, elements, blocks, store, history, updates, beforeModel, dispose() { stop(); history?.destroy(); model.onDestroyed(); doc.destroy(); } };
}

function snapshot(doc) {
  const normalized = new Y.Doc({ gc: false }); normalized.getMap("blocks");
  try {
    Y.applyUpdate(normalized, Y.encodeStateAsUpdate(doc));
    return serializeNotesDocument({ type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: "0.22.4", update: Buffer.from(Y.encodeStateAsUpdate(normalized)).toString("base64"), summary: notesBlockSnapshotSummary(doc.getMap("blocks").toJSON()) });
  } finally { normalized.destroy(); }
}
const outer = [[0, 0], [160, 0], [160, 30], [0, 30], [0, 0]];
// Deliberately use the same winding for outer and hole to test renderer repair.
const hole = [[60, 5], [100, 5], [100, 25], [60, 25], [60, 5]];
const retained = [[outer, hole]];
const assertSafe = doc => { validateNativeDocument(doc); assert.deepEqual(assertSafeNotesDocumentJsonString(snapshot(doc)), { ok: true }); };
const assertUnsafe = doc => { assert.throws(() => validateNativeDocument(doc), /ink/i); const result = assertSafeNotesDocumentJsonString(snapshot(doc)); assert.equal(result.ok, false); assert.match(result.reason, /ink/i); };

for (const type of ["brush", "highlighter"]) {
  test(`thin retained ${type} keeps native selection padding and zoom options without selecting erased holes`, () => {
    const f = fixture({ type, lineWidth: 2 });
    try {
      const thin = [[10, 14], [150, 14], [150, 16], [10, 16], [10, 14]];
      const cutout = [[60, 14.25], [100, 14.25], [100, 15.75], [60, 15.75], [60, 14.25]];
      assert.equal(storeInkPolygons(f.model, [[thin, cutout]]), true);
      assert.equal(f.model.includesPoint(130, 127), true);
      assert.equal(f.model.includesPoint(130, 127, { hitThreshold: 4 }), false);
      assert.equal(f.model.includesPoint(130, 127, { hitThreshold: 4, zoom: .5 }), true);
      assert.equal(f.model.includesPoint(130, 127, { hitThreshold: 4, zoom: 2 }), false);
      assert.equal(f.model.includesPoint(130, 122), false);
      assert.equal(f.model.includesPoint(130, 135, { hitThreshold: 0 }), true);
      assert.equal(f.model.includesPoint(180, 135), false);
      assert.equal(f.model.includesPoint(180, 135, { hitThreshold: 100, zoom: .1 }), false);
    } finally { f.dispose(); }
  });

  test(`the actual painted ${type} is clipped into retained islands and stays clipped after native reload`, () => {
    const f = fixture({ type });
    try {
      const original = f.model.serialize(), clipped = subtractInk(inkPolygons(f.model), [80, 0], [80, 30], 5);
      assert.ok(clipped && clipped.length >= 2);
      assert.equal(storeInkPolygons(f.model, clipped), true); assert.equal(f.model.includesPoint(180, 135), false); assert.equal(f.model.includesPoint(130, 135), true);
      const loaded = fixture({ type, update: Y.encodeStateAsUpdate(f.doc), readOnly: true });
      try {
        assert.deepEqual(loaded.model.walkthruInk, f.model.walkthruInk); assert.equal(loaded.model.commands, f.model.commands);
        assert.equal(loaded.model.includesPoint(180, 135), false); assert.equal(loaded.model.includesPoint(130, 135), true);
        assert.deepEqual(loaded.model.points, original.points); assert.equal(loaded.model.id, f.model.id); assert.equal(loaded.model.index, original.index); assertSafe(loaded.doc);
      } finally { loaded.dispose(); }
    } finally { f.dispose(); }
  });

  test(`actual native ${type} retains original identity, style, points and holes across save, readonly reload and one undo`, () => {
    const f = fixture({ type });
    try {
      assert.equal(f.model.yMap.has("walkthruInk"), false);
      const original = f.model.serialize(), originalCommands = f.model.commands, before = Y.encodeStateAsUpdate(f.doc);
      assert.ok(inkPolygons(f.model)?.length);
      f.model.stash("walkthruInk"); assert.equal(storeInkPolygons(f.model, retained), true);
      assert.deepEqual(Y.encodeStateAsUpdate(f.doc), before); assert.equal(f.history.undoStack.length, 0);
      assert.equal(f.model.includesPoint(120, 135), true); assert.equal(f.model.includesPoint(180, 135), false);
      assert.match(f.model.commands, /^M/); assert.equal((f.model.commands.match(/M/g) ?? []).length, 2);
      const ringAreas = f.model.commands.match(/M[^Z]+Z/g).map(command => {
        const points = command.slice(1, -1).split("L").map(point => point.split(" ").map(Number));
        return points.slice(1).reduce((sum, point, index) => sum + points[index][0] * point[1] - point[0] * points[index][1], 0);
      });
      assert.ok(ringAreas[0] * ringAreas[1] < 0);
      f.store.transact(() => f.model.pop("walkthruInk")); assert.equal(f.history.undoStack.length, 1);
      assert.deepEqual({ ...f.model.serialize(), walkthruInk: undefined }, { ...original, walkthruInk: undefined }); assertSafe(f.doc);
      const bytes = Y.encodeStateAsUpdate(f.doc), loaded = fixture({ type, update: bytes, readOnly: true });
      try {
        assert.deepEqual(inkPolygons(loaded.model), retained); assert.equal(loaded.model.commands, f.model.commands);
        assert.equal(loaded.model.includesPoint(180, 135), false); assert.equal(loaded.updates.length, 0);
        assert.deepEqual(Y.encodeStateAsUpdate(loaded.doc), bytes); assertSafe(loaded.doc);
      } finally { loaded.dispose(); }
      f.history.undo(); assert.equal(f.model.walkthruInk, undefined); assert.equal(f.model.yMap.has("walkthruInk"), false); assert.equal(f.model.commands, originalCommands);
      f.history.redo(); assert.deepEqual(inkPolygons(f.model), retained); assertSafe(f.doc);
    } finally { f.dispose(); }
  });
}

test("cancelling an eraser preview restores native ink, absent fields and exact bytes without undo", () => {
  const f = fixture();
  try {
    const before = Y.encodeStateAsUpdate(f.doc), commands = f.model.commands;
    f.model.stash("walkthruInk"); storeInkPolygons(f.model, retained); f.model.walkthruInk = undefined;
    f.store.transact(() => f.model.pop("walkthruInk"));
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc), before); assert.equal(f.history.undoStack.length, 0);
    assert.equal(f.model.yMap.has("walkthruInk"), false); assert.equal(f.model.commands, commands); assertSafe(f.doc);
  } finally { f.dispose(); }
});

test("readonly import of untouched native ink never materializes optional fields or writes", () => {
  const f = fixture();
  try {
    const bytes = Y.encodeStateAsUpdate(f.doc), loaded = fixture({ update: bytes, readOnly: true });
    try { assert.equal(loaded.model.walkthruInk, undefined); assert.equal(loaded.model.yMap.has("walkthruInk"), false); assert.equal(loaded.updates.length, 0); assert.deepEqual(Y.encodeStateAsUpdate(loaded.doc), bytes); }
    finally { loaded.dispose(); }
  } finally { f.dispose(); }
});

test("normalized ink follows native move, resize and rotation and remains erasable at its new size", () => {
  const f = fixture();
  try {
    storeInkPolygons(f.model, retained);
    f.store.transact(() => { f.model.xywh = "[400,500,320,60]"; f.model.rotate = 90; });
    assert.deepEqual(inkPolygons(f.model)[0][0][2], [320, 60]);
    assert.equal(f.model.includesPoint(560, 390), true); assert.equal(f.model.includesPoint(560, 530), false);
    const cut = subtractInk(inkPolygons(f.model), [20, 0], [20, 60], 5);
    assert.ok(cut?.length); assert.equal(storeInkPolygons(f.model, cut), true); assertSafe(f.doc);
  } finally { f.dispose(); }
});

test("GC tombstones and valid superseded polygon fields remain saveable after reopening", () => {
  const f = fixture({ gc: true });
  try {
    storeInkPolygons(f.model, [[outer]]); storeInkPolygons(f.model, retained); f.history.clear();
    const loaded = fixture({ update: Y.encodeStateAsUpdate(f.doc), gc: true, readOnly: true });
    try {
      assert.ok([...loaded.doc.store.clients.values()].flat().some(item => item instanceof Y.Item && item.parentSub === "walkthruInk" && item.deleted && item.content instanceof Y.ContentDeleted));
      assertSafe(loaded.doc); assert.deepEqual(inkPolygons(loaded.model), retained);
    } finally { loaded.dispose(); }
  } finally { f.dispose(); }
});

test("both guards reject malformed, excessive, nested, text-mark and misplaced current or deleted ink", () => {
  const normalized = retained.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x / 160, y / 30])));
  for (const mutate of [
    f => f.model.yMap.set("walkthruInk", [[[[0, 0], [1, 0], [1, Infinity], [0, 0]]]]),
    f => f.model.yMap.set("walkthruInk", [[[[0, 0, 0], [1, 0], [1, 1], [0, 0]]]]),
    f => f.model.yMap.set("walkthruInk", [[[[0, 0], [1, 0], [1, 1], [0, 1]]]]),
    f => f.model.yMap.set("walkthruInk", Array.from({ length: 65 }, () => normalized[0])),
    f => f.model.yMap.set("walkthruInk", [[normalized[0][0], ...Array.from({ length: 128 }, () => normalized[0][1])]]),
    f => f.model.yMap.set("walkthruInk", [[Array.from({ length: 32769 }, (_, index) => [[0, 0], [1, 0], [1, 1], [0, 1]][index % 4])]]),
    f => f.model.yMap.set("walkthruInk", [[[[0, 0], [1, 0], [2, 0], [0, 0]]]]),
    f => f.model.yMap.set("walkthruInk", [[[[0, 0], [10_000_001, 0], [1, 1], [0, 0]]]]),
    f => f.model.yMap.set("walkthruInk", new Y.Array()),
    f => f.model.yMap.set("prop:walkthruInk", normalized),
    f => f.blocks.get("note").set("prop:walkthruInk", normalized),
    f => { f.model.yMap.set("type", "text"); f.model.yMap.set("text", new Y.Text()); f.model.yMap.set("walkthruInk", normalized); },
    f => { f.model.yMap.set("walkthruInk", "malformed"); f.model.yMap.set("walkthruInk", normalized); },
    f => { f.blocks.get("note").set("walkthruInk", normalized); f.blocks.get("note").delete("walkthruInk"); },
    f => { f.model.yMap.set("metadata", { walkthruInk: normalized }); f.model.yMap.delete("metadata"); },
    f => f.blocks.get("paragraph").get("prop:text").format(0, 1, { walkthruInk: normalized }),
  ]) {
    const f = fixture(); try { mutate(f); assertUnsafe(f.doc); } finally { f.dispose(); }
  }
});

test("valid retained ink on a deleted native stroke remains valid undo history", () => {
  const f = fixture();
  try { storeInkPolygons(f.model, retained); f.store.transact(() => f.elements.delete("ink")); assertSafe(f.doc); }
  finally { f.dispose(); }
});
