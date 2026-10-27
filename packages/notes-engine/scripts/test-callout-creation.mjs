import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import ts from "typescript";
import * as Y from "yjs";

const require = createRequire(import.meta.url), compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const strip = source => compile(source.replace(/^import[\s\S]*?;\n/gm, "")).replace(/\bexport\s+/g, "");
const declaration = (source, name) => {
  const ast = ts.createSourceFile("native.ts", source, ts.ScriptTarget.Latest, true);
  return ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === name).getText(ast);
};
const stdEntry = pathToFileURL(require.resolve("@blocksuite/std"));
const BaseTool = new Function("Extension", "DisposableGroup", `${strip(declaration(await readFile(new URL("../dist/gfx/tool/tool.js", stdEntry), "utf8"), "BaseTool"))};return BaseTool;`)(class {}, class { add() {} });
const PointerEventState = new Function(`${strip(declaration(await readFile(new URL("../dist/event/base.js", stdEntry), "utf8"), "UIEventState"))};${strip(declaration(await readFile(new URL("../dist/event/state/pointer.js", stdEntry), "utf8"), "PointerEventState"))};return PointerEventState;`)();
const Overlay = new Function("Extension", `${strip(declaration(await readFile(new URL("../dist/renderer/overlay.js", pathToFileURL(require.resolve("@blocksuite/affine-block-surface"))), "utf8"), "Overlay"))};return Overlay;`)(class {});
const canvasURL = data(compile(await readFile(new URL("../src/canvas-session.ts", import.meta.url), "utf8")));
const geometryURL = data(compile(await readFile(new URL("../src/callout-geometry.ts", import.meta.url), "utf8")).replace('"./canvas-session"', JSON.stringify(canvasURL)));
const geometry = await import(geometryURL), sharedPath = fileURLToPath(new URL("../../shared/src/notes-document.ts", import.meta.url));
const { NOTES_NATIVE_BOX_TYPE, notesBlockSnapshotSummary, serializeNotesDocument } = await import(data(compile(await readFile(sharedPath, "utf8"))));
const validators = buildSync({ stdin: { contents: `export {validateNativeDocument} from ${JSON.stringify(fileURLToPath(new URL("../src/validate.ts", import.meta.url)))};export {assertSafeNotesDocumentJsonString} from ${JSON.stringify(fileURLToPath(new URL("../../../apps/web/src/lib/notes-document-security.ts", import.meta.url)))};`, loader: "ts", resolveDir: fileURLToPath(new URL("../../..", import.meta.url)) }, bundle: true, write: false, platform: "node", format: "cjs", target: "node22", alias: { "@walkthrough/shared": sharedPath }, external: ["yjs"], logLevel: "silent" }).outputFiles[0].text;
const validatorModule = { exports: {} }; new Function("module", "exports", "require", validators)(validatorModule, validatorModule.exports, specifier => specifier === "yjs" ? Y : require(specifier));
const { validateNativeDocument, assertSafeNotesDocumentJsonString } = validatorModule.exports;
class LocalModel {
  constructor() { this.xywh = "[0,0,0,0]"; }
  get x() { return JSON.parse(this.xywh)[0]; } get y() { return JSON.parse(this.xywh)[1]; }
}
class LocalShapeElementModel extends LocalModel { get type() { return "shape"; } }
class LocalConnectorElementModel extends LocalModel { get type() { return "connector"; } }
class PointLocation extends Array { constructor(point) { super(...point); } }
const ConnectorPathGenerator = { updatePath(model, points) { const xs = points.map(point => point[0]), ys = points.map(point => point[1]); model.xywh = JSON.stringify([Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]); model.path = points.map(point => new PointLocation([point[0] - model.x, point[1] - model.y])); } };
const toolSource = strip(await readFile(new URL("../src/callout-creation.ts", import.meta.url), "utf8"));
const { NotesCalloutCreationTool, cancelNotesCalloutCreation } = new Function("deps", `const {BaseTool,Overlay,LocalShapeElementModel,LocalConnectorElementModel,ConnectorPathGenerator,PointLocation,notesCalloutCreation,notesCalloutEdge}=deps;const ConnectorMode={Straight:0},ShapeType={Rect:'rect'},StrokeStyle={Solid:'solid'},NOTES_COORDINATE_LIMIT=10_000_000;const ElementRendererIdentifier=type=>type,notesViewportOrigin=viewport=>viewport.origin;${toolSource};return {NotesCalloutCreationTool,cancelNotesCalloutCreation};`)({ BaseTool, Overlay, LocalShapeElementModel, LocalConnectorElementModel, ConnectorPathGenerator, PointLocation, ...geometry });
class Pointer extends Event { constructor(type, props = {}) { super(type, { cancelable: true }); Object.assign(this, { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, clientX: 0, clientY: 0, pressure: .5, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }, props); } }
const block = (id, flavour, version, children = []) => new Y.Map([["sys:id", id], ["sys:flavour", flavour], ["sys:version", version], ["sys:children", Y.Array.from(children)]]);
function fixture({ zoom = 1, origin = [0, 0], readonly = false } = {}) {
  const doc = new Y.Doc(), blocks = doc.getMap("blocks"), elements = new Y.Map(), commits = [], overlays = new Set();
  blocks.set("page", block("page", "affine:page", 2, ["surface", "flow"])); blocks.get("page").set("prop:title", new Y.Text());
  blocks.set("surface", block("surface", "affine:surface", 5)); blocks.get("surface").set("prop:elements", new Y.Map([["type", NOTES_NATIVE_BOX_TYPE], ["value", elements]]));
  blocks.set("flow", block("flow", "affine:note", 1, ["body"])); blocks.get("flow").set("prop:xywh", "[32,32,480,160]");
  blocks.set("body", block("body", "affine:paragraph", 1)); blocks.get("body").set("prop:text", new Y.Text("Retained original")); blocks.get("body").set("prop:type", "text");
  const history = new Y.UndoManager(blocks, { trackedOrigins: new Set([doc.clientID]) }), before = Y.encodeStateAsUpdate(doc);
  const page = new EventTarget(), root = new EventTarget(); root.defaultView = page;
  const renderer = { addOverlay(overlay) { overlays.add(overlay); overlay.setRenderer(renderer); }, removeOverlay(overlay) { overlays.delete(overlay); overlay.setRenderer(null); }, refresh() {} };
  const store = { readonly }, gfx = { doc: store, surface: {}, surfaceComponent: { renderer }, std: { host: { ownerDocument: root } }, cursor$: { value: "default" }, viewport: { zoom, origin, toModelCoord: (x, y) => [x / zoom, y / zoom], viewportUpdated: { subscribe: () => ({ unsubscribe() {} }) } }, tool: { currentTool$: { peek: () => tool } } };
  const tool = new NotesCalloutCreationTool(gfx);
  tool.activatedOption = { getProps: () => ({ stroke: "#ff0000", strokeWidth: 2, strokeStyle: "solid", rearEndpointStyle: "Triangle", frontEndpointStyle: "None" }), commit(value, props) {
    commits.push(structuredClone(value)); history.stopCapturing(); doc.transact(() => {
      blocks.set("label", block("label", "affine:note", 1, ["labelText"])); blocks.get("label").set("prop:xywh", JSON.stringify(value.box)); blocks.get("label").set("prop:displayMode", "edgeless"); (blocks.get("page").get("sys:children")).push(["label"]);
      blocks.set("labelText", block("labelText", "affine:paragraph", 1)); const text = new Y.Text("Customer commitment"); blocks.get("labelText").set("prop:text", text); blocks.get("labelText").set("prop:type", "text"); text.format(0, 8, { bold: true });
      elements.set("leader", new Y.Map([["id", "leader"], ["type", "connector"], ["mode", 0], ["source", { id: "label" }], ["target", { position: value.tip }], ["walkthruCalloutKnee", value.knee], ...Object.entries(props)]));
    }, doc.clientID); history.stopCapturing();
  } }; tool.mounted(); tool.activate();
  const pointer = (type, x, y, props = {}) => new PointerEventState({ event: new Pointer(type, { clientX: x * zoom, clientY: y * zoom, ...props }), rect: { left: 0, top: 0 }, startX: 0, startY: 0, last: null });
  const start = (x, y) => { const event = pointer("pointerdown", x, y); tool.pointerDown(event); tool.dragStart(event); };
  const move = (x, y) => tool.dragMove(pointer("pointermove", x, y)), end = (x, y) => tool.dragEnd(pointer("pointerup", x, y));
  const snapshot = () => { const normalized = new Y.Doc({ gc: false }); normalized.getMap("blocks"); try { Y.applyUpdate(normalized, Y.encodeStateAsUpdate(doc)); return serializeNotesDocument({ type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: "0.22.4", update: Buffer.from(Y.encodeStateAsUpdate(normalized)).toString("base64"), summary: notesBlockSnapshotSummary(normalized.getMap("blocks").toJSON()) }); } finally { normalized.destroy(); } };
  return { tool, gfx, doc, blocks, history, before, commits, overlays, root, page, pointer, start, move, end, snapshot, dispose() { tool.unmounted(); history.destroy(); doc.destroy(); } };
}
test("arming, clicking, tiny release and readonly input never create a native callout", () => {
  for (const readonly of [false, true]) { const f = fixture({ readonly }); try { f.tool.pointerDown(f.pointer("pointerdown", 100, 100)); f.tool.click(); f.start(100, 100); f.move(102, 101); f.end(102, 101); assert.deepEqual(Y.encodeStateAsUpdate(f.doc), f.before); assert.equal(f.commits.length, 0); assert.equal(f.history.undoStack.length, 0); } finally { f.dispose(); } }
});
test("tip-first transient preview commits one valid attached callout and survives Undo/Redo, canonical save and reload", () => {
  for (const zoom of [.1, 1, 4]) { const f = fixture({ zoom, origin: [-800, -400] }); try {
    f.start(-500, -200); f.move(-320, -160); assert.deepEqual(Y.encodeStateAsUpdate(f.doc), f.before); assert.equal(f.overlays.size, 1); f.end(-280, -140);
    assert.equal(f.commits.length, 1); assert.deepEqual(f.commits[0].tip, [-500, -200]); assert.equal(f.history.undoStack.length, 1); assert.equal(f.overlays.size, 0);
    validateNativeDocument(f.doc); assert.deepEqual(f.blocks.get("surface").get("prop:elements").get("value").get("leader").get("source"), { id: "label" });
    const saved = f.snapshot(); assert.equal(assertSafeNotesDocumentJsonString(saved).ok, true);
    const restored = new Y.Doc(); try { Y.applyUpdate(restored, Buffer.from(JSON.parse(saved).update, "base64")); validateNativeDocument(restored); assert.equal(restored.getMap("blocks").get("labelText").get("prop:text").toDelta()[0].attributes.bold, true); } finally { restored.destroy(); }
    f.history.undo(); assert.equal(f.blocks.has("label"), false); assert.equal(f.blocks.get("surface").get("prop:elements").get("value").size, 0); f.history.redo(); assert.equal(f.blocks.has("label"), true); assert.equal(assertSafeNotesDocumentJsonString(f.snapshot()).ok, true);
    assert.equal(f.blocks.get("body").get("prop:text").toString(), "Retained original");
  } finally { f.dispose(); } }
});
test("Escape, cancellation, blur, extra touch and tool deactivation discard every transient preview without history", () => {
  for (const reason of ["escape", "cancel", "blur", "touch", "tool", "session"]) { const f = fixture(); try { f.start(100, 100); f.move(240, 180); assert.equal(f.overlays.size, 1);
    if (reason === "escape") { const key = new Event("keydown", { cancelable: true }); key.key = "Escape"; f.page.dispatchEvent(key); }
    else if (reason === "cancel") f.page.dispatchEvent(new Pointer("pointercancel")); else if (reason === "blur") f.page.dispatchEvent(new Event("blur")); else if (reason === "touch") f.page.dispatchEvent(new Pointer("pointerdown", { pointerId: 2, pointerType: "touch", isPrimary: false })); else if (reason === "tool") f.tool.deactivate(); else cancelNotesCalloutCreation(f.gfx);
    f.end(240, 180); assert.equal(f.overlays.size, 0); assert.equal(f.commits.length, 0); assert.equal(f.history.undoStack.length, 0); assert.deepEqual(Y.encodeStateAsUpdate(f.doc), f.before);
  } finally { f.dispose(); } }
});
