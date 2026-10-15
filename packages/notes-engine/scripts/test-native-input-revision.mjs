import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as Y from "yjs";
import ts from "typescript";

const source = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("index.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const compile = text => ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const declarations = new Map(), functions = new Map();
function collect(node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) declarations.set(node.name.text, node.initializer);
  if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node);
  ts.forEachChild(node, collect);
}
collect(ast);
const extract = name => compile(`const ${name}=${declarations.get(name).getText(ast)};`);
const nativeUpdate = functions.get("newEntry").body.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations]).find(node => node.name.getText(ast) === "updated");
const predicate = compile(functions.get("notesNativeInputChanged").getText(ast));
const attachUpdate = new Function("entry", `${compile(`const updated=${nativeUpdate.initializer.getText(ast)};`)};entry.doc.spaceDoc.on('update',updated);return()=>entry.doc.spaceDoc.off('update',updated);`);
class PointerEvent extends Event { constructor() { super("pointerdown"); this.isPrimary = true; this.pointerId = 1; } }
class KeyboardEvent extends Event {}

function fixture() {
  const doc = new Y.Doc(), values = doc.getMap("native"), timers = new Map(); let timerId = 0;
  values.set("noteHeight", 160); values.set("text", "");
  const history = new Y.UndoManager(values, { trackedOrigins: new Set([doc.clientID]) });
  const entry = { doc: { spaceDoc: doc }, changed: false, nativeRevision: 0, cachedSnapshot: "initial", listeners: new Set(), store: { captureSync: () => history.stopCapturing() } };
  const unlisten = attachUpdate(entry);
  // Match the native mount observer: layout changes outside user history before
  // the first input. That revision must not become an empty save on a tap.
  doc.transact(() => values.set("noteHeight", 92), "native-layout");
  const views = [];
  const build = new Function("deps", `
    const {entry,PointerEvent,KeyboardEvent,timers,save,nextTimer}=deps;
    let input=false,inputRevision,disposed=false,active=true,originArmed=false,saveTimer,pendingFocus,focusSequence=0,activePointer;
    const options={readOnly:false,onChange:save},host={},std={},getGfx=()=>({selection:{selectedElements:[],editing:false},tool:{currentToolName$:{peek:()=> 'walkthru-shape'}}});
    const activate=()=>{},state=()=>{},persistNotesCanvasOrigin=()=>{},refreshNotesTextSelection=()=>false,followNativeEnter=()=>{};
    const snapshot=()=>JSON.stringify(entry.doc.spaceDoc.getMap('native').toJSON());
    const setTimeout=callback=>{const id=nextTimer();timers.set(id,callback);return id;},clearTimeout=id=>timers.delete(id);
    ${predicate}
    ${extract("armNativeInput")}
    ${extract("flush")}
    ${extract("updated")}
    ${extract("armInput")}
    ${extract("mark")}
    entry.listeners.add(updated);
    return {arm:()=>armInput(new PointerEvent()),mark,flush,pending:()=>notesNativeInputChanged(input,entry.changed,entry.nativeRevision,inputRevision),dispose:()=>{disposed=true;entry.listeners.delete(updated);}};
  `);
  return {
    entry, doc, history, values,
    view() { const saved = []; const view = build({ entry, PointerEvent, KeyboardEvent, timers, save: value => saved.push(value), nextTimer: () => ++timerId }); view.saved = saved; views.push(view); return view; },
    edit(value) { doc.transact(() => values.set("text", value), doc.clientID); },
    runTimers() { for (const [id, callback] of [...timers]) { timers.delete(id); callback(); } },
    dispose() { views.forEach(view => view.dispose()); unlisten(); history.destroy(); doc.destroy(); },
  };
}

test("first raw pointer and cancelled preview cannot promote startup layout into pending state or a save", () => {
  const f = fixture();
  try {
    const view = f.view(), bytes = Y.encodeStateAsUpdate(f.doc), revision = f.entry.nativeRevision;
    assert.equal(f.entry.changed, true); assert.equal(revision, 1); assert.equal(view.pending(), false);
    view.arm(); view.arm(); f.runTimers(); view.flush();
    assert.equal(view.pending(), false); assert.deepEqual(view.saved, []);
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc), bytes); assert.equal(f.entry.nativeRevision, revision);
    assert.equal(f.entry.changed, true, "An inert view must not clear shared dirty state"); assert.equal(f.history.undoStack.length, 0);
  } finally { f.dispose(); }
});

test("a subsequent real native edit becomes pending and emits its current snapshot once", () => {
  const f = fixture();
  try {
    const view = f.view(); view.arm(); assert.equal(view.pending(), false);
    f.edit("Written after the tap"); assert.equal(view.pending(), true);
    f.runTimers(); assert.equal(view.saved.length, 1); assert.deepEqual(JSON.parse(view.saved[0]), { noteHeight: 92, text: "Written after the tap" });
    assert.equal(view.pending(), false); view.flush(); assert.equal(view.saved.length, 1);
  } finally { f.dispose(); }
});

test("an explicit first mark captures its baseline before mutation and preserves normal saving", () => {
  const f = fixture();
  try {
    const view = f.view(); view.mark(); assert.equal(view.pending(), false);
    f.edit("Toolbar command content"); assert.equal(view.pending(), true); view.flush();
    assert.equal(view.saved.length, 1); assert.equal(JSON.parse(view.saved[0]).text, "Toolbar command content");
  } finally { f.dispose(); }
});

test("a new inert shared view cannot save or erase another view's actual pending edit", () => {
  const f = fixture();
  try {
    const writer = f.view(); writer.mark(); f.edit("Pending writer content");
    assert.equal(writer.pending(), true); const reader = f.view(); reader.arm(); reader.flush();
    assert.equal(reader.pending(), false); assert.deepEqual(reader.saved, []); assert.equal(writer.pending(), true); assert.equal(f.entry.changed, true);
    writer.flush(); assert.equal(writer.saved.length, 1); assert.equal(JSON.parse(writer.saved[0]).text, "Pending writer content"); assert.deepEqual(reader.saved, []);
  } finally { f.dispose(); }
});
