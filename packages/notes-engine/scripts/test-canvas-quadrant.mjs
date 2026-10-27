import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as Y from "yjs";

const data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const canvasURL=data(compile(await readFile(new URL("../src/canvas-session.ts",import.meta.url),"utf8")));
const load=async name=>import(data(compile(await readFile(new URL(`../src/${name}.ts`,import.meta.url),"utf8")).replace('"./canvas-session"',JSON.stringify(canvasURL))));
const {installNotesViewportBoundary}=await load("viewport-boundary");
const {clampNotesMove,clampNotesResizeScale,clampNotesSurfaceProps,notesRotationAllowed,notesVisualBounds}=await load("quadrant-geometry");
const require=createRequire(import.meta.url);
const installed=entry=>pathToFileURL(require.resolve(entry).replace("/src/","/dist/").replace(/\.ts$/,".js"));
const viewportSource=(await readFile(new URL("./gfx/viewport.js",installed("@blocksuite/std")),"utf8"))
  .replace("'@blocksuite/global/gfx'",JSON.stringify(installed("@blocksuite/global/gfx").href))
  .replace("'lodash-es/debounce'",JSON.stringify(pathToFileURL(require.resolve("lodash-es/debounce.js")).href))
  .replace("'rxjs'",JSON.stringify(import.meta.resolve("rxjs")));
const {Viewport}=await import(data(viewportSource));
const storeSource=await readFile(new URL("./model/store/store.js",installed("@blocksuite/store")),"utf8");
const storeAST=ts.createSourceFile("native-store.js",storeSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const nativeTransactions=new Map();
function findTransactionMethods(node) {
  if(ts.isMethodDeclaration(node)&&["transact","withoutTransact"].includes(node.name?.getText(storeAST)))nativeTransactions.set(node.name.getText(storeAST),node.getText(storeAST));
  ts.forEachChild(node,findTransactionMethods);
}
findTransactionMethods(storeAST);
assert.equal(nativeTransactions.size,2,"Pinned public transaction methods must be present");
const NativeTransactions=new Function(`return class {
  constructor(doc){this._doc={spaceDoc:doc};this.spaceDoc=doc;this._shouldTransact=true;}
  ${[...nativeTransactions.values()].join("\n")}
}`)();

function fixture(origin=[0,0]) {
  const observations=[],frames=new Map();let frameId=0,rect={left:120,top:90,width:340,height:600};
  globalThis.ResizeObserver=class {constructor(callback){this.callback=callback;observations.push(this);}observe(){}unobserve(){}disconnect(){this.disconnected=true;}};
  globalThis.requestAnimationFrame=callback=>{frames.set(++frameId,callback);return frameId;};
  globalThis.cancelAnimationFrame=id=>frames.delete(id);
  const host={getBoundingClientRect:()=>({...rect}),get offsetWidth(){return rect.width;}};
  const viewport=new Viewport();viewport.setShellElement(host);
  const restore=installNotesViewportBoundary(viewport,()=>origin);
  viewport.setViewport(1,[170,300],false);
  const views=[];const subscription=viewport.viewportUpdated.subscribe(view=>views.push({...view,center:[...view.center],left:viewport.viewportX,top:viewport.viewportY}));
  return {viewport,views,frames,
    resize(width,height){rect={...rect,width,height};for(const observer of observations)if(!observer.disconnected)observer.callback();viewport.setViewport(viewport.zoom,[viewport.centerX,viewport.centerY],false,true);},
    animate(){let count=0;while(frames.size){assert.ok(++count<100,"Bounded animation must converge");const [id,callback]=frames.entries().next().value;frames.delete(id);callback();}},
    dispose(){subscription.unsubscribe();restore();viewport.dispose();}};
}

test("native wheel anchors, pan, fit and zoom publish only bounded camera positions",()=>{
  const f=fixture();try{
    const {viewport:v}=f;
    v.applyDeltaCenter(-10000,-10000);
    v.setZoom(.1,{x:0,y:0},true);
    v.setViewport(4,[-200,-500],false);
    const bound={x:-500,y:-500,w:900,h:2000};
    const fit=v.getFitToScreenData(bound,[32,32,32,32],4,0);
    v.setViewport(fit.zoom,[fit.centerX,fit.centerY],false);
    for(const view of f.views){assert.ok(view.left>=-1e-8);assert.ok(view.top>=-1e-8);assert.ok(view.zoom>=.1&&view.zoom<=4);}
    assert.ok(f.views.length<20,"No subscription correction loop is needed");
  }finally{f.dispose();}
});

test("native bounded smooth targets converge, including unreachable negative targets",()=>{
  const f=fixture();try{
    f.viewport.smoothTranslate(-9000,-8000);f.animate();
    assert.equal(f.viewport.viewportX,0);assert.equal(f.viewport.viewportY,0);
    f.viewport.smoothZoom(.001,{x:0,y:0});f.animate();assert.equal(f.viewport.zoom,.1);
    f.viewport.smoothZoom(8);f.animate();assert.equal(f.viewport.zoom,4);
    for(const view of f.views){assert.ok(view.left>=-1e-8);assert.ok(view.top>=-1e-8);}
  }finally{f.dispose();}
});

test("bounded animations stop when resizing or manual navigation interrupts them",()=>{
  const f=fixture();try{
    f.viewport.smoothTranslate(-9000,-8000);f.resize(1200,800);f.animate();
    assert.ok(f.viewport.viewportX>=0&&f.viewport.viewportY>=0);
    f.viewport.smoothZoom(4);f.viewport.setViewport(1,[1000,1000],false);f.animate();
    assert.equal(f.viewport.zoom,1);assert.equal(f.viewport.centerX,1000);assert.equal(f.frames.size,0);
  }finally{f.dispose();}
});

test("native resize and a restored legacy camera respect the stable display origin",()=>{
  const origin=[-832,-332],f=fixture(origin);try{
    f.viewport.setViewport(1,[-662,-32],false);f.resize(1200,800);
    assert.ok(f.viewport.viewportX>=origin[0]);assert.ok(f.viewport.viewportY>=origin[1]);
    f.viewport.setViewport(2,[-10000,-10000],false);
    assert.equal(f.viewport.viewportX,origin[0]);assert.equal(f.viewport.viewportY,origin[1]);
    f.resize(340,600);
    assert.ok(f.viewport.viewportX>=origin[0]);assert.ok(f.viewport.viewportY>=origin[1]);
  }finally{f.dispose();}
});

test("pinned public withoutTransact persists an anchor without a metadata-only undo item",()=>{
  const doc=new Y.Doc(),root=doc.getMap("page"),store=new NativeTransactions(doc);
  const history=new Y.UndoManager(root,{trackedOrigins:new Set([doc.clientID])});
  try {
    store.transact(()=>root.set("content","edited"));
    store.withoutTransact(()=>store.transact(()=>root.set("prop:canvasOrigin",Y.Array.from([-832,-332]))));
    assert.equal(history.undoStack.length,1);history.undo();
    assert.equal(root.has("content"),false);assert.deepEqual(root.get("prop:canvasOrigin").toArray(),[-832,-332]);
    history.redo();assert.equal(root.get("content"),"edited");
    const reloaded=new Y.Doc();try{
      Y.applyUpdate(reloaded,Y.encodeStateAsUpdate(doc));
      assert.deepEqual(reloaded.getMap("page").get("prop:canvasOrigin").toArray(),[-832,-332]);
    }finally{reloaded.destroy();}
  }finally{history.destroy();doc.destroy();}
});

test("group movement clamps one delta and retains the objects' arrangement",()=>{
  const bounds=[[32,48,200,100],[400,300,160,200]],before=structuredClone(bounds);
  assert.deepEqual(clampNotesMove(bounds,-1000,-1000),{dx:-32,dy:-48});
  assert.deepEqual(clampNotesMove(bounds,900,800),{dx:900,dy:800});assert.deepEqual(bounds,before);
  assert.deepEqual(clampNotesMove([[-800,-300,200,100]],-900,-900,[-832,-332]),{dx:-32,dy:-32});
});

test("native creation geometry, free connector endpoints and pressured ink stay in the quadrant",()=>{
  const shape={xywh:"[-500,-200,120,80]",rotate:45,color:"#abcdef"};
  const bounded=clampNotesSurfaceProps("shape",shape),visual=notesVisualBounds(JSON.parse(bounded.xywh),45);
  assert.ok(visual[0]>=-1e-8&&visual[1]>=-1e-8);assert.equal(shape.xywh,"[-500,-200,120,80]");assert.equal(bounded.color,"#abcdef");
  const ink=clampNotesSurfaceProps("brush",{points:[[-200,-300,.25],[50,40,.8]],lineWidth:12});
  assert.deepEqual(ink.points,[[6,6,.25],[50,40,.8]]);
  const connector=clampNotesSurfaceProps("connector",{source:{position:[-80,-20]},target:{id:"existing-shape",position:[.5,1]}});
  assert.deepEqual(connector.source,{position:[0,0]});assert.deepEqual(connector.target,{id:"existing-shape",position:[.5,1]});
});

test("increasing edge ink width translates its native derived bound without rewriting pressure points",()=>{
  for(const type of ["brush","highlighter"]) {
    const previous={x:0,y:0,w:102,h:22,lineWidth:2,rotate:0,points:[[1,1,.2],[101,21,.9]]};
    const before=structuredClone(previous),next=clampNotesSurfaceProps(type,{color:"#abcdef",lineWidth:32},[0,0],previous);
    assert.deepEqual(JSON.parse(next.xywh),[0,0,132,52]);assert.equal(next.lineWidth,32);
    assert.deepEqual(Object.keys(next),["color","lineWidth","xywh"]);assert.equal(next.points,undefined);assert.deepEqual(previous,before);
  }
});

test("resize clips expansion at the opposite handle anchor and allows right/down growth",()=>{
  const bounds={x:32,y:48,w:200,h:100};
  const left=clampNotesResizeScale(bounds,{x:-1,y:-1},{scaleX:4,scaleY:4});
  assert.ok(bounds.x+bounds.w-bounds.w*left.scaleX>=-1e-8);
  assert.ok(bounds.y+bounds.h-bounds.h*left.scaleY>=-1e-8);
  const right=clampNotesResizeScale(bounds,{x:1,y:1},{scaleX:4,scaleY:4});
  assert.deepEqual(right,{scaleX:4,scaleY:4});
  const rotated=clampNotesResizeScale({x:150,y:150,w:200,h:100,rotate:45},{x:-1,y:-1},{scaleX:5,scaleY:5});
  assert.ok(rotated.scaleX>1&&rotated.scaleX<5);assert.equal(rotated.scaleX,rotated.scaleY);
  const flip=clampNotesResizeScale(bounds,{x:1,y:1},{scaleX:-2,scaleY:1});assert.ok(flip.scaleX>0);
});

test("single and grouped native rotation proposals stay inside the quadrant before mutation",()=>{
  const edge=[{bounds:[0,0,200,100],rotate:0}],before=structuredClone(edge);
  assert.equal(notesRotationAllowed(edge,[200,50],[150,100],false),false);
  assert.equal(notesRotationAllowed(edge,[200,50],[200,50],false),true);
  const clear=[{bounds:[300,300,200,100],rotate:0}];
  assert.equal(notesRotationAllowed(clear,[500,350],[450,400],true),true);
  const group=[{bounds:[0,0,200,100],rotate:0},{bounds:[300,0,100,100],rotate:0}];
  assert.equal(notesRotationAllowed(group,[400,50],[200,250],false),false);
  assert.equal(notesRotationAllowed(group,[400,50],[400,50],false),true);
  assert.deepEqual(edge,before);
});

test("counterclockwise Shift rotation mirrors the pinned native negative-angle snap",()=>{
  // Native -10 degrees snaps to -30 because its formula uses negative remainder
  // and floor separately; the proposal must be checked at that actual angle.
  const radians=value=>value*Math.PI/180;
  const model=[{bounds:[10,40,200,100],rotate:0}],cx=110,cy=90;
  const start=[cx+100*Math.cos(radians(20)),cy+100*Math.sin(radians(20))];
  const current=[cx+100*Math.cos(radians(10)),cy+100*Math.sin(radians(10))];
  assert.equal(notesRotationAllowed(model,start,current,true),false);
  assert.equal(notesRotationAllowed(model,start,current,false),true);
});
