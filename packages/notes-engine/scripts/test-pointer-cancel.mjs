import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as Y from "yjs";

const data = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const require = createRequire(import.meta.url);
const stdEntry = pathToFileURL(require.resolve("@blocksuite/std"));
const exceptions = new URL("../../dist/exceptions/index.js", pathToFileURL(require.resolve("@blocksuite/global/exceptions"))).href;
const base = data((await readFile(new URL("../dist/event/base.js", stdEntry), "utf8")).replace("'@blocksuite/global/exceptions'", JSON.stringify(exceptions)));
const state = data((await readFile(new URL("../dist/event/state/pointer.js", stdEntry), "utf8")).replace("'../base.js'", JSON.stringify(base)));
const sourceState = data((await readFile(new URL("../dist/event/state/source.js", stdEntry), "utf8")).replace("'../base.js'", JSON.stringify(base)));
const nativeSource = await readFile(new URL("../dist/event/control/pointer.js", stdEntry), "utf8");
function section(start, end) {
  const from = nativeSource.indexOf(start), to = nativeSource.indexOf(end, from);
  assert.ok(from >= 0 && to > from, "Pinned native controller source markers must match");
  return nativeSource.slice(from, to);
}
// These controller classes and their native pointer/context states are the
// unchanged installed 0.22.4 release. Only the DOM/dispatcher is a unit fixture.
const controllers = data(`
import { UIEventState, UIEventStateContext } from ${JSON.stringify(base)};
import { PointerEventState } from ${JSON.stringify(state)};
import { EventScopeSourceType, EventSourceState } from ${JSON.stringify(sourceState)};
import { isFarEnough } from ${JSON.stringify(new URL("../dist/event/utils.js", stdEntry).href)};
const IS_IPAD = false;
${section("function createContext(", "\nconst POLL_INTERVAL")}
${section("class PointerControllerBase", "\nclass PointerEventForward")}
${section("class ClickController", "\nclass DragController")}
${section("class DragController", "\nclass DualDragControllerBase")}
export { ClickController, DragController };
`);
const { ClickController, DragController } = await import(controllers);
const output = ts.transpileModule(await readFile(new URL("../src/pointer-cancel.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { installPointerCancelCompatibility } = await import(data(output));

class Pointer extends Event {
  constructor(type, init = {}) {
    const { bubbles, composed, cancelable, ...fields } = init;
    super(type, { bubbles, composed, cancelable });
    Object.assign(this, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 0, clientY: 0, screenX: 0, screenY: 0, button: 0, buttons: 1, pressure: .5, width: 1, height: 1, tiltX: 0, tiltY: 0, twist: 0, tangentialPressure: 0, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }, fields);
  }
  get x() { return this.clientX; }
  get y() { return this.clientY; }
}
function fixture(compatible = true) {
  const root = new EventTarget(); root.defaultView = new EventTarget(); root.defaultView.PointerEvent = Pointer;
  globalThis.document = root;
  const host = new EventTarget(); host.ownerDocument = root; host.isConnected = true;
  host.std = { dnd: { monitor: () => () => {} } };
  const disposals = [], events = [], doc = new Y.Doc(), strokes = doc.getMap("strokes");
  const undo = new Y.UndoManager(strokes);
  let active, sequence = 0, dragging = false;
  const dispatcher = {
    host,
    disposables: {
      add: fn => disposals.push(fn),
      addFromEvent: (target, type, fn) => { target.addEventListener(type, fn); disposals.push(() => target.removeEventListener(type, fn)); },
    },
    run: (name, context) => {
      const pointer = context.get("pointerState");
      events.push({ name, id: pointer.raw.pointerId, target: pointer.raw.target });
      if (name === "dragStart") {
        undo.stopCapturing(); dragging = true;
        active = new Y.Array(); strokes.set(`stroke-${++sequence}`, active);
        active.push([[pointer.x, pointer.y]]);
      } else if (name === "dragMove") active?.push([[pointer.x, pointer.y]]);
      else if (name === "dragEnd") { active = undefined; dragging = false; undo.stopCapturing(); }
    },
  };
  const disposeCompatibility = compatible ? installPointerCancelCompatibility(host) : () => {};
  const rect = () => ({ left: 0, top: 0 });
  new ClickController(dispatcher, rect).listen();
  new DragController(dispatcher, rect).listen();
  return {
    host, root, events, strokes, undo, get dragging() { return dragging; }, disposeCompatibility,
    send: (target, type, id, x = 0, init = {}) => target.dispatchEvent(new Pointer(type, { pointerId: id, clientX: x, ...init })),
    dispose: () => { disposeCompatibility(); disposals.reverse().forEach(fn => fn()); undo.destroy(); doc.destroy(); },
  };
}

test("installed native DragController reproduces the cancelled-stroke bridge without compatibility", () => {
  const f = fixture(false);
  try {
    f.send(f.host, "pointerdown", 2); f.send(f.root, "pointermove", 2, 60); f.send(f.root, "pointercancel", 2, 60);
    assert.equal(f.dragging, true);
    f.send(f.host, "pointerdown", 3, 170); f.send(f.root, "pointermove", 3, 230); f.send(f.root, "pointerup", 3, 230);
    assert.equal(f.events.filter(e => e.name === "dragStart").length, 1);
    assert.equal(f.strokes.size, 1);
    assert.deepEqual(f.strokes.get("stroke-1").toArray(), [[0, 0], [60, 0], [230, 0]]);
  } finally { f.dispose(); }
});

test("leaving a rich-text editable during pen pointerdown cannot end the new native stroke",()=>{
  const f=fixture(),releases=[],editable=new EventTarget();
  f.root.addEventListener("pointerup",event=>releases.push(event.pointerId));
  f.host.addEventListener("pointerdown",()=>{
    // A window capture listener receives the descendant's actual blur target.
    const blur=new Event("blur");Object.defineProperty(blur,"target",{value:editable});
    f.root.defaultView.dispatchEvent(blur);
  });
  try {
    f.send(f.host,"pointerdown",2);assert.deepEqual(releases,[]);
    f.send(f.root,"pointermove",2,60);assert.equal(f.dragging,true);
    f.send(f.root,"pointermove",2,90);f.send(f.root,"pointerup",2,90);
    assert.deepEqual(releases,[2]);assert.equal(f.dragging,false);assert.equal(f.strokes.size,1);
    assert.deepEqual(f.strokes.get("stroke-1").toArray(),[[0,0],[60,0],[90,0]]);
    assert.equal(f.events.some(event=>event.name==="click"),false);
    f.undo.undo();assert.equal(f.strokes.size,0);f.undo.redo();assert.equal(f.strokes.size,1);
  }finally{f.dispose();}
});

test("an actual window blur still ends an owned native pen stroke through document up",()=>{
  const f=fixture(),releases=[];f.root.addEventListener("pointerup",event=>releases.push(event.pointerId));
  try {
    f.send(f.host,"pointerdown",2);f.send(f.root,"pointermove",2,60);
    f.root.defaultView.dispatchEvent(new Event("blur"));
    assert.equal(f.dragging,false);assert.deepEqual(releases,[2]);assert.equal(f.strokes.size,1);
    assert.deepEqual(f.strokes.get("stroke-1").toArray(),[[0,0],[60,0]]);
    f.send(f.root,"pointerup",2,90);assert.equal(f.strokes.size,1);
    assert.equal(f.events.filter(event=>event.name==="dragEnd").length,1);
    assert.equal(f.events.some(event=>event.name==="click"),false);
  }finally{f.dispose();}
});

// Run the installed native resize listener registration/end path unchanged.
// Coordinate math and local model stashing are controlled fixture boundaries.
const resizeSource=await readFile(new URL("../dist/gfx/interactivity/resize/manager.js",stdEntry),"utf8");
const resizeAST=ts.createSourceFile("native-resize.js",resizeSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
let startResize;
function findResize(node) {
  if(ts.isMethodDeclaration(node)&&node.name?.getText(resizeAST)==="startResize")startResize=node.getText(resizeAST);
  ts.forEachChild(node,findResize);
}
findResize(resizeAST);assert.ok(startResize,"Pinned public native startResize must exist");
const NativeResize=new Function(`return class {
  constructor(gfx){this.gfx=gfx;}
  get host(){return this.gfx.std.host;}
  getCoordsTransform(){return {xSign:1,ySign:1,handlePos:[100,100]};}
  getScaleFromDelta(_transform,delta){return {scaleX:1+delta.dx/100,scaleY:1+delta.dy/100,handlePos:[100+delta.dx,100+delta.dy]};}
  getScaleMatrix(scale){return {...scale,scaleM:{}};}
  resizeSingle(original,model,_locked,_transform,scale,update){update({scaleX:scale.scaleX,scaleY:scale.scaleY,data:[{model,originalBound:original,newBound:{w:original.w*scale.scaleX,h:original.h*scale.scaleY}}]});}
  ${startResize}
}`)();

function resizeFixture({readOnly=false,capturable=true}={}) {
  const root=new EventTarget(),page=new EventTarget();page.PointerEvent=Pointer;root.defaultView=page;
  const outer=new EventTarget(),native=new EventTarget();outer.ownerDocument=root;outer.isConnected=true;native.isConnected=true;
  const captures=new Set(),captureCalls=[],hostUps=[];
  native.setPointerCapture=id=>{if(!capturable)throw new Error("Pointer already ended");captures.add(id);captureCalls.push(id);};
  native.hasPointerCapture=id=>captures.has(id);native.releasePointerCapture=id=>captures.delete(id);
  native.addEventListener("pointerup",event=>hostUps.push(event.pointerId));
  const doc=new Y.Doc(),shapes=doc.getMap("shapes"),history=new Y.UndoManager(shapes,{trackedOrigins:new Set([doc.clientID])});
  const gfx={std:{host:native},viewport:{toModelCoordFromClientCoord:point=>point}},controller=new NativeResize(gfx);
  let active=false,pending=100,ends=0,updates=0,sequence=0;
  const stop=installPointerCancelCompatibility(outer,{canRun:()=>!readOnly,getNativeHost:()=>native,hasNativeInteraction:()=>active});
  const start=id=>{
    const event=new Pointer("pointerdown",{pointerId:id,clientX:100,clientY:100});outer.dispatchEvent(event);
    if(readOnly)return;
    const name=`shape-${++sequence}`,model={x:0,y:0,w:100,h:100,rotate:0};
    controller.startResize({elements:[model],handle:"bottom-right",lockRatio:false,event,
      onResizeStart:()=>{active=true;pending=100;history.stopCapturing();},
      onResizeMove:scale=>scale,
      onResizeUpdate:payload=>{updates++;pending=payload.data[0].newBound.w;},
      onResizeEnd:()=>{active=false;ends++;doc.transact(()=>shapes.set(name,pending),doc.clientID);history.stopCapturing();},
    });
  };
  const send=(target,type,id,x=150)=>target.dispatchEvent(new Pointer(type,{pointerId:id,clientX:x,clientY:150}));
  const capturedUp=id=>{
    const event=new Pointer("pointerup",{pointerId:id,clientX:150,clientY:150});
    event.composedPath=()=>[native,outer,root];root.dispatchEvent(event);native.dispatchEvent(event);
  };
  const lost=id=>{
    const event=new Pointer("lostpointercapture",{pointerId:id,clientX:150,clientY:150});
    Object.defineProperty(event,"target",{value:native});captures.delete(id);root.dispatchEvent(event);
  };
  return {root,page,outer,native,captures,captureCalls,hostUps,shapes,history,doc,start,send,capturedUp,lost,stop,
    get active(){return active;},get ends(){return ends;},get updates(){return updates;},
    dispose(){stop();history.destroy();doc.destroy();}};
}

test("owned outside release ends the unchanged native resize and separates its next gesture/undo",async()=>{
  const f=resizeFixture();try{
    f.start(2);await Promise.resolve();assert.deepEqual(f.captureCalls,[2]);
    f.send(f.native,"pointermove",2,150);f.send(f.root,"pointerup",2,180);
    assert.equal(f.active,false);assert.equal(f.ends,1);assert.deepEqual(f.hostUps,[2]);assert.equal(f.captures.size,0);
    const updates=f.updates;f.send(f.native,"pointermove",2,190);assert.equal(f.updates,updates);
    f.start(3);await Promise.resolve();f.send(f.native,"pointermove",3,180);f.send(f.root,"pointerup",3,200);
    assert.equal(f.ends,2);assert.deepEqual([...f.shapes.values()],[150,180]);assert.equal(f.history.undoStack.length,2);
    f.history.undo();assert.deepEqual([...f.shapes.values()],[150]);f.history.redo();assert.deepEqual([...f.shapes.values()],[150,180]);
  }finally{f.dispose();}
});

test("a real captured release stays on the normal native end path without a duplicate host up",async()=>{
  const f=resizeFixture();try{
    f.start(2);await Promise.resolve();f.send(f.native,"pointermove",2);f.capturedUp(2);
    assert.equal(f.ends,1);assert.deepEqual(f.hostUps,[2]);
    f.lost(2);f.send(f.root,"pointercancel",2);assert.equal(f.ends,1);assert.deepEqual(f.hostUps,[2]);
  }finally{f.dispose();}
});

test("owned cancellation, capture loss, blur and failed capture all reach the native resize end",async()=>{
  for(const end of ["pointercancel","lost","blur","outside-without-capture"]) {
    const f=resizeFixture({capturable:end!=="outside-without-capture"});try{
      f.start(2);await Promise.resolve();f.send(f.native,"pointermove",2);
      if(end==="lost")f.lost(2);else if(end==="blur")f.page.dispatchEvent(new Event("blur"));else f.send(f.root,end==="pointercancel"?end:"pointerup",2);
      assert.equal(f.ends,1,end);assert.equal(f.active,false,end);assert.deepEqual(f.hostUps,[2],end);assert.equal(f.history.undoStack.length,1,end);
      const updates=f.updates;f.send(f.native,"pointermove",2,190);assert.equal(f.updates,updates,end);
    }finally{f.dispose();}
  }
});

test("unowned, readonly and disposed pointers never synthesize a native resize end",async()=>{
  const f=resizeFixture();try{
    f.start(2);await Promise.resolve();f.send(f.root,"pointerup",99);f.send(f.root,"pointercancel",99);f.lost(99);
    assert.equal(f.ends,0);assert.deepEqual(f.hostUps,[]);
    f.stop();assert.equal(f.captures.size,0);f.send(f.root,"pointercancel",2);f.page.dispatchEvent(new Event("blur"));
    assert.equal(f.ends,0);assert.deepEqual(f.hostUps,[]);assert.equal(f.shapes.size,0);
  }finally{f.dispose();}
  const readonly=resizeFixture({readOnly:true});try{
    const before=Y.encodeStateAsUpdate(readonly.doc);readonly.start(2);await Promise.resolve();
    readonly.send(readonly.root,"pointerup",2);readonly.send(readonly.root,"pointercancel",2);readonly.page.dispatchEvent(new Event("blur"));
    assert.deepEqual(readonly.captureCalls,[]);assert.deepEqual(readonly.hostUps,[]);assert.deepEqual(Y.encodeStateAsUpdate(readonly.doc),before);
  }finally{readonly.dispose();}
});
test("owned cancel ends the real native controller and separates the next stroke and Y.Doc Undo", () => {
  const f = fixture();
  try {
    f.send(f.host, "pointerdown", 2); f.send(f.root, "pointermove", 2, 60); f.send(f.root, "pointercancel", 2, 60);
    assert.equal(f.dragging, false);
    f.send(f.host, "pointerdown", 3, 170); f.send(f.root, "pointermove", 3, 230); f.send(f.root, "pointerup", 3, 230);
    assert.deepEqual(f.events.filter(e => e.name === "dragStart" || e.name === "dragEnd").map(({ name, id }) => [name, id]), [["dragStart", 2], ["dragEnd", 2], ["dragStart", 3], ["dragEnd", 3]]);
    assert.equal(f.strokes.size, 2);
    assert.deepEqual(f.strokes.get("stroke-1").toArray(), [[0, 0], [60, 0]]);
    assert.deepEqual(f.strokes.get("stroke-2").toArray(), [[170, 0], [230, 0]]);
    f.undo.undo(); assert.deepEqual([...f.strokes.keys()], ["stroke-1"]);
    f.undo.undo(); assert.equal(f.strokes.size, 0);
    f.undo.redo(); f.undo.redo(); assert.equal(f.strokes.size, 2);
    assert.equal(f.events.some(e => e.name === "click"), false);
  } finally { f.dispose(); }
});
test("cancel without movement never synthesizes a host click or phantom stroke", () => {
  const f = fixture();
  try {
    f.send(f.host, "pointerdown", 2); f.send(f.root, "pointercancel", 2);
    assert.deepEqual(f.events, []); assert.equal(f.strokes.size, 0);
    f.send(f.host, "pointerdown", 3, 170); f.send(f.root, "pointermove", 3, 230); f.send(f.root, "pointerup", 3, 230);
    assert.equal(f.strokes.size, 1);
  } finally { f.dispose(); }
});
test("unowned IDs, secondary pointers, normal up, and disposal never synthesize a release", () => {
  const f = fixture(); const releases = [];
  f.root.addEventListener("pointerup", event => releases.push(event.pointerId));
  try {
    f.send(f.root, "pointercancel", 99);
    f.send(f.host, "pointerdown", 2, 0, { isPrimary: false }); f.send(f.root, "pointercancel", 2);
    assert.deepEqual(releases, []);
    f.send(f.host, "pointerdown", 3); f.send(f.root, "pointerup", 3); f.send(f.root, "pointercancel", 3);
    assert.deepEqual(releases, [3]);
    f.send(f.host, "pointerdown", 4); f.disposeCompatibility(); f.send(f.root, "pointercancel", 4);
    assert.deepEqual(releases, [3]);
  } finally { f.dispose(); }
});
