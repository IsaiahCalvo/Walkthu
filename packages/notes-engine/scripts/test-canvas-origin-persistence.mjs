import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";
import * as Y from "yjs";

const ast=ts.createSourceFile("index.ts",await readFile(new URL("../src/index.ts",import.meta.url),"utf8"),ts.ScriptTarget.Latest,true),declarations=new Map();
function collect(node){if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name))declarations.set(node.name.text,node.initializer);ts.forEachChild(node,collect);}collect(ast);
const extract=name=>ts.transpileModule(`const ${name}=${declarations.get(name).getText(ast)};`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const inputPredicate=ts.transpileModule(ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text === "notesNativeInputChanged").getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;

function fixture({readOnly=false,nativeTool="default",editing=false,selected=true}={}){
  const doc=new Y.Doc(),blocks=doc.getMap("blocks"),page=new Y.Map(),shape=new Y.Map();
  blocks.set("page",page);blocks.set("shape",shape);shape.set("x",-800);
  const before=Y.encodeStateAsUpdate(doc),history=new Y.UndoManager(blocks,{trackedOrigins:new Set([doc.clientID])}),writes=[];
  const entry={changed:false,nativeRevision:0,store:{captureSync:()=>history.stopCapturing()}};
  class PointerEvent {constructor(){this.type="pointerdown";this.isPrimary=true;}}
  class KeyboardEvent {constructor(key){this.type="keydown";this.key=key;}}
  const gfx={selection:{selectedElements:selected ? [shape] : [],editing},tool:{currentToolName$:{peek:()=>nativeTool}}};
  const persistNotesCanvasOrigin=()=>{
    if(page.has("prop:canvasOrigin"))return false;
    // Matches the native Store's withoutTransact contract: metadata is not a
    // user history item. The helper's public Store behavior is tested separately.
    doc.transact(()=>{const origin=new Y.Array();origin.push([-832,-32]);page.set("prop:canvasOrigin",origin);},null);writes.push(true);return true;
  };
  const build=new Function("deps",`
    const {entry,gfx,persistNotesCanvasOrigin,PointerEvent,KeyboardEvent}=deps;
    let disposed=false,active=true,input=false,originArmed=false,focusSequence=0,pendingFocus=null,activePointer=null,saveTimer,inputRevision;
    const options={readOnly:deps.readOnly},std={},getGfx=()=>gfx,state=()=>{},activate=()=>{},flush=()=>{},refreshNotesTextSelection=()=>false,followNativeEnter=()=>{};
    const host={};
    ${inputPredicate}
    ${["armNativeInput","updated","armInput","mark"].map(extract).join("\n")}
    return {updated,arm:armInput,mark,dispose:()=>{disposed=true;if(saveTimer)clearTimeout(saveTimer);}};
  `);
  const api=build({entry,gfx,persistNotesCanvasOrigin,PointerEvent,KeyboardEvent,readOnly});
  doc.on("update",()=>{entry.changed=true;entry.nativeRevision++;api.updated();});
  return {...api,doc,blocks,page,shape,history,before,writes,entry,
    pointer:()=>api.arm(new PointerEvent()),key:key=>api.arm(new KeyboardEvent(key)),
    change:x=>doc.transact(()=>shape.set("x",x),doc.clientID),
    deleteShape:()=>doc.transact(()=>blocks.delete("shape"),doc.clientID),
    dispose(){api.dispose();history.destroy();doc.destroy();}};
}

test("load, readonly, Pan and selection-only input never add origin metadata or change native bytes",()=>{
  for(const options of [{},{nativeTool:"pan"},{readOnly:true}]){const f=fixture(options);try{
    f.pointer();f.key("ArrowRight");assert.equal(f.page.has("prop:canvasOrigin"),false);assert.deepEqual(f.writes,[]);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),f.before);
  }finally{f.dispose();}}
});

test("arming selection against old dirty state does not masquerade as a new native edit",()=>{
  const f=fixture();try{
    f.entry.changed=true;f.pointer();assert.equal(f.page.has("prop:canvasOrigin"),false);assert.deepEqual(f.writes,[]);
    f.change(-600);assert.deepEqual(f.page.get("prop:canvasOrigin").toArray(),[-832,-32]);assert.deepEqual(f.writes,[true]);
  }finally{f.dispose();}
});

test("the first keyboard object move persists a native tuple without adding an Undo item",()=>{
  const f=fixture();try{
    f.key("ArrowRight");f.change(-799);f.history.stopCapturing();
    assert.ok(f.page.get("prop:canvasOrigin") instanceof Y.Array);assert.deepEqual(f.page.get("prop:canvasOrigin").toArray(),[-832,-32]);assert.equal(f.history.undoStack.length,1);
    f.mark(false);f.history.undo();assert.equal(f.shape.get("x"),-800);assert.deepEqual(f.page.get("prop:canvasOrigin").toArray(),[-832,-32]);
    f.mark(false);f.history.redo();assert.equal(f.shape.get("x"),-799);assert.deepEqual(f.page.get("prop:canvasOrigin").toArray(),[-832,-32]);assert.equal(f.writes.length,1);
  }finally{f.dispose();}
});

test("caret navigation and Pan stay unarmed even when an unrelated native update arrives",()=>{
  for(const options of [{editing:true},{nativeTool:"pan",selected:false}]){const f=fixture(options);try{
    if(options.editing)f.key("ArrowRight");else f.pointer();f.change(-799);assert.equal(f.page.has("prop:canvasOrigin"),false);assert.deepEqual(f.writes,[]);
  }finally{f.dispose();}}
});

test("deleting a legacy extreme object keeps the persisted corner in the saved snapshot",()=>{
  const f=fixture();try{
    f.mark();f.deleteShape();f.history.stopCapturing();assert.equal(f.history.undoStack.length,1);
    const restored=new Y.Doc();try{Y.applyUpdate(restored,Y.encodeStateAsUpdate(f.doc));assert.equal(restored.getMap("blocks").has("shape"),false);assert.deepEqual(restored.getMap("blocks").get("page").get("prop:canvasOrigin").toArray(),[-832,-32]);}finally{restored.destroy();}
    f.mark(false);f.history.undo();assert.equal(f.blocks.has("shape"),true);assert.deepEqual(f.page.get("prop:canvasOrigin").toArray(),[-832,-32]);
  }finally{f.dispose();}
});
