import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const installed = entry => pathToFileURL(require.resolve(entry).replace("/src/", "/dist/").replace(/\.ts$/, ".js"));
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const declaration = (source, name) => {
  const ast = ts.createSourceFile("native.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const node = ast.statements.find(node => (ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name?.text === name);
  assert.ok(node, `Pinned ${name} must exist`); return node.getText(ast).replace(/^export\s+/, "");
};
const std = installed("@blocksuite/std");
const UIEventState = new Function(`${declaration(await readFile(new URL("./event/base.js", std), "utf8"), "UIEventState")};return UIEventState;`)();
const PointerEventState = new Function("UIEventState", `${declaration(await readFile(new URL("./event/state/pointer.js", std), "utf8"), "PointerEventState")};return PointerEventState;`)(UIEventState);
const nativeSource = await readFile(new URL("./event/control/pointer.js", std), "utf8");
const PointerControllerBase = new Function(`${declaration(nativeSource, "PointerControllerBase")};return PointerControllerBase;`)();
const isFarEnough = new Function(`${declaration(await readFile(new URL("./event/utils.js", std), "utf8"), "isFarEnough")};return isFarEnough;`)();
const nativeController = (name, document) => new Function("PointerControllerBase", "PointerEventState", "isFarEnough", "createContext", "IS_IPAD", "document", `${declaration(nativeSource, name)};return ${name};`)(PointerControllerBase, PointerEventState, isFarEnough, (_event, state) => ({ get: () => state }), false, document);

const appSource = await readFile(new URL("../src/callout-controls.ts", import.meta.url), "utf8"), ast = ts.createSourceFile("callout-controls.ts", appSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const install = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "installNotesCalloutControls");
const functions = new Map(), callbacks = new Map(); let handlePointerDown;
function visit(node) {
  if (ts.isVariableDeclaration(node) && ["pointer", "hit", "handledClicks", "clickGate"].includes(node.name.getText(ast))) functions.set(node.name.getText(ast), `const ${node.getText(ast)};`);
  if (ts.isCallExpression(node) && ["dragStart", "click", "doubleClick"].some(name => node.arguments[0]?.getText(ast) === JSON.stringify(name)) && node.expression.getText(ast) === "gfx.std.event.add") callbacks.set(node.arguments[0].text, node.arguments[1].getText(ast));
  if (ts.isCallExpression(node) && node.arguments[0]?.getText(ast) === '"pointerdown"' && node.expression.getText(ast) === "button.addEventListener") handlePointerDown = node.arguments[1].getText(ast);
  ts.forEachChild(node, visit);
}
visit(install); assert.equal(functions.size, 4); assert.equal(callbacks.size, 3); assert.ok(handlePointerDown);
const makeConsumer = new Function("deps", `const {gfx,options,notesCalloutFor,isNotesCalloutLeader,begin,update,InteractivityIdentifier,button,handle,editableCallout}=deps;const editable="rich-text,input,textarea,[contenteditable='true']",NOTES_COORDINATE_LIMIT=10_000_000;${compile([...functions.values()].join("\n") + [...callbacks].map(([name, value]) => `\nconst ${name}=${value};`).join("\n") + `\nconst handlePointerDown=${handlePointerDown};`)};return {dragStart,click,doubleClick,gate:clickGate,handlePointerDown};`);
class Pointer extends Event {
  constructor(type, x, y, options = {}) { super(type); Object.assign(this, { clientX: x, clientY: y, x, y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, pressure: .5, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }, options); }
}
function fixture({ point = [230, 225], cameraInvalid = false, cmd = false, tap = false } = {}) {
  const document = new EventTarget(), host = new EventTarget(), cleanup = [], received = [], hits = [], origins = [], defaultClicks = [], consumedEvents = new WeakSet();
  const rect = { left: 30, top: 65, width: 600, height: 400 }, model = { id: "label" }, callout = { note: model, leader: { id: "leader" } };
  host.getBoundingClientRect = () => rect; host.std = { dnd: { monitor: () => () => {} } };
  const gfx = { std: { host, get: () => ({ activeInteraction$: { peek: () => null } }) }, doc: { readonly: false }, selection: { editing: false, set(value) { this.editing = value.editing; this.selectedIds = value.elements; } }, keyboard: { spaceKey$: { peek: () => false } }, tool: { currentToolName$: { peek: () => "default" } }, viewport: { toModelCoord: (x, y) => cameraInvalid ? [Infinity, Infinity] : [-800 + x / 2, -400 + y / 2] }, getElementByPoint(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y), "Consumer sent a native sentinel to the unbounded grid search"); hits.push([x, y]); return model; } };
  const consumer = makeConsumer({ gfx, options: { canEdit: () => true }, notesCalloutFor: (_gfx, hit) => hit === model ? callout : null, isNotesCalloutLeader: () => tap, begin: (...args) => { origins.push({ handle: args[1], point: args[3], raw: args[2] }); return true; }, update: () => {}, InteractivityIdentifier: Symbol("native-interactivity") });
  const dispatcher = { host, disposables: { addFromEvent(target, type, fn) { target.addEventListener(type, fn); cleanup.push(() => target.removeEventListener(type, fn)); }, add(fn) { cleanup.push(fn); } }, run(name, context) { const state = context.get("pointerState"); received.push({ name, state }); if (consumer[name]?.(context)) consumedEvents.add(state.raw); if (["click", "doubleClick"].includes(name) && consumer.gate(state) !== false) defaultClicks.push(name); } };
  if (tap) { const Click = nativeController("ClickController", document); new Click(dispatcher, () => rect).listen(); }
  const Drag = nativeController("DragController", document), native = new Drag(dispatcher, () => rect); native.listen();
  const down = new Pointer("pointerdown", ...point, { ctrlKey: cmd }); host.dispatchEvent(down);
  if (tap) {
    const up = new Pointer("pointerup", ...point); host.dispatchEvent(up);
    // EventTarget has no DOM ancestry: relay exactly when the production
    // consumer leaves the raw up unconsumed, as the native dispatcher does.
    if (!consumedEvents.has(up)) document.dispatchEvent(up);
  }
  document.dispatchEvent(new Pointer("pointermove", point[0] + 20, point[1] + 15, { ctrlKey: cmd, buttons: tap ? 0 : 1 }));
  return { received, hits, origins, down, defaultClicks, selection: gfx.selection, dispose() { document.dispatchEvent(new Pointer("pointerup", point[0] + 20, point[1] + 15)); cleanup.forEach(fn => fn()); } };
}
test("native DragController's original-down sentinel reaches the callout consumer without entering the grid", () => {
  for (const cmd of [false, true]) {
    const f = fixture({ cmd });
    try {
      const start = f.received.find(item => item.name === "dragStart").state;
      assert.deepEqual(start.start, { x: -Infinity, y: -Infinity }); assert.equal(start.raw, f.down);
      assert.deepEqual(f.hits, [[-700, -320]]); assert.deepEqual(f.origins[0].point, [-700, -320]);
      assert.equal(f.origins[0].handle, cmd ? "whole" : "box");
      assert.deepEqual(f.received.find(item => item.name === "dragMove").state.start, { x: 200, y: 160 });
    } finally { f.dispose(); }
  }
});
test("native callout tap gates only the tool click and completes document drag cleanup before released hover", () => {
  const f = fixture({ tap: true });
  try {
    assert.deepEqual(f.selection.selectedIds, ["label"]); assert.equal(f.selection.editing, false);
    assert.deepEqual(f.defaultClicks, []); assert.deepEqual(f.origins, []);
    assert.equal(f.received.filter(item => item.name === "click").length, 1);
    assert.equal(f.received.some(item => item.name === "dragStart" || item.name === "dragMove"), false, "Released hover restarted the native controller's preceding pointer down");
  } finally { f.dispose(); }
});
test("nonfinite or out-of-range callout pointer coordinates never reach native grid search", () => {
  for (const options of [{ point: [100_000_230, 225] }, { cameraInvalid: true }]) {
    const f = fixture(options); try { assert.ok(f.received.some(item => item.name === "dragStart")); assert.deepEqual(f.hits, []); assert.deepEqual(f.origins, []); } finally { f.dispose(); }
  }
});
test("touch target adjustment outside an endpoint's circle preserves a whole-leader gesture while centre touches edit the endpoint", () => {
  const leader = { id: "leader" }, callout = { note: { id: "label" }, leader }, gestures = [];
  const button = { getBoundingClientRect: () => ({ left: 80, top: 80, width: 32, height: 32 }) };
  const gfx = { std: { host: { getBoundingClientRect: () => ({ left: 0, top: 0 }) } }, viewport: { toModelCoord: (x, y) => [x, y] }, keyboard: { spaceKey$: { peek: () => false } }, getElementByPoint: () => leader };
  const consumer = makeConsumer({ gfx, button, handle: "knee", editableCallout: () => callout, begin: (...args) => gestures.push({ handle: args[1], point: args[3], capture: args[4] }) });
  consumer.handlePointerDown(new Pointer("pointerdown", 82, 105, { pointerType: "touch" }));
  consumer.handlePointerDown(new Pointer("pointerdown", 96, 96, { pointerType: "touch" }));
  assert.deepEqual(gestures.map(gesture => gesture.handle), ["whole", "knee"]);
  assert.deepEqual(gestures.map(gesture => gesture.point), [[82, 105], [96, 96]]);
  assert.equal(gestures.every(gesture => gesture.capture === button), true);
});
