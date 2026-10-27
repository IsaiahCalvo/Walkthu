import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";
import ts from "typescript";

const require = createRequire(import.meta.url), project = fileURLToPath(new URL("../../../", import.meta.url));
const nativeFile = suffix => fileURLToPath(new URL(`../../../node_modules/@blocksuite/${suffix}`, import.meta.url));
const source = await readFile(new URL("../src/media.ts", import.meta.url), "utf8"), ast = ts.createSourceFile("media.ts", source, ts.ScriptTarget.Latest, true);
const helpers = ast.statements.filter(node => ts.isFunctionDeclaration(node) && ["isNotesMediaReference", "notesMediaHasCapacity", "notesMediaPlacement", "revealNotesMedia", "insertNotesMedia"].includes(node.name?.text)).map(node => node.getText(ast)).join("\n");
const playerSource = await readFile(new URL("../src/media-player.ts", import.meta.url), "utf8"), playerAST = ts.createSourceFile("media-player.ts", playerSource, ts.ScriptTarget.Latest, true);
const playerConfig = playerAST.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "notesMediaPlayerConfig").getText(playerAST);
const bundle = await build({
  stdin: { contents: `
    import {NotesWorkspace} from './packages/notes-engine/src/workspace.ts';
    import {NOTES_COORDINATE_LIMIT,notesPlacementBounds} from './packages/notes-engine/src/canvas-session.ts';
    import {notesVisualBounds} from './packages/notes-engine/src/quadrant-geometry.ts';
    import {isNotesMediaMime,isNotesMediaSourceId,NOTES_MEDIA_MAX_BYTES} from './packages/notes-engine/src/media-source.ts';
    import {NOTES_MEDIA_MAX_REFERENCES} from './packages/shared/src/notes-document.ts';
    import * as Y from 'yjs';
    import {BlockSchemaExtension,Text} from '@blocksuite/store';
    import {html} from 'lit';
    import {RootBlockSchema} from ${JSON.stringify(nativeFile("affine-model/src/blocks/root/root-block-model.ts"))};
    import {NoteBlockSchema} from ${JSON.stringify(nativeFile("affine-model/src/blocks/note/note-model.ts"))};
    import {Viewport} from ${JSON.stringify(nativeFile("std/src/gfx/viewport.ts"))};
    import {SurfaceBlockSchema} from ${JSON.stringify(nativeFile("affine-block-surface/src/surface-model.ts"))};
    import {ImageBlockSchema,ImageBlockModel} from ${JSON.stringify(nativeFile("affine-model/src/blocks/image/image-model.ts"))};
    import {AttachmentBlockSchema,AttachmentBlockModel} from ${JSON.stringify(nativeFile("affine-model/src/blocks/attachment/attachment-model.ts"))};
    const notesViewportOrigin=viewport=>viewport.origin ?? [0,0];
    ${helpers}
    ${playerConfig}
    export {NotesWorkspace,BlockSchemaExtension,Text,RootBlockSchema,NoteBlockSchema,SurfaceBlockSchema,ImageBlockSchema,AttachmentBlockSchema,ImageBlockModel,AttachmentBlockModel,Viewport};
  `, loader: "ts", resolveDir: project },
  bundle: true, write: false, platform: "node", format: "cjs", target: "es2022", tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } }, external: ["yjs", "rxjs", "@preact/signals-core"], logLevel: "silent",
  plugins: [{ name: "native-model-api", setup(builder) {
    builder.onResolve({ filter: /^@blocksuite\/std\/gfx$/ }, () => ({ path: "native-model-api", namespace: "native-model-api" }));
    builder.onLoad({ filter: /.*/, namespace: "native-model-api" }, () => ({ contents: [
      "std/src/gfx/model/surface/decorators/index.ts", "std/src/gfx/model/surface/element-model.ts", "std/src/gfx/model/surface/local-element-model.ts", "std/src/gfx/model/surface/surface-model.ts", "std/src/gfx/model/gfx-block-model.ts", "std/src/gfx/model/base.ts",
    ].map(path => `export * from ${JSON.stringify(nativeFile(path))};`).concat([
      `export {GfxCompatibleBlockModel as GfxCompatible} from ${JSON.stringify(nativeFile("std/src/gfx/model/gfx-block-model.ts"))};`,
      `export {canSafeAddToContainer,descendantElementsImpl,hasDescendantElementImpl} from ${JSON.stringify(nativeFile("std/src/utils/tree.ts"))};`,
      `export {generateKeyBetweenV2} from ${JSON.stringify(nativeFile("std/src/utils/fractional-indexing.ts"))};`,
    ]).join("\n"), loader: "ts", resolveDir: project }));
  } }],
});
const module = { exports: {} }; new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, module, module.exports);
const { NotesWorkspace, BlockSchemaExtension, Text, RootBlockSchema, NoteBlockSchema, SurfaceBlockSchema, ImageBlockSchema, AttachmentBlockSchema, ImageBlockModel, AttachmentBlockModel, insertNotesMedia, notesMediaPlayerConfig, Viewport } = module.exports;
const Y = require("yjs");
const id = n => `walkthru-media:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ref = (type, n = 1) => ({ sourceId: id(n), name: type.startsWith("image/") ? "photo.png" : type.startsWith("video/") ? "clip.webm" : "voice.wav", type, size: 4, width: 800, height: 600 });
const media = type => new Blob([new Uint8Array([1, 2, 3, 4])], { type });

class FixtureViewport extends Viewport {
  constructor({ width = 640, height = 480, zoom = 1, viewScale = 1, origin = [0, 0], center } = {}) {
    super(); this.fixtureWidth = width; this.fixtureHeight = height; this.fixtureViewScale = viewScale; this.origin = origin;
    this.setViewport(zoom, center ?? [origin[0] + width / (2 * zoom * viewScale), origin[1] + height / (2 * zoom * viewScale)]);
  }
  get width() { return this.fixtureWidth; }
  get height() { return this.fixtureHeight; }
  get viewScale() { return this.fixtureViewScale; }
}

function fixture(update, readOnly = false, viewportOptions) {
  const workspace = new NotesWorkspace("native-media-test", [RootBlockSchema, NoteBlockSchema, SurfaceBlockSchema, ImageBlockSchema, AttachmentBlockSchema].map(BlockSchemaExtension));
  const viewport = new FixtureViewport(viewportOptions);
  try {
  const doc = workspace.createDoc("media"); doc.load();
  if (update) Y.applyUpdate(doc.spaceDoc, update);
  const writable = doc.getStore(); writable.load();
  if (!writable.root) { const root = writable.addBlock("affine:page", { title: new Text() }); writable.addBlock("affine:surface", {}, root); }
  const store = readOnly ? doc.getStore({ readonly: true }) : writable; store.load(); store.resetHistory();
  let selection;
  const gfx = { doc: store, surface: store.root.children.find(model => model.flavour === "affine:surface"), viewport, layer: { generateIndex: () => "a1" }, selection: { set(value) { selection = value; } },
    get gfxElements() { return [...store.root.children.filter(model => model.flavour !== "affine:surface"), ...this.surface.children, ...this.surface.elementModels]; } };
  return { workspace, doc, store, gfx, get selectedId() { return selection?.elements[0]; }, dispose() { viewport.dispose(); workspace.dispose(); } };
  } catch (error) { viewport.dispose(); workspace.dispose(); throw error; }
}

test("native raster upload is a selected movable image on the existing surface and serializes only its stable reference", async () => {
  const f = fixture();
  try {
    const bytes = media("image/png"); assert.equal(insertNotesMedia(f.gfx, ref("image/png"), bytes), true);
    const model = f.store.getBlock(f.selectedId).model;
    assert.equal(model instanceof ImageBlockModel, true); assert.equal(model.parent.id, f.gfx.surface.id); assert.equal(model.props.sourceId, id(1));
    assert.deepEqual(model.deserializedXYWH, [16, 16, 480, 360]); assert.equal(await f.store.blobSync.get(id(1)), bytes);
    f.store.captureSync(); f.store.updateBlock(model, { xywh: "[125,220,300,225]" }); f.store.captureSync();
    assert.deepEqual(model.deserializedXYWH, [125, 220, 300, 225]); f.store.undo(); assert.deepEqual(model.deserializedXYWH, [16, 16, 480, 360]);
    f.store.redo(); assert.deepEqual(model.deserializedXYWH, [125, 220, 300, 225]);
    const json = JSON.stringify(f.doc.yBlocks.toJSON()); assert.equal(json.includes("blob:"), false); assert.equal(json.includes("data:"), false); assert.equal(json.includes(id(1)), true);
  } finally { f.dispose(); }
});

test("video and audio remain native movable attachment players through undo, redo and document reload", async () => {
  const f = fixture(); let restored;
  try {
    for (const [type, n, style] of [["video/webm", 1, "video"], ["audio/wav", 2, "horizontalThin"]]) {
      assert.equal(insertNotesMedia(f.gfx, ref(type, n), media(type)), true);
      const model = f.store.getBlock(f.selectedId).model;
      assert.equal(model instanceof AttachmentBlockModel, true); assert.equal(model.parent.id, f.gfx.surface.id); assert.equal(model.props.embed, true);
      assert.equal(model.props.type, type); assert.equal(model.props.style, style); assert.equal(model.props.sourceId, id(n));
      const count = f.gfx.surface.children.length; f.store.undo(); assert.equal(f.gfx.surface.children.length, count - 1); f.store.redo(); assert.equal(f.gfx.surface.children.length, count);
    }
    restored = fixture(Y.encodeStateAsUpdate(f.doc.spaceDoc));
    const children = restored.gfx.surface.children; assert.equal(children.length, 2);
    assert.equal(children.every(model => model instanceof AttachmentBlockModel && model.props.embed === true), true);
    const before = Y.encodeStateAsUpdate(restored.doc.spaceDoc); let reads = 0;
    restored.workspace.setMediaLoader(async sourceId => { reads++; return media(sourceId === id(1) ? "video/webm" : "audio/wav"); });
    assert.equal((await restored.store.blobSync.get(id(1))).type, "video/webm"); assert.equal((await restored.store.blobSync.get(id(2))).type, "audio/wav");
    assert.equal(reads, 2); assert.deepEqual(Y.encodeStateAsUpdate(restored.doc.spaceDoc), before); assert.equal(restored.store.canUndo, false);
  } finally { restored?.dispose(); f.dispose(); }
});

test("readonly media resolves normally and blocks insertion and implicit native uploads without changing the document", async () => {
  const editable = fixture(); let f;
  try {
    insertNotesMedia(editable.gfx, ref("audio/wav"), media("audio/wav")); f = fixture(Y.encodeStateAsUpdate(editable.doc.spaceDoc), true);
    const before = Y.encodeStateAsUpdate(f.doc.spaceDoc); f.workspace.setMediaLoader(async () => media("audio/wav"));
    assert.equal((await f.store.blobSync.get(id(1))).type, "audio/wav"); assert.equal(insertNotesMedia(f.gfx, ref("image/png", 2), media("image/png")), false);
    await assert.rejects(f.store.blobSync.set(media("image/png")), /readonly/); assert.deepEqual(Y.encodeStateAsUpdate(f.doc.spaceDoc), before);
  } finally { f?.dispose(); editable.dispose(); }
});

test("invalid references, disallowed embeds and mismatched upload bytes never create a canvas block or history entry", () => {
  const f = fixture();
  try {
    const before = Y.encodeStateAsUpdate(f.doc.spaceDoc);
    for (const reference of [{ ...ref("image/png"), sourceId: "https://example.test/x" }, ref("image/svg+xml"), ref("text/html"), { ...ref("image/png"), size: 0 }, { ...ref("image/png"), name: "bad\nname" }, { ...ref("image/png"), width: Infinity }]) assert.equal(insertNotesMedia(f.gfx, reference), false);
    assert.equal(insertNotesMedia(f.gfx, ref("image/png"), media("audio/wav")), false);
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc.spaceDoc), before); assert.equal(f.store.canUndo, false); assert.equal(f.gfx.surface.children.length, 0);
  } finally { f.dispose(); }
});

test("initial media fits a narrow viewport at the current zoom and retains image dimensions and native card proportions", () => {
  for (const [zoom, viewScale] of [[1, 1], [2, 1], [0.5, 1], [1, 0.8]]) {
    const f = fixture(undefined, false, { width: 339, height: 520, zoom, viewScale });
    try {
      for (const [type, n, ratio] of [["image/png", 1, 600 / 800], ["video/webm", 2, 544 / 752], ["audio/wav", 3, 80 / 752]]) {
        const center = { ...f.gfx.viewport.center };
        assert.equal(insertNotesMedia(f.gfx, ref(type, n), media(type)), true);
        const model = f.store.getBlock(f.selectedId).model, bounds = model.deserializedXYWH;
        assert.ok(bounds[2] * zoom * viewScale <= 307 + 1e-8);
        if (type === "audio/wav") assert.ok(bounds[3] >= 64); else assert.ok(Math.abs(bounds[3] / bounds[2] - ratio) < 1e-8);
        assert.equal(f.gfx.viewport.zoom, zoom); assert.ok(f.gfx.viewport.centerX >= center.x); assert.ok(f.gfx.viewport.centerY >= center.y);
        const scale = zoom * viewScale, left = f.gfx.viewport.centerX - 339 / (2 * scale), top = f.gfx.viewport.centerY - 520 / (2 * scale);
        assert.ok(bounds[0] >= left - 1e-8 && bounds[0] + bounds[2] <= left + 339 / scale + 1e-8);
        assert.ok(bounds[1] >= top - 1e-8 && bounds[1] + Math.min(bounds[3], 488 / scale) <= top + 520 / scale + 1e-8);
        if (type === "image/png") { assert.equal(model.props.width, 800); assert.equal(model.props.height, 600); }
      }
    } finally { f.dispose(); }
  }
});

test("queued attachments append below native text and shapes with a gap without moving prior objects or adding camera history", () => {
  const f = fixture(undefined, false, { width: 339, height: 380 });
  try {
    const noteId = f.store.addBlock("affine:note", { xywh: "[16,16,307,160]" }, f.store.root);
    const shapeId = f.gfx.surface.addElement({ type: "shape", shapeType: "rect", xywh: "[16,190,307,100]", strokeWidth: 2 });
    f.store.resetHistory();
    const note = f.store.getBlock(noteId).model, shape = f.gfx.surface.getElementById(shapeId), prior = [note.xywh, shape.xywh], added = [];
    for (const [type, n] of [["image/png", 1], ["audio/wav", 2], ["video/webm", 3]]) {
      const center = { ...f.gfx.viewport.center };
      assert.equal(insertNotesMedia(f.gfx, ref(type, n), media(type)), true);
      const model = f.store.getBlock(f.selectedId).model, bounds = model.deserializedXYWH;
      assert.ok(bounds[1] >= 314); assert.ok(f.gfx.viewport.centerX >= center.x && f.gfx.viewport.centerY >= center.y);
      for (const previous of added) assert.ok(bounds[1] >= previous[1] + previous[3] + 24 - 1e-8);
      added.push(bounds); assert.deepEqual([note.xywh, shape.xywh], prior);
    }
    assert.equal(f.gfx.surface.children.length, 3);
    for (let n = 3; n > 0; n--) { f.store.undo(); assert.equal(f.gfx.surface.children.length, n - 1); assert.deepEqual([note.xywh, shape.xywh], prior); }
    assert.equal(f.store.canUndo, false); f.store.redo(); assert.equal(f.gfx.surface.children.length, 1);
  } finally { f.dispose(); }
});

test("placement respects a retained negative sheet origin and refuses exhausted geometry without a draft or viewport change", () => {
  const f = fixture(undefined, false, { width: 339, height: 240, origin: [-500, -700] });
  try {
    assert.equal(insertNotesMedia(f.gfx, ref("video/webm"), media("video/webm")), true);
    const first = f.store.getBlock(f.selectedId).model.deserializedXYWH; assert.deepEqual(first.slice(0, 2), [-484, -684]);
    f.gfx.viewport.setCenter(10_000_000, 10_000_000);
    const center = { ...f.gfx.viewport.center }, before = Y.encodeStateAsUpdate(f.doc.spaceDoc);
    assert.equal(insertNotesMedia(f.gfx, ref("image/png", 2), media("image/png")), false);
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc.spaceDoc), before); assert.deepEqual(f.gfx.viewport.center, center);
  } finally { f.dispose(); }
});

test("published media embed configs render local native controls and reject external references and unsupported content", () => {
  const f = fixture(undefined, false, { width: 339, height: 520 });
  try {
    for (const [type, kind, n] of [["audio/wav", "audio", 1], ["video/webm", "video", 2]]) {
      insertNotesMedia(f.gfx, ref(type, n), media(type));
      const model = f.store.getBlock(f.selectedId).model, config = notesMediaPlayerConfig(kind), before = Y.encodeStateAsUpdate(f.doc.spaceDoc);
      assert.equal(config.check(model, 100 * 1024 * 1024), true); assert.equal(config.check(model, 1), false);
      assert.equal(config.render(model, "https://external.test/media"), null); assert.equal(config.render(model, "data:audio/wav;base64,aA=="), null);
      const rendered = config.render(model, `blob:native-${kind}`);
      const fragments = template => [template.strings.join(""), ...template.values.flatMap(value => value?.strings ? fragments(value) : [value])];
      const content = fragments(rendered);
      assert.ok(content.some(value => typeof value === "string" && value.includes("controls") && value.includes(`<${kind}`)));
      assert.ok(content.includes(`blob:native-${kind}`));
      assert.deepEqual(Y.encodeStateAsUpdate(f.doc.spaceDoc), before);
      f.store.updateBlock(model, { sourceId: "https://external.test/media" }); assert.equal(config.check(model, 100 * 1024 * 1024), false);
      f.store.updateBlock(model, { sourceId: id(n), type: "text/html" }); assert.equal(config.check(model, 100 * 1024 * 1024), false);
    }
  } finally { f.dispose(); }
});

test("the 100th distinct media reference is allowed and the 101st is refused before any seed, history or canvas change", () => {
  const f = fixture();
  try {
    for (let n = 1; n < 100; n++) assert.equal(insertNotesMedia(f.gfx, ref("image/png", n)), true);
    const seed = f.workspace.seedMedia.bind(f.workspace); let seeds = 0;
    f.workspace.seedMedia = (...args) => { seeds++; return seed(...args); };
    assert.equal(insertNotesMedia(f.gfx, ref("image/png", 100), media("image/png")), true); assert.equal(seeds, 1);
    const before = Y.encodeStateAsUpdate(f.doc.spaceDoc), center = { ...f.gfx.viewport.center }, selected = f.selectedId;
    const undo = f.store.history.undoManager.undoStack.length, redo = f.store.history.undoManager.redoStack.length;
    const capture = f.store.captureSync.bind(f.store); let captures = 0;
    f.store.captureSync = () => { captures++; return capture(); };
    assert.equal(insertNotesMedia(f.gfx, ref("image/png", 101), media("image/png")), false);
    assert.equal(seeds, 1); assert.equal(captures, 0); assert.equal(f.gfx.surface.children.length, 100);
    assert.equal(f.selectedId, selected); assert.deepEqual(f.gfx.viewport.center, center); assert.deepEqual(Y.encodeStateAsUpdate(f.doc.spaceDoc), before);
    assert.equal(f.store.history.undoManager.undoStack.length, undo); assert.equal(f.store.history.undoManager.redoStack.length, redo);
    assert.equal(insertNotesMedia(f.gfx, ref("image/png", 1), media("image/png")), true); assert.equal(f.gfx.surface.children.length, 101);
  } finally { f.dispose(); }
});

test("deleted and superseded references retained by native undo history continue to count toward capacity", () => {
  const f = fixture();
  try {
    const ids = [];
    for (let n = 1; n <= 99; n++) { assert.equal(insertNotesMedia(f.gfx, ref("image/png", n)), true); ids.push(f.selectedId); }
    const replaced = f.store.getBlock(ids[0]).model;
    f.store.captureSync(); f.store.updateBlock(replaced, { sourceId: id(100) }); f.store.captureSync();
    f.store.deleteBlock(ids[1]); f.store.captureSync();
    const before = Y.encodeStateAsUpdate(f.doc.spaceDoc), undo = f.store.history.undoManager.undoStack.length;
    let seeds = 0; f.workspace.seedMedia = () => { seeds++; return true; };
    assert.equal(insertNotesMedia(f.gfx, ref("image/png", 101), media("image/png")), false);
    assert.equal(seeds, 0); assert.deepEqual(Y.encodeStateAsUpdate(f.doc.spaceDoc), before); assert.equal(f.store.history.undoManager.undoStack.length, undo);
    // The replaced id1 and deleted id2 are still among the same100 IDs.
    assert.equal(insertNotesMedia(f.gfx, ref("image/png", 2)), true);
  } finally { f.dispose(); }
});

test("garbage-collected empty media property markers do not consume reference capacity", () => {
  const f = fixture();
  try {
    for (let n = 1; n <= 100; n++) assert.equal(insertNotesMedia(f.gfx, ref("image/png", n)), true);
    const first = f.gfx.surface.children[0];
    f.store.resetHistory(); f.store.withoutTransact(() => f.store.deleteBlock(first));
    assert.equal(insertNotesMedia(f.gfx, ref("image/png", 101)), true); assert.equal(f.gfx.surface.children.length, 100);
  } finally { f.dispose(); }
});
