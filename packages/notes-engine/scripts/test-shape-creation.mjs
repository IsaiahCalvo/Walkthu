import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import ts from "typescript";
import * as Y from "yjs";

const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const require = createRequire(import.meta.url);
function declarations(source, names) {
  const ast = ts.createSourceFile("native.ts", source, ts.ScriptTarget.Latest, true);
  return ast.statements.filter(node => (ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node)) && names.includes(node.name?.text)).map(node => node.getText(ast)).join("\n");
}
function withoutImports(source) {
  const ast = ts.createSourceFile("shape-creation.ts", source, ts.ScriptTarget.Latest, true);
  return compile(ast.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(ast)).join("\n")).replace(/\bexport\s+/g, "");
}

// Exercise the actual tool with the pinned public native BaseTool and pointer
// states. The host, renderer and surface API are protocol fixtures; Yjs bytes,
// undo history, and production save/import validators are real.
const stdEntry = pathToFileURL(require.resolve("@blocksuite/std"));
const nativeBase = await readFile(new URL("../dist/gfx/tool/tool.js", stdEntry), "utf8");
const BaseTool = new Function("Extension", "DisposableGroup", `${withoutImports(declarations(nativeBase, ["BaseTool"]))}\nreturn BaseTool;`)(class {}, class { add() {} });
const pointerBase = await readFile(new URL("../dist/event/base.js", stdEntry), "utf8");
const pointerSource = await readFile(new URL("../dist/event/state/pointer.js", stdEntry), "utf8");
const PointerEventState = new Function(`${withoutImports(declarations(pointerBase, ["UIEventState"]))}\n${withoutImports(declarations(pointerSource, ["PointerEventState"]))}\nreturn PointerEventState;`)();
const surfaceEntry = pathToFileURL(require.resolve("@blocksuite/affine-block-surface"));
const overlaySource = await readFile(new URL("../dist/renderer/overlay.js", surfaceEntry), "utf8");
const Overlay = new Function("Extension", `${withoutImports(declarations(overlaySource, ["Overlay"]))}\nreturn Overlay;`)(class {});

const canvasCode = compile(await readFile(new URL("../src/canvas-session.ts", import.meta.url), "utf8"));
const canvasURL = data(canvasCode);
const geometryCode = compile(await readFile(new URL("../src/quadrant-geometry.ts", import.meta.url), "utf8")).replace('"./canvas-session"', JSON.stringify(canvasURL));
const { clampNotesSurfaceProps } = await import(data(geometryCode));
const sharedPath = fileURLToPath(new URL("../../shared/src/notes-document.ts", import.meta.url));
const { NOTES_NATIVE_BOX_TYPE, notesBlockSnapshotSummary, serializeNotesDocument } = await import(data(compile(await readFile(sharedPath, "utf8"))));
const securityPath = fileURLToPath(new URL("../../../apps/web/src/lib/notes-document-security.ts", import.meta.url));
const validationPath = fileURLToPath(new URL("../src/validate.ts", import.meta.url));
const validatorCode = buildSync({
  stdin: { contents: `export {validateNativeDocument} from ${JSON.stringify(validationPath)}; export {assertSafeNotesDocumentJsonString} from ${JSON.stringify(securityPath)};`, loader: "ts", resolveDir: fileURLToPath(new URL("../../..", import.meta.url)) },
  bundle: true, write: false, platform: "node", format: "cjs", target: "node22", alias: { "@walkthrough/shared": sharedPath }, external: ["yjs"], logLevel: "silent",
}).outputFiles[0].text;
const validatorModule = { exports: {} };
new Function("module", "exports", "require", validatorCode)(validatorModule, validatorModule.exports, specifier => specifier === "yjs" ? Y : require(specifier));
const { validateNativeDocument, assertSafeNotesDocumentJsonString } = validatorModule.exports;

class LocalModel {
  constructor(surface) { this.surface = surface; this.xywh = "[0,0,0,0]"; this.rotate = 0; }
  get deserializedXYWH() { return JSON.parse(this.xywh); }
  get x() { return this.deserializedXYWH[0]; }
  get y() { return this.deserializedXYWH[1]; }
  get w() { return this.deserializedXYWH[2]; }
  get h() { return this.deserializedXYWH[3]; }
}
class LocalShapeElementModel extends LocalModel { get type() { return "shape"; } }
class LocalConnectorElementModel extends LocalModel { get type() { return "connector"; } }
class PointLocation extends Array { constructor(point) { super(...point); } }
class DefaultTool { static toolName = "default"; }
const creatorCode = withoutImports(await readFile(new URL("../src/shape-creation.ts", import.meta.url), "utf8"));
const { NotesShapeCreationTool, cancelNotesShapeCreation } = new Function("deps", `
  const {BaseTool,Overlay,DefaultTool,LocalShapeElementModel,LocalConnectorElementModel,PointLocation,clampNotesSurfaceProps}=deps;
  const ConnectorMode={Straight:0},ShapeType={Rect:'rect',Ellipse:'ellipse'};
  const ElementRendererIdentifier=type=>type,notesViewportOrigin=viewport=>viewport.origin;
  ${creatorCode}
  return {NotesShapeCreationTool,cancelNotesShapeCreation};
`)({ BaseTool, Overlay, DefaultTool, LocalShapeElementModel, LocalConnectorElementModel, PointLocation, clampNotesSurfaceProps });

class Pointer extends Event {
  constructor(type, props = {}) {
    super(type, { cancelable: true });
    Object.assign(this, { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: 0, clientY: 0, pressure: .5, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }, props);
  }
}
const nativeBlock = (id, flavour, version, children = []) => new Y.Map([["sys:id", id], ["sys:flavour", flavour], ["sys:version", version], ["sys:children", Y.Array.from(children)]]);
function fixture(kind = "rectangle", { zoom = 1, origin = [0, 0], readonly = false } = {}) {
  const doc = new Y.Doc(), blocks = doc.getMap("blocks"), elements = new Y.Map();
  doc.transact(() => {
    blocks.set("page", nativeBlock("page", "affine:page", 2, ["surface", "note"])); blocks.get("page").set("prop:title", new Y.Text());
    blocks.set("surface", nativeBlock("surface", "affine:surface", 5)); blocks.get("surface").set("prop:elements", new Y.Map([["type", NOTES_NATIVE_BOX_TYPE], ["value", elements]]));
    blocks.set("note", nativeBlock("note", "affine:note", 1, ["paragraph"])); blocks.get("note").set("prop:xywh", "[32,32,480,160]");
    blocks.set("paragraph", nativeBlock("paragraph", "affine:paragraph", 1)); blocks.get("paragraph").set("prop:type", "text"); blocks.get("paragraph").set("prop:text", new Y.Text("Retained text"));
  });
  const history = new Y.UndoManager(blocks, { trackedOrigins: new Set([doc.clientID]) });
  const before = Y.encodeStateAsUpdate(doc), changes = [], selected = [], transitions = [], overlays = new Set(), viewportSubscribers = new Set();
  doc.on("update", update => changes.push(update));
  const page = new EventTarget(), root = new EventTarget(); root.defaultView = page;
  const host = { ownerDocument: root };
  let current, sequence = 0, propsReads = 0, captures = 0;
  const style = kind === "line" || kind === "arrow"
    ? { stroke: "rgba(59,130,246,0.7)", strokeWidth: 6, strokeStyle: "dash", frontEndpointStyle: "None", rearEndpointStyle: kind === "arrow" ? "Triangle" : "None" }
    : { strokeColor: "rgba(59,130,246,0.7)", strokeWidth: 6, strokeStyle: "dash", fillColor: "rgba(80,108,90,0.35)", filled: true };
  const store = { readonly, captureSync() { captures++; history.stopCapturing(); } };
  const surface = {
    localElementModels: new Set(),
    addElement(input) {
      const props = clampNotesSurfaceProps(input.type, input, origin), id = `primitive-${++sequence}`;
      doc.transact(() => { elements.set(id, new Y.Map([["id", id], ...Object.entries(props)])); }, doc.clientID);
      return id;
    },
  };
  const renderer = {
    addOverlay(overlay) { overlays.add(overlay); overlay.setRenderer(renderer); },
    removeOverlay(overlay) { overlays.delete(overlay); overlay.setRenderer(null); },
    refresh() {},
  };
  const rendered = [];
  const gfx = {
    doc: store, surface, surfaceComponent: { renderer }, cursor$: { value: "default" },
    std: { host, getOptional: () => (model, _ctx, matrix) => rendered.push({ type: model.type, xywh: model.xywh, source: model.source && structuredClone(model.source), target: model.target && structuredClone(model.target), strokeWidth: model.strokeWidth, strokeColor: model.strokeColor, stroke: model.stroke, fillColor: model.fillColor, frontEndpointStyle: model.frontEndpointStyle, rearEndpointStyle: model.rearEndpointStyle, matrix }) },
    viewport: { zoom, origin, toModelCoord: (x, y) => [x / gfx.viewport.zoom, y / gfx.viewport.zoom], viewportBounds: { x: 0, y: 0, w: 2000, h: 2000 }, viewportUpdated: { subscribe(fn) { viewportSubscribers.add(fn); return { unsubscribe: () => viewportSubscribers.delete(fn) }; } } },
    tool: { currentTool$: { peek: () => current }, setTool(Tool) { current?.deactivate?.(); current = { toolName: Tool.toolName }; transitions.push(Tool.toolName); } },
    selection: { set(value) { selected.push(value); } },
  };
  const tool = new NotesShapeCreationTool(gfx); current = tool;
  tool.activatedOption = { kind, getProps: () => { propsReads++; return style; } }; tool.mounted(); tool.activate();
  const point = (type, x, y, props = {}) => new PointerEventState({ event: new Pointer(type, { clientX: x * gfx.viewport.zoom, clientY: y * gfx.viewport.zoom, ...props }), rect: { left: 0, top: 0 }, startX: -Infinity, startY: -Infinity, last: null });
  const start = (x, y) => { const event = point("pointerdown", x, y); tool.pointerDown(event); tool.dragStart(event); };
  const move = (x, y, props) => tool.dragMove(point("pointermove", x, y, props));
  const end = (x, y, props) => tool.dragEnd(point("pointerup", x, y, props));
  const exportDocument = () => {
    const canonical = new Y.Doc();
    try {
      Y.applyUpdate(canonical, Y.encodeStateAsUpdate(doc));
      return serializeNotesDocument({ type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: "0.22.4", update: Buffer.from(Y.encodeStateAsUpdate(canonical)).toString("base64"), summary: notesBlockSnapshotSummary(canonical.getMap("blocks").toJSON()) });
    } finally { canonical.destroy(); }
  };
  return {
    tool, gfx, doc, blocks, elements, history, before, changes, selected, transitions, overlays, style, root, page, point, start, move, end,
    get propsReads() { return propsReads; }, get captures() { return captures; },
    render() { for (const overlay of overlays) overlay.render({ getTransform: () => ({ translate: (x, y) => [x, y] }) }, {}); return rendered.at(-1); },
    exportDocument,
    dispose() { tool.unmounted(); history.destroy(); doc.destroy(); },
  };
}

function unchanged(f) {
  assert.deepEqual(Y.encodeStateAsUpdate(f.doc), f.before);
  assert.equal(f.history.undoStack.length, 0); assert.equal(f.changes.length, 0); assert.equal(f.captures, 0);
  assert.equal(f.gfx.surface.localElementModels.size, 0);
}

test("arming, hovering and clicking any primitive leaves native bytes and history untouched", () => {
  for (const kind of ["rectangle", "ellipse", "line", "arrow"]) {
    const f = fixture(kind); try {
      f.tool.pointerMove(f.point("pointermove", 300, 400));
      const event = f.point("pointerdown", 300, 400); f.tool.pointerDown(event); f.tool.click(f.point("pointerup", 300, 400));
      unchanged(f); assert.equal(f.overlays.size, 0); assert.equal(f.elements.size, 0); assert.deepEqual(f.transitions, []);
    } finally { f.dispose(); }
  }
});

test("all four drag directions preserve exact outer bounds, captured style and free endpoints at supported zooms", () => {
  for (const kind of ["rectangle", "ellipse", "line", "arrow"]) for (const zoom of [.1, .5, 1, 4]) for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const f = fixture(kind, { zoom }), start = [400, 500], end = [400 + sx * 160, 500 + sy * 120]; try {
      f.start(...start); f.move(...end); unchanged(f); assert.equal(f.overlays.size, 1);
      const preview = f.render(), expected = [Math.min(start[0], end[0]), Math.min(start[1], end[1]), 160, 120];
      assert.deepEqual(JSON.parse(preview.xywh), expected); assert.equal(preview.strokeWidth, 6);
      f.style.strokeWidth = 12; f.end(...end);
      assert.equal(f.propsReads, 1); assert.equal(f.elements.size, 1); assert.equal(f.overlays.size, 0); assert.equal(f.history.undoStack.length, 1);
      const element = [...f.elements.values()][0].toJSON(); assert.deepEqual(JSON.parse(element.xywh), expected); assert.equal(element.strokeWidth, preview.strokeWidth);
      assert.deepEqual(f.transitions, ["default"]); assert.deepEqual(f.selected, [{ elements: [element.id], editing: false }]);
      if (kind === "line" || kind === "arrow") {
        assert.deepEqual(element.source, { position: start }); assert.deepEqual(element.target, { position: end });
        assert.equal(element.mode, 0); assert.equal(element.rearEndpointStyle, preview.rearEndpointStyle);
      } else assert.equal(element.shapeType, kind === "ellipse" ? "ellipse" : "rect");
    } finally { f.dispose(); }
  }
});

test("final release uses its coordinates and one native edit survives Undo, Redo and safe export", () => {
  for (const kind of ["rectangle", "ellipse", "line", "arrow"]) {
    const f = fixture(kind); try {
      f.start(100, 150); f.move(220, 260); unchanged(f); f.end(260, 290);
      const element = [...f.elements.values()][0].toJSON(); assert.deepEqual(JSON.parse(element.xywh), [100, 150, 160, 140]);
      assert.equal(f.history.undoStack.length, 1); assert.equal(f.captures, 2);
      const snapshot = f.exportDocument(); assert.equal(assertSafeNotesDocumentJsonString(snapshot).ok, true); validateNativeDocument(f.doc);
      const reloaded = new Y.Doc(); try {
        Y.applyUpdate(reloaded, Buffer.from(JSON.parse(snapshot).update, "base64")); validateNativeDocument(reloaded);
        assert.deepEqual(reloaded.getMap("blocks").toJSON(), f.blocks.toJSON());
      } finally { reloaded.destroy(); }
      f.history.undo(); assert.equal(f.elements.size, 0); assert.equal(f.history.redoStack.length, 1);
      f.history.redo(); assert.deepEqual([...f.elements.values()][0].toJSON(), element);
      assert.equal(f.blocks.get("paragraph").get("prop:text").toString(), "Retained text");
    } finally { f.dispose(); }
  }
});

test("Escape, owned pointercancel, blur, tool change, extra touch and session hide never retain draft structs", () => {
  for (const cancel of ["escape", "pointercancel", "blur", "switch", "touch", "hide"]) {
    const f = fixture("arrow"); try {
      f.start(100, 150); f.move(220, 280); assert.equal(f.overlays.size, 1); unchanged(f);
      if (cancel === "escape") { const event = new Event("keydown", { cancelable: true }); event.key = "Escape"; f.page.dispatchEvent(event); assert.equal(event.defaultPrevented, true); }
      else if (cancel === "pointercancel") f.page.dispatchEvent(new Pointer("pointercancel"));
      else if (cancel === "blur") f.page.dispatchEvent(new Event("blur"));
      else if (cancel === "switch") f.tool.deactivate();
      else if (cancel === "touch") f.page.dispatchEvent(new Pointer("pointerdown", { pointerId: 2, pointerType: "touch", isPrimary: false }));
      else cancelNotesShapeCreation(f.gfx);
      // Compatibility relays a pointerup; cancelled dragStart must not revive it.
      f.tool.dragStart(f.point("pointerdown", 100, 150)); f.end(220, 280);
      unchanged(f); assert.equal(f.overlays.size, 0); assert.equal(f.elements.size, 0); assert.equal(f.selected.length, 0);
      assert.equal(assertSafeNotesDocumentJsonString(f.exportDocument()).ok, true);
    } finally { f.dispose(); }
  }
});

test("foreign pointer ends and cancellation do not own the active draft", () => {
  const f = fixture("line"); try {
    f.start(100, 150); f.move(220, 280);
    f.end(500, 500, { pointerId: 2 }); f.page.dispatchEvent(new Pointer("pointercancel", { pointerId: 2 })); cancelNotesShapeCreation(f.gfx, 2);
    assert.equal(f.overlays.size, 1); unchanged(f); f.end(220, 280); assert.equal(f.elements.size, 1);
  } finally { f.dispose(); }
});

test("tiny screen drags, unpaintable thick boundaries and read-only gestures remain byte-identical", () => {
  for (const kind of ["rectangle", "ellipse", "line", "arrow"]) for (const zoom of [.1, 1, 4]) {
    const f = fixture(kind, { zoom }); try { f.start(100, 150); f.move(100 + 1 / zoom, 150 + 1 / zoom); f.end(100 + 1 / zoom, 150 + 1 / zoom); unchanged(f); assert.equal(f.overlays.size, 0); } finally { f.dispose(); }
    const readonly = fixture(kind, { readonly: true }); try { readonly.start(100, 150); readonly.move(260, 290); readonly.end(260, 290); unchanged(readonly); assert.equal(readonly.propsReads, 0); } finally { readonly.dispose(); }
  }
  const thick = fixture("ellipse"); try { thick.style.strokeWidth = 64; thick.start(100, 150); thick.move(140, 190); thick.end(140, 190); unchanged(thick); } finally { thick.dispose(); }
});

test("draft and committed geometry honor the existing native origin without attaching to nearby content", () => {
  for (const origin of [[0, 0], [-832, -332]]) for (const kind of ["rectangle", "arrow"]) {
    const f = fixture(kind, { origin }); try {
      f.start(origin[0] - 40, origin[1] - 20); f.move(origin[0] + 150, origin[1] + 120);
      const preview = f.render(); assert.deepEqual(JSON.parse(preview.xywh), [origin[0], origin[1], 150, 120]); unchanged(f);
      f.end(origin[0] + 150, origin[1] + 120); const element = [...f.elements.values()][0].toJSON(); assert.equal(element.xywh, preview.xywh);
      if (kind === "arrow") { assert.deepEqual(element.source, { position: origin }); assert.equal(element.source.id, undefined); assert.equal(element.target.id, undefined); }
    } finally { f.dispose(); }
  }
});
