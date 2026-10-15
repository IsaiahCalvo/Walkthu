import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";
import ts from "typescript";

// Bundle the pinned native model/decorators, not editor widgets or a DOM shim.
// The application classes and schema factory below are extracted unchanged.
const require = createRequire(import.meta.url), project = fileURLToPath(new URL("../../../", import.meta.url));
const Y = require("yjs");
const source = await readFile(new URL("../src/connector-curve.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("connector-curve.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const appClasses = ast.statements.filter(node => ts.isClassDeclaration(node) && ["NotesConnectorElementModel", "NotesSurfaceBlockModel"].includes(node.name?.text)).map(node => node.getText(ast)).join("\n");
const schemaFactory = ast.statements.find(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => declaration.name.getText(ast) === "notesConnectorModelExtension")).getText(ast);
const pathMiddleware = ast.statements.find(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => declaration.name.getText(ast) === "notesConnectorCurveExtension")).getText(ast);
const calloutSource = await readFile(new URL("../src/callout-model.ts", import.meta.url), "utf8");
const calloutAST = ts.createSourceFile("callout-model.ts", calloutSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const calloutHelpers = calloutAST.statements.filter(node => ts.isFunctionDeclaration(node) && ["isNotesCalloutLeader", "refreshNotesCallout"].includes(node.name?.text)).map(node => node.getText(calloutAST)).join("\n");
const geometrySource = await readFile(new URL("../src/callout-geometry.ts", import.meta.url), "utf8"), geometryAST = ts.createSourceFile("callout-geometry.ts", geometrySource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const edgeHelper = geometryAST.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "notesCalloutEdge").getText(geometryAST);
const handleHelpers = ast.statements.filter(node => ts.isFunctionDeclaration(node) && ["notesConnectorBend", "notesConnectorHandleMidpoint"].includes(node.name?.text)).map(node => node.getText(ast)).join("\n");
const nativeFile = suffix => fileURLToPath(new URL(`../../../node_modules/@blocksuite/${suffix}`, import.meta.url));
const managerSource = await readFile(nativeFile("affine-gfx-connector/src/connector-manager.ts"), "utf8"), managerAST = ts.createSourceFile("connector-manager.ts", managerSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const nativeUpdatePath = managerAST.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "ConnectorPathGenerator").members.find(node => ts.isMethodDeclaration(node) && node.name?.getText(managerAST) === "updatePath").getText(managerAST);
const bundle = await build({
  stdin: { contents: `
    import {NotesBrushElementModel,NotesHighlighterElementModel} from './packages/notes-engine/src/ink-model.ts';
    import {ConnectorElementModel} from ${JSON.stringify(nativeFile("affine-model/src/elements/connector/connector.ts"))};
    import {ConnectorMode} from ${JSON.stringify(nativeFile("affine-model/src/consts/connector.ts"))};
    import {SurfaceBlockModel,SurfaceBlockSchema} from ${JSON.stringify(nativeFile("affine-block-surface/src/surface-model.ts"))};
    import {field,syncElementFromY} from '@blocksuite/std/gfx';
    import {BlockSchemaIdentifier} from '@blocksuite/store';
    import {PointLocation,getBoundFromPoints,getBezierCurveBoundingBox,getBezierParameters,Vec} from '@blocksuite/global/gfx';
    export {validateNativeDocument} from './packages/notes-engine/src/validate.ts';
    export {assertSafeNotesDocumentJsonString} from './apps/web/src/lib/notes-document-security.ts';
    export {NOTES_NATIVE_BOX_TYPE,notesBlockSnapshotSummary,serializeNotesDocument} from './packages/shared/src/notes-document.ts';
    type NotesConnectorCurve=[number,number];
    type NotesCurvePoint=[number,number];
    type NotesCalloutPoint=[number,number];
    type NotesCalloutGeometry={box:[number,number,number,number]};
    type NotesCalloutLeader=ConnectorElementModel & {walkthruCalloutKnee:NotesCalloutPoint};
    ${appClasses}
    ${schemaFactory}
    ${handleHelpers}
    class NoteBlockModel {constructor(public xywh:string){}}
    class ConnectorPathGenerator {${nativeUpdatePath}}
    const isConnectorWithLabel=(model:ConnectorElementModel)=>model.hasLabel();
    const surfaceMiddlewareExtension=(_id:string,middleware:unknown)=>middleware;
    const refreshNotesConnectorCurve=()=>{};
    ${edgeHelper}
    ${calloutHelpers}
    ${pathMiddleware}
    export {ConnectorElementModel,SurfaceBlockModel,syncElementFromY,NoteBlockModel,ConnectorPathGenerator,PointLocation,NotesBrushElementModel,NotesHighlighterElementModel};
  `, loader: "ts", resolveDir: project },
  bundle: true, write: false, platform: "node", format: "cjs", target: "es2022", external: ["yjs", "rxjs", "@preact/signals-core"], alias: { "@walkthrough/shared": fileURLToPath(new URL("../../shared/src/notes-document.ts", import.meta.url)) }, logLevel: "silent",
  plugins: [{ name: "native-model-api", setup(builder) {
    builder.onResolve({ filter: /^@blocksuite\/affine\/model$/ }, () => ({ path: "native-ink-model-api", namespace: "native-ink-model-api" }));
    builder.onLoad({ filter: /.*/, namespace: "native-ink-model-api" }, () => ({ contents: ["brush/brush", "highlighter/highlighter"].map(path => `export * from ${JSON.stringify(nativeFile(`affine-model/src/elements/${path}.ts`))};`).join("\n"), loader: "ts", resolveDir: project }));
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
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, module, module.exports);
const { NotesConnectorElementModel, ConnectorElementModel, NotesBrushElementModel, NotesHighlighterElementModel, SurfaceBlockModel, notesConnectorModelExtension, notesConnectorHandleMidpoint, syncElementFromY, notesConnectorCurveExtension, NoteBlockModel, ConnectorPathGenerator, PointLocation } = module.exports;
const { validateNativeDocument, assertSafeNotesDocumentJsonString, NOTES_NATIVE_BOX_TYPE, notesBlockSnapshotSummary, serializeNotesDocument } = module.exports;

function fixture({ update, readOnly = false, onChange, gc = false, documentTree = false } = {}) {
  // Most model checks retain Undo structs; explicit gc:true checks also exercise
  // the editor's default-GC import lifecycle before its history is initialized.
  const doc = new Y.Doc({ gc }); if (update) Y.applyUpdate(doc, update);
  if (documentTree && !update) {
    const blocks = doc.getMap("blocks"), block = (id, flavour, children = []) => new Y.Map([
      ["sys:id", id], ["sys:flavour", flavour], ["sys:version", flavour === "affine:page" ? 2 : flavour === "affine:surface" ? 5 : 1], ["sys:children", Y.Array.from(children)],
    ]);
    blocks.set("page", block("page", "affine:page", ["surface", "note"])); blocks.get("page").set("prop:title", new Y.Text());
    blocks.set("surface", block("surface", "affine:surface")); blocks.get("surface").set("prop:elements", new Y.Map([["type", NOTES_NATIVE_BOX_TYPE], ["value", new Y.Map()]]));
    blocks.set("note", block("note", "affine:note", ["paragraph"])); blocks.get("note").set("prop:xywh", "[32,32,600,160]");
    blocks.set("paragraph", block("paragraph", "affine:paragraph")); blocks.get("paragraph").set("prop:type", "text"); blocks.get("paragraph").set("prop:text", new Y.Text("Preserve this note"));
  }
  const beforeModel = Y.encodeStateAsUpdate(doc), updates = [];
  doc.on("update", value => updates.push(value));
  const elements = documentTree ? doc.getMap("blocks").get("surface").get("prop:elements").get("value") : doc.getMap("elements"), events = [];
  const store = { readonly: readOnly, transact(fn) { assert.equal(readOnly, false, "Readonly load must not invoke a write transaction"); doc.transact(fn, doc.clientID); }, captureSync() { history?.stopCapturing(); } };
  const surface = { store, _decoratorState: { creating: true, deriving: false, skipField: !!update }, hasElementById: id => elements.has(id), getGroup: () => null, getGroups: () => [] };
  let yMap = elements.get("line");
  if (!yMap) yMap = new Y.Map();
  const model = new NotesConnectorElementModel({ id: "line", yMap, model: surface, stashedStore: new Map(), onChange: payload => { events.push(payload); onChange?.(payload); } });
  if (!update) {
    model.source = { position: [100, 100] }; model.target = { position: [300, 100] }; model.mode = 0;
    model.frontEndpointStyle = "None"; model.rearEndpointStyle = "None";
    yMap.set("id", "line"); yMap.set("type", "connector"); elements.set("line", yMap);
  }
  surface._decoratorState.creating = false; surface._decoratorState.skipField = false;
  const stop = syncElementFromY(model, payload => events.push(payload));
  const history = readOnly ? null : new Y.UndoManager(elements, { trackedOrigins: new Set([doc.clientID]), captureTimeout: 0 });
  return { doc, model, elements, store, history, events, updates, beforeModel, dispose() { stop(); history?.destroy(); model.onDestroyed(); doc.destroy(); } };
}

function canvasSnapshot(doc) {
  const normalized = new Y.Doc({ gc: false }); normalized.getMap("blocks");
  try {
    Y.applyUpdate(normalized, Y.encodeStateAsUpdate(doc));
    return serializeNotesDocument({ type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: "0.22.4", update: Buffer.from(Y.encodeStateAsUpdate(normalized)).toString("base64"), summary: notesBlockSnapshotSummary(doc.getMap("blocks").toJSON()) });
  } finally { normalized.destroy(); }
}

function connectorItems(doc, property) {
  return [...doc.store.clients.values()].flat().filter(item => item instanceof Y.Item && item.parentSub === property);
}

function commitCurve(f, bend, mode = 2) {
  f.store.captureSync(); f.model.stash("walkthruCurve"); f.model.stash("mode");
  f.model.walkthruCurve = [...bend]; f.model.mode = mode;
  f.store.transact(() => { f.model.pop("walkthruCurve"); f.model.pop("mode"); });
  f.store.captureSync();
}

test("scoped native schema registers Notes connector and both ink constructors before creation", () => {
  let schema, identifier;
  notesConnectorModelExtension.setup({ override(key, factory) { identifier = key; schema = factory(); } });
  assert.ok(identifier); assert.equal(schema.model.flavour, "affine:surface");
  const scoped = schema.model.toModel(), native = new SurfaceBlockModel();
  scoped._extendElement({ connector: ConnectorElementModel }); native._extendElement({ connector: ConnectorElementModel });
  assert.equal(scoped.getConstructor("connector"), NotesConnectorElementModel);
  assert.equal(scoped.getConstructor("brush"), NotesBrushElementModel);
  assert.equal(scoped.getConstructor("highlighter"), NotesHighlighterElementModel);
  assert.equal(native.getConstructor("connector"), ConnectorElementModel);
});

test("the actual optional @field survives Yjs save/reload and never appears before editing", () => {
  const before = fixture();
  try {
    assert.equal(before.model.yMap.has("walkthruCurve"), false);
    assert.equal(before.model.yMap.has("walkthruCalloutKnee"), false);
    before.store.transact(() => { before.model.walkthruCurve = [0, 80]; before.model.mode = 2; });
    assert.deepEqual(before.model.serialize().walkthruCurve, [0, 80]);
    const saved = Y.encodeStateAsUpdate(before.doc), loaded = fixture({ update: saved });
    try { assert.deepEqual(loaded.model.walkthruCurve, [0, 80]); assert.equal(loaded.model.mode, 2); assert.equal(loaded.model instanceof ConnectorElementModel, true); }
    finally { loaded.dispose(); }
  } finally { before.dispose(); }
});

test("native callout knee and note attachment survive save/reload without introducing optional curve data", () => {
  const created = fixture();
  try {
    created.store.transact(() => { created.model.source = { id: "label" }; created.model.target = { position: [40, 80] }; created.model.walkthruCalloutKnee = [80, 80]; });
    assert.deepEqual(created.model.serialize().walkthruCalloutKnee, [80, 80]); assert.equal(created.model.yMap.has("walkthruCurve"), false);
    const bytes = Y.encodeStateAsUpdate(created.doc), loaded = fixture({ update: bytes, readOnly: true });
    try {
      assert.deepEqual(loaded.model.source, { id: "label" }); assert.deepEqual(loaded.model.target, { position: [40, 80] });
      assert.deepEqual(loaded.model.walkthruCalloutKnee, [80, 80]); assert.equal(loaded.model.yMap.has("walkthruCurve"), false);
      assert.equal(loaded.updates.length, 0, "Readonly native model construction emitted a Yjs update");
      assert.deepEqual(Y.encodeStateAsUpdate(loaded.doc), loaded.beforeModel);
      assert.deepEqual(Y.encodeStateAsUpdate(loaded.doc), bytes);
    } finally { loaded.dispose(); }
  } finally { created.dispose(); }
});

test("a late native endpoint derivation restores the callout elbow once through local path events, including readonly", async () => {
  const slot = () => { const listeners = new Set(); return { subscribe(fn) { listeners.add(fn); return { unsubscribe() { listeners.delete(fn); } }; }, emit(payload) { for (const listener of listeners) listener(payload); } }; };
  const updated = slot(), added = slot(), blocks = slot(); let pathEvents = 0;
  const f = fixture({ onChange(payload) { if (Object.hasOwn(payload.props, "path")) pathEvents++; updated.emit({ id: "line", ...payload }); } });
  let stop;
  try {
    f.store.transact(() => { f.model.source = { id: "label" }; f.model.target = { position: [40.1, 180.2] }; f.model.walkthruCalloutKnee = [80.3, 160.4]; });
    const note = new NoteBlockModel("[160.5,70.6,120,32]"), surface = f.model.surface;
    surface.elementUpdated = updated; surface.elementAdded = added;
    surface.getElementById = id => id === "line" ? f.model : null;
    surface.getElementsByType = () => [f.model]; surface.getConnectors = id => id === "label" ? [f.model] : [];
    surface.store.getModelById = id => id === "label" ? note : null; surface.store.slots = { blockUpdated: blocks };
    surface.store.readonly = true;
    const before = Y.encodeStateAsUpdate(f.doc), updateCount = f.updates.length;
    stop = notesConnectorCurveExtension(surface);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.model.absolutePath.length, 3);
    // Reproduce the native watcher deriving a straight endpoint-only path after
    // the initial middleware scan, rather than relying on registration order.
    queueMicrotask(() => queueMicrotask(() => ConnectorPathGenerator.updatePath(f.model, [new PointLocation([160.5, 86.6]), new PointLocation([40.1, 180.2])])));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.model.absolutePath.length, 3);
    f.model.absolutePath[1].forEach((value, axis) => assert.ok(Math.abs(value - f.model.walkthruCalloutKnee[axis]) < 1e-7));
    assert.equal(pathEvents, 3, "Settled callout refresh emitted another local path update");
    await new Promise(resolve => setImmediate(resolve)); assert.equal(pathEvents, 3);
    assert.equal(f.updates.length, updateCount); assert.deepEqual(Y.encodeStateAsUpdate(f.doc), before);
  } finally { stop?.(); f.dispose(); }
});

test("one native callout handle gesture commits knee and tip together and cancellation retains exact bytes", () => {
  const f = fixture();
  try {
    f.store.transact(() => { f.model.source = { id: "label" }; f.model.walkthruCalloutKnee = [140, 100]; }); f.history.clear();
    const before = Y.encodeStateAsUpdate(f.doc), tip = structuredClone(f.model.target), knee = [...f.model.walkthruCalloutKnee];
    f.model.stash("target"); f.model.stash("walkthruCalloutKnee");
    f.model.target = { position: [360, 120] }; f.model.walkthruCalloutKnee = [180, 130];
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc), before); assert.equal(f.history.undoStack.length, 0);
    f.model.target = tip; f.model.walkthruCalloutKnee = knee;
    f.store.transact(() => { f.model.pop("target"); f.model.pop("walkthruCalloutKnee"); });
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc), before); assert.equal(f.history.undoStack.length, 0);
    f.model.stash("target"); f.model.stash("walkthruCalloutKnee"); f.model.target = { position: [360, 120] }; f.model.walkthruCalloutKnee = [180, 130];
    f.store.transact(() => { f.model.pop("target"); f.model.pop("walkthruCalloutKnee"); });
    assert.equal(f.history.undoStack.length, 1); f.history.undo(); assert.deepEqual(f.model.target, tip); assert.deepEqual(f.model.walkthruCalloutKnee, knee);
    f.history.redo(); assert.deepEqual(f.model.target, { position: [360, 120] }); assert.deepEqual(f.model.walkthruCalloutKnee, [180, 130]); assert.deepEqual(f.model.source, { id: "label" });
  } finally { f.dispose(); }
});

test("native stash previews create no document update and one committed gesture is one undo item", () => {
  const f = fixture();
  try {
    const initial = Y.encodeStateAsUpdate(f.doc);
    f.model.stash("walkthruCurve"); f.model.stash("mode");
    for (const displacement of [30, 50, 90]) { f.model.walkthruCurve = [0, displacement]; f.model.mode = 2; }
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc), initial); assert.equal(f.history.undoStack.length, 0);
    f.store.transact(() => { f.model.pop("walkthruCurve"); f.model.pop("mode"); });
    assert.equal(f.history.undoStack.length, 1); assert.deepEqual(f.model.walkthruCurve, [0, 90]);
    f.history.undo(); assert.equal(f.model.walkthruCurve, undefined); assert.equal(f.model.mode, 0);
    f.history.redo(); assert.deepEqual(f.model.walkthruCurve, [0, 90]); assert.equal(f.model.mode, 2);
  } finally { f.dispose(); }
});

test("cancelling native stash restores exact bytes and a readonly reload has no field initialization writes", () => {
  const f = fixture();
  try {
    const before = Y.encodeStateAsUpdate(f.doc);
    f.model.stash("walkthruCurve"); f.model.stash("mode");
    f.model.walkthruCurve = [50, -30]; f.model.mode = 2;
    f.model.walkthruCurve = undefined; f.model.mode = 0;
    f.store.transact(() => { f.model.pop("walkthruCurve"); f.model.pop("mode"); });
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc), before); assert.equal(f.history.undoStack.length, 0);
    const readonly = fixture({ update: before, readOnly: true });
    try { assert.deepEqual(Y.encodeStateAsUpdate(readonly.doc), before); assert.equal(readonly.model.yMap.has("walkthruCurve"), false); assert.equal(readonly.model.walkthruCurve, undefined); }
    finally { readonly.dispose(); }
  } finally { f.dispose(); }
});

for (const { name, bend, mode } of [{ name: "curved", bend: [10, 90], mode: 2 }, { name: "straightened", bend: [0, 0], mode: 0 }]) {
  test(`real native ${name} connector saves after reload collects previous curve tuples without changing geometry or history`, () => {
    const f = fixture({ gc: true, documentTree: true }); let loaded;
    try {
      commitCurve(f, [0, 80]); commitCurve(f, bend, mode);
      assert.equal(f.history.undoStack.length, 2);
      f.history.undo(); assert.deepEqual(f.model.walkthruCurve, [0, 80]); assert.equal(f.model.mode, 2);
      f.history.redo(); assert.deepEqual(f.model.walkthruCurve, bend); assert.equal(f.model.mode, mode);
      assert.ok(connectorItems(f.doc, "walkthruCurve").some(item => item.deleted && item.content instanceof Y.ContentAny), "Live native Undo must retain actual safe curve tuples");
      const before = Y.encodeStateAsUpdate(f.doc), stacks = [f.history.undoStack.length, f.history.redoStack.length];
      assert.deepEqual(assertSafeNotesDocumentJsonString(canvasSnapshot(f.doc)), { ok: true });

      // newEntry applies the saved update to a default gc:true document before
      // its native history starts. That turns prior tuple content into an empty
      // ContentDeleted item; its structural key is not an undefined curve value.
      loaded = fixture({ update: before, gc: true, documentTree: true, readOnly: true });
      assert.ok(connectorItems(loaded.doc, "walkthruCurve").some(item => item.deleted && item.content instanceof Y.ContentDeleted && item.content.getContent().length === 0), "Reopen must reproduce the native GC tombstone that previously blocked saving");
      assert.deepEqual(loaded.model.walkthruCurve, bend); assert.equal(loaded.model.mode, mode);
      assert.deepEqual(loaded.model.source, { position: [100, 100] }); assert.deepEqual(loaded.model.target, { position: [300, 100] });
      assert.equal(loaded.model.yMap.has("walkthruCalloutKnee"), false);
      assert.equal(loaded.doc.getMap("blocks").get("paragraph").get("prop:text").toString(), "Preserve this note");
      const loadedBefore = Y.encodeStateAsUpdate(loaded.doc);
      assert.doesNotThrow(() => validateNativeDocument(loaded.doc));
      assert.deepEqual(assertSafeNotesDocumentJsonString(canvasSnapshot(loaded.doc)), { ok: true });
      assert.equal(loaded.updates.length, 0); assert.deepEqual(Y.encodeStateAsUpdate(loaded.doc), loadedBefore);
      assert.deepEqual(Y.encodeStateAsUpdate(f.doc), before); assert.deepEqual([f.history.undoStack.length, f.history.redoStack.length], stacks);
      f.history.undo(); assert.deepEqual(f.model.walkthruCurve, [0, 80]);
      f.history.redo(); assert.deepEqual(f.model.walkthruCurve, bend);
    } finally { loaded?.dispose(); f.dispose(); }
  });
}

test("a removed optional native curve remains absent after import GC and saves without touching the straight connector", () => {
  const f = fixture({ gc: true, documentTree: true }); let loaded;
  try {
    commitCurve(f, [0, 80]);
    f.store.transact(() => { f.model.yMap.delete("walkthruCurve"); f.model.mode = 0; }); f.history.clear();
    loaded = fixture({ update: Y.encodeStateAsUpdate(f.doc), gc: true, documentTree: true, readOnly: true });
    assert.ok(connectorItems(loaded.doc, "walkthruCurve").some(item => item.content instanceof Y.ContentDeleted));
    assert.equal(loaded.model.yMap.has("walkthruCurve"), false); assert.equal(loaded.model.walkthruCurve, undefined); assert.equal(loaded.model.mode, 0);
    assert.deepEqual(loaded.model.source, { position: [100, 100] }); assert.deepEqual(loaded.model.target, { position: [300, 100] });
    const before = Y.encodeStateAsUpdate(loaded.doc);
    assert.doesNotThrow(() => validateNativeDocument(loaded.doc)); assert.deepEqual(assertSafeNotesDocumentJsonString(canvasSnapshot(loaded.doc)), { ok: true });
    assert.equal(loaded.updates.length, 0); assert.deepEqual(Y.encodeStateAsUpdate(loaded.doc), before);
  } finally { loaded?.dispose(); f.dispose(); }
});

test("native callout reload preserves its knee and note attachment as old knee tuples are collected", () => {
  const f = fixture({ gc: true, documentTree: true }); let loaded;
  try {
    f.store.transact(() => { f.doc.getMap("blocks").get("note").set("prop:displayMode", "edgeless"); f.model.source = { id: "note" }; f.model.walkthruCalloutKnee = [140, 100]; });
    f.store.captureSync(); f.model.stash("walkthruCalloutKnee"); f.model.walkthruCalloutKnee = [160, 130];
    f.store.transact(() => f.model.pop("walkthruCalloutKnee"));
    loaded = fixture({ update: Y.encodeStateAsUpdate(f.doc), gc: true, documentTree: true, readOnly: true });
    assert.ok(connectorItems(loaded.doc, "walkthruCalloutKnee").some(item => item.content instanceof Y.ContentDeleted));
    assert.deepEqual(loaded.model.walkthruCalloutKnee, [160, 130]); assert.deepEqual(loaded.model.source, { id: "note" });
    assert.deepEqual(loaded.model.target, { position: [300, 100] }); assert.equal(loaded.model.yMap.has("walkthruCurve"), false);
    const before = Y.encodeStateAsUpdate(loaded.doc);
    assert.doesNotThrow(() => validateNativeDocument(loaded.doc)); assert.deepEqual(assertSafeNotesDocumentJsonString(canvasSnapshot(loaded.doc)), { ok: true });
    assert.equal(loaded.updates.length, 0); assert.deepEqual(Y.encodeStateAsUpdate(loaded.doc), before);
  } finally { loaded?.dispose(); f.dispose(); }
});

test("control midpoint remains finite while native creation/undo models have an empty transient path", () => {
  const f = fixture();
  try {
    assert.equal(f.model.absolutePath.length, 0);
    const source = f.model.source.position, target = f.model.target.position;
    assert.throws(() => f.model.getPointByOffsetDistance(.5), TypeError, "The fixture must reproduce the actual pinned native empty-path failure");
    assert.deepEqual(notesConnectorHandleMidpoint(f.model, source, target), [200, 100]);
    f.store.transact(() => { f.model.mode = 2; });
    assert.deepEqual(notesConnectorHandleMidpoint(f.model, source, target), [200, 100]);
    f.store.transact(() => { f.model.walkthruCurve = [10, 80]; });
    assert.deepEqual(notesConnectorHandleMidpoint(f.model, source, target), [210, 180]);
  } finally { f.dispose(); }
});
