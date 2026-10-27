import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as Y from "yjs";
import { signal } from "@preact/signals-core";

const require=createRequire(import.meta.url),data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const installed=entry=>pathToFileURL(require.resolve(entry).replace("/src/","/dist/").replace(/\.ts$/,".js"));
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const mathURL=installed("@blocksuite/global/gfx").href,{Bound,Point}=await import(mathURL);
const baseURL=data(`export const InteractivityIdentifier=Symbol('native-interactivity');export class GfxPrimitiveElementModel{};export const isGfxGroupCompatibleModel=()=>false;export const MouseButton={PRIMARY:0,MIDDLE:1,SECONDARY:2};export class BaseTool{constructor(gfx){this.gfx=gfx;}get std(){return this.gfx.std;}get doc(){return this.gfx.doc;}get controller(){return this.gfx.tool;}addHook(name,callback){return this.controller.addHook(name,callback);}}`);
const {GfxPrimitiveElementModel}=await import(baseURL);
const nativeViewSource=(await readFile(new URL("./gfx/view/view.js",installed("@blocksuite/std")),"utf8"))
  .replace("'@blocksuite/global/di'",JSON.stringify(installed("@blocksuite/global/di").href))
  .replace("'@blocksuite/global/disposable'",JSON.stringify(installed("@blocksuite/global/disposable").href))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'@blocksuite/global/gfx'",JSON.stringify(mathURL))
  .replace("'../model/surface/element-model.js'",JSON.stringify(baseURL));
const viewURL=data(nativeViewSource),{GfxElementModelView}=await import(viewURL);
const gfxURL=data(`export {InteractivityIdentifier} from ${JSON.stringify(baseURL)};export {GfxElementModelView} from ${JSON.stringify(viewURL)};`);
const connectorURL=data(`export class ConnectorElementModel {}`);
const curveURL=data(`export const notesConnectorEndpoints=model=>model.absolutePath?.length ? [[...model.absolutePath[0]],[...model.absolutePath.at(-1)]] : null;`);
const calloutURL=data(`export const isNotesCalloutLeader=model=>Array.isArray(model?.walkthruCalloutKnee);`);
const nativeDefaultSource=(await readFile(new URL("./tool/default-tool.js",installed("@blocksuite/affine-block-surface")),"utf8"))
  .replace("import { resetNativeSelection } from '@blocksuite/affine-shared/utils';","const resetNativeSelection=()=>{};")
  .replace("'@blocksuite/global/disposable'",JSON.stringify(installed("@blocksuite/global/disposable").href))
  .replace("'@blocksuite/std/gfx'",JSON.stringify(baseURL))
  .replace("'@preact/signals-core'",JSON.stringify(import.meta.resolve("@preact/signals-core")))
  .replace("'./panning-utils.js'",JSON.stringify(new URL("./tool/panning-utils.js",installed("@blocksuite/affine-block-surface")).href));
const defaultURL=data(nativeDefaultSource),{DefaultTool}=await import(defaultURL);
const placementURL=data(compile(await readFile(new URL("../src/placement-tool.ts",import.meta.url),"utf8")).replace('"@blocksuite/std/gfx"',JSON.stringify(baseURL)));
const {NotesPlacementTool}=await import(placementURL);
const nativePanSource=(await readFile(new URL("./tools/pan-tool.js",installed("@blocksuite/affine-gfx-pointer")),"utf8"))
  .replace("import { EdgelessLegacySlotIdentifier } from '@blocksuite/affine-block-surface';","const EdgelessLegacySlotIdentifier=Symbol();")
  .replace("import { on } from '@blocksuite/affine-shared/utils';","const on=(target,name,fn)=>{target.addEventListener(name,fn);return()=>target.removeEventListener(name,fn);};")
  .replace("'@blocksuite/std/gfx'",JSON.stringify(baseURL))
  .replace("'@preact/signals-core'",JSON.stringify(import.meta.resolve("@preact/signals-core")));
const {PanTool}=await import(data(nativePanSource));
const nativeKeyboardSource=await readFile(new URL("./edgeless/edgeless-keyboard.js",installed("@blocksuite/affine-block-root")),"utf8");
const keyboardAST=ts.createSourceFile("native-keyboard.js",nativeKeyboardSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
let spaceMethod;function findSpace(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(keyboardAST)==="_space")spaceMethod=node.getText(keyboardAST);ts.forEachChild(node,findSpace);}findSpace(keyboardAST);
assert.ok(spaceMethod,"Pinned native Space shortcut must exist");const NativeSpace=new Function("PanTool",`return class {${spaceMethod}}`)(PanTool);
const nativeManagerSource=await readFile(new URL("./gfx/interactivity/manager.js",installed("@blocksuite/std")),"utf8");
const nativeAST=ts.createSourceFile("native-manager.js",nativeManagerSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
let handleElementMove;function findMove(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(nativeAST)==="handleElementMove")handleElementMove=node.getText(nativeAST);ts.forEachChild(node,findMove);}findMove(nativeAST);
assert.ok(handleElementMove,"Pinned public movement method must exist");
const NativeMovement=new Function("Bound","Point",`return class {${handleElementMove}}`)(Bound,Point);
const canvasURL=data(compile(await readFile(new URL("../src/canvas-session.ts",import.meta.url),"utf8")));
const boundaryURL=data(compile(await readFile(new URL("../src/viewport-boundary.ts",import.meta.url),"utf8")).replace('"./canvas-session"',JSON.stringify(canvasURL)));
const {installNotesViewportBoundary}=await import(boundaryURL);
const viewportSource=(await readFile(new URL("./gfx/viewport.js",installed("@blocksuite/std")),"utf8"))
  .replace("'@blocksuite/global/gfx'",JSON.stringify(mathURL))
  .replace("'lodash-es/debounce'",JSON.stringify(pathToFileURL(require.resolve("lodash-es/debounce.js")).href))
  .replace("'rxjs'",JSON.stringify(import.meta.resolve("rxjs")));
const {Viewport}=await import(data(viewportSource));
const helperSource=compile(await readFile(new URL("../src/idle-navigation.ts",import.meta.url),"utf8"))
  .replace('"@blocksuite/affine/blocks/surface"',JSON.stringify(defaultURL))
  .replace('"@blocksuite/std/gfx"',JSON.stringify(gfxURL))
  .replace('"@blocksuite/affine/model"',JSON.stringify(connectorURL))
  .replace('"./connector-curve"',JSON.stringify(curveURL))
  .replace('"./callout-model"',JSON.stringify(calloutURL));
const {installNotesIdleNavigation,cancelNotesIdleNavigation}=await import(data(helperSource));
const pointerCompatibilityURL=data(compile(await readFile(new URL("../src/pointer-cancel.ts",import.meta.url),"utf8")));
const {installPointerCancelCompatibility}=await import(pointerCompatibilityURL);
const eventBaseURL=data((await readFile(new URL("./event/base.js",installed("@blocksuite/std")),"utf8")).replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href)));
const eventPointerURL=data((await readFile(new URL("./event/state/pointer.js",installed("@blocksuite/std")),"utf8")).replace("'../base.js'",JSON.stringify(eventBaseURL)));
const eventSourceURL=data((await readFile(new URL("./event/state/source.js",installed("@blocksuite/std")),"utf8")).replace("'../base.js'",JSON.stringify(eventBaseURL)));
const nativePointerSource=await readFile(new URL("./event/control/pointer.js",installed("@blocksuite/std")),"utf8");
const controllerSection=(start,end)=>{const from=nativePointerSource.indexOf(start),to=nativePointerSource.indexOf(end,from);assert.ok(from>=0&&to>from,"Pinned native controller source markers must match");return nativePointerSource.slice(from,to);};
// Run the pinned controllers unchanged; only their dispatcher/DOM is a fixture.
const {DragController,ClickController,PointerEventForward}=await import(data(`
import {UIEventState,UIEventStateContext} from ${JSON.stringify(eventBaseURL)};
import {PointerEventState} from ${JSON.stringify(eventPointerURL)};
import {EventScopeSourceType,EventSourceState} from ${JSON.stringify(eventSourceURL)};
import {isFarEnough} from ${JSON.stringify(new URL("./event/utils.js",installed("@blocksuite/std")).href)};
const IS_IPAD=false;
${controllerSection("function createContext(","\nconst POLL_INTERVAL")}
${controllerSection("class PointerControllerBase","\nclass PointerEventForward")}
${controllerSection("class PointerEventForward","\nclass ClickController")}
${controllerSection("class ClickController","\nclass DragController")}
${controllerSection("class DragController","\nclass DualDragControllerBase")}
export {DragController,ClickController,PointerEventForward};
`));
const dispatcherSource=await readFile(new URL("./event/dispatcher.js",installed("@blocksuite/std")),"utf8"),dispatcherAST=ts.createSourceFile("native-dispatcher.js",dispatcherSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
let runMethod;function findRun(node){if(ts.isMethodDeclaration(node)&&node.name?.getText(dispatcherAST)==="run")runMethod=node.getText(dispatcherAST);ts.forEachChild(node,findRun);}findRun(dispatcherAST);
assert.ok(runMethod,"Pinned dispatcher run must exist");const NativeDispatcher=new Function(`return class {${runMethod}}`)();

class Element extends EventTarget {constructor(kind="canvas"){super();this.kind=kind;}closest(selector){return this.kind==="text"&&selector.includes("rich-text")||this.kind==="control"&&selector.includes("button")?this:null;}}
globalThis.Element=Element;globalThis.ResizeObserver=class{observe(){}disconnect(){}unobserve(){}};
class Pointer extends Event{constructor(type,{clientX=0,clientY=0,x=clientX,y=clientY,pointerId=1,id=pointerId,target,shiftKey=false,shift=shiftKey,isPrimary=true,pointerType="mouse",button=0}={}){super(type);Object.assign(this,{clientX:x,clientY:y,pointerId:id,isPrimary,pointerType,button,shiftKey:shift,altKey:false});if(target)Object.defineProperty(this,"target",{value:target});}get x(){return this.clientX;}get y(){return this.clientY;}stopPropagation(){this.propagationStopped=true;super.stopPropagation();}}

function fixture({nativeTool="default",readOnly=false,outerScale=1,origin=[0,0],outline=false,editing=false}={}) {
  const doc=new Y.Doc(),values=doc.getMap("geometry"),host=new Element();host.ownerDocument=new EventTarget();
  host.getBoundingClientRect=()=>({left:0,top:0,width:600*outerScale,height:400*outerScale});host.offsetWidth=600;
  const viewport=new Viewport();viewport.setShellElement(host);const stopBoundary=installNotesViewportBoundary(viewport,()=>origin);viewport.setViewport(1,[origin[0]+viewport.width/2,origin[1]+viewport.height/2],false);
  class Model extends GfxPrimitiveElementModel {
    constructor(id,bounds){super();this.id=id;this.type="shape";this.rotate=0;values.set(id,JSON.stringify(bounds));}
    get xywh(){return this.local??values.get(this.id);}set xywh(value){if(this.local!==undefined)this.local=value;else values.set(this.id,value);}
    get x(){return JSON.parse(this.xywh)[0];}get y(){return JSON.parse(this.xywh)[1];}get w(){return JSON.parse(this.xywh)[2];}get h(){return JSON.parse(this.xywh)[3];}
    stash(){this.local=this.xywh;}pop(){const value=this.local;this.local=undefined;values.set(this.id,value);}
    isLocked(){return !!this.locked;}isLockedByAncestor(){return false;}
  }
  const a=new Model("a",[100,120,100,80]),b=new Model("b",[270,120,100,80]),models=[a,b];
  const history=new Y.UndoManager(values,{trackedOrigins:new Set([doc.clientID])}),handlers=new Map(),views=new Map(),selections=[];
  const selection={selectedIds:editing?["a"]:[],editing,has(id){return this.selectedIds.includes(id);},get selectedElements(){return this.selectedIds.map(id=>models.find(model=>model.id===id));},set(value){this.selectedIds=[...value.elements];this.editing=!!value.editing;selections.push(value);},toggle(model){this.set({elements:this.has(model.id)?this.selectedIds.filter(id=>id!==model.id):[...this.selectedIds,model.id]});},clear(){this.set({elements:[]});},isInSelectedRect(x,y){return this.selectedElements.some(model=>x>=model.x&&x<=model.x+model.w&&y>=model.y&&y<=model.y+model.h);}};
  const store={readonly:readOnly,captureSync:()=>history.stopCapturing(),transact:fn=>doc.transact(fn,doc.clientID)};
  const toolHooks=new Map(),range={value:{start:2,end:7}},textSelections=[{type:"text",from:2,to:7}];let toolChanges=0;
  const tool={currentToolName$:signal(nativeTool),currentToolOption$:signal({toolType:DefaultTool}),lastMouseViewPos$:signal({x:0,y:0}),dragging$:signal(false),draggingArea$:signal({startX:0,startY:0,endX:0,endY:0,x:0,y:0,w:0,h:0}),get:()=>defaultTool,addHook(name,fn){const list=toolHooks.get(name)??[];list.push(fn);toolHooks.set(name,list);return()=>toolHooks.set(name,list.filter(hook=>hook!==fn));},setTool(type){toolChanges++;selection.clear();textSelections.length=0;range.value=null;this.currentToolName$.value=type.toolName;}};
  Object.defineProperty(tool,"lastMousePos$",{value:{peek(){const p=tool.lastMouseViewPos$.peek(),[x,y]=viewport.toModelCoord(p.x,p.y);return{x,y};}}});
  const std={host,store,selection:{value:textSelections},event:{add(name,fn){const list=handlers.get(name)??[];list.unshift(fn);handlers.set(name,list);return()=>handlers.set(name,(handlers.get(name)??[]).filter(item=>item!==fn));}},get:()=>movement,getOptional:()=>movement};
  const gfx={std,doc:store,viewport,tool,selection,cursor$:signal("default"),keyboard:{spaceKey$:signal(false),shiftKey$:signal(false)},view:{get:model=>views.get(typeof model==="string"?model:model.id)},getElementByPoint(x,y,options){return [...models].reverse().find(model=>{
    if(x<model.x||x>model.x+model.w||y<model.y||y>model.y+model.h)return false;
    if(!outline||options?.ignoreTransparent===false)return true;
    return Math.abs(x-model.x-model.w/2)<10&&Math.abs(y-model.y-model.h/2)<10;
  })??null;}};
  let doubleClicks=0;for(const model of models){const view=new GfxElementModelView(model,gfx);view.on("dblclick",()=>doubleClicks++);views.set(model.id,view);}
  const movement=new NativeMovement();Object.assign(movement,{gfx,std,keyboard:gfx.keyboard,activeInteraction$:signal(null),interactExtensions:new Map(),_safeExecute:fn=>fn(),dispatchEvent:()=>({}),handleElementSelection(event){const[x,y]=viewport.toModelCoord(event.x,event.y),hit=gfx.getElementByPoint(x,y);if(!hit)return false;if(event.keys.shift)selection.toggle(hit);else selection.set({elements:[hit.id]});return true;}});
  const placements=[],placementTool=new NotesPlacementTool(gfx);
  placementTool.activatedOption={place(x,y){placements.push([x,y]);store.captureSync();store.transact(()=>values.set(`placed-${placements.length}`,JSON.stringify([x,y,80,60])));store.captureSync();}};
  const defaultTool=new DefaultTool(gfx),stop=installNotesIdleNavigation(gfx,{canNavigate:()=>true,canEdit:()=>!readOnly});
  const event=(name,x,y,{id=1,target=new Element(),shift=false,isPrimary=true,pointerType="mouse",button=0}={})=>{
    const raw=new Pointer(name,{x:x*outerScale,y:y*outerScale,id,target,shift,isPrimary,pointerType,button});
    return {raw,point:{x:raw.x,y:raw.y},get x(){return this.point.x;},get y(){return this.point.y;},button,keys:{shift,alt:false,cmd:false}};
  };
  const allowedToolEvents=[];
  const emit=(name,state)=>{
    gfx.keyboard.shiftKey$.value=state.keys.shift;
    const context={get:()=>state};for(const handler of handlers.get(name)??[])if(handler(context))return true;
    let prevented=false;for(const hook of toolHooks.get(name)??[])prevented=prevented||hook(state)===false;
    if(prevented)return false;allowedToolEvents.push(name);
    if(tool.currentToolName$.peek()==="walkthru-place"&&name==="click"){placementTool.click(state);return false;}
    if(tool.currentToolName$.peek()!=="default")return false;
    if(name==="dragStart") {tool.dragging$.value=true;tool.lastMouseViewPos$.value={x:state.x,y:state.y};defaultTool.dragStart(state);}
    else if(name==="click")defaultTool.click(state);else if(name==="dragMove")defaultTool.dragMove(state);else if(name==="dragEnd"){defaultTool.dragEnd(state);tool.dragging$.value=false;}
    return false;
  };
  const drag=(start,end,settings={})=>{
    const down=event("pointerdown",...start,settings);emit("pointerDown",down);const handled=emit("dragStart",down);
    const move=event("pointermove",...end,settings);host.dispatchEvent(move.raw);emit("dragMove",move);
    const up=event("pointerup",...end,settings);host.dispatchEvent(up.raw);emit("dragEnd",up);return handled;
  };
  return {doc,values,history,viewport,gfx,models,selections,placements,range,allowedToolEvents,event,emit,drag,stopNavigation:stop,get toolChanges(){return toolChanges;},get doubleClicks(){return doubleClicks;},dispose(){stop();defaultTool.deactivate();stopBoundary();viewport.dispose();history.destroy();doc.destroy();}};
}

function bubblingControllers(f) {
  const host=f.gfx.std.host,root=host.ownerDocument,previousDocument=globalThis.document,disposals=[],events=[];
  globalThis.document=root;host.std={dnd:{monitor:()=>()=>{}}};
  const dispatcher=new NativeDispatcher();Object.assign(dispatcher,{active:true,host,disposables:{add:fn=>disposals.push(fn),addFromEvent(target,type,fn){target.addEventListener(type,fn);disposals.push(()=>target.removeEventListener(type,fn));}},_getEventScope(name){return[{fn(context){events.push(name);return f.emit(name,context.get("pointerState"));}}];}});
  new PointerEventForward(dispatcher,()=>host.getBoundingClientRect()).listen();new ClickController(dispatcher,()=>host.getBoundingClientRect()).listen();new DragController(dispatcher,()=>host.getBoundingClientRect()).listen();
  return{events,send(type,id,x,y,settings={}){
    const raw=f.event(type,x,y,{...settings,id,target:settings.target??host}).raw;
    host.dispatchEvent(raw);
    // One DOM event bubbles once; native dispatcher stopPropagation at the host
    // prevents document delivery instead of a test manually duplicating it.
    if(!raw.propagationStopped)root.dispatchEvent(raw);
    return raw;
  },dispose(){disposals.reverse().forEach(fn=>fn());globalThis.document=previousDocument;}};
}

test("blank idle mouse/touch drags pan at the real outer scale, keep origin bounded and never write history",()=>{
  for(const pointerType of ["mouse","touch"])for(const outerScale of [1,.5]){const f=fixture({outerScale});try{
    const before=Y.encodeStateAsUpdate(f.doc);assert.equal(f.drag([450,300],[400,250],{pointerType}),true);
    assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);
    f.drag([400,250],[600,400],{pointerType});assert.equal(f.viewport.viewportX,0);assert.equal(f.viewport.viewportY,0);
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);assert.equal(f.gfx.tool.currentToolName$.peek(),"default");
  }finally{f.dispose();}}
});

test("object drags retain unchanged native DefaultTool movement, leave stale editing and undo as one edit",()=>{
  for(const editing of [false,true]){const f=fixture({editing});try{
    f.drag([150,160],[210,190]);assert.deepEqual(JSON.parse(f.values.get("a")),[160,150,100,80]);assert.equal(f.gfx.selection.editing,false);
    assert.equal(f.viewport.viewportX,0);assert.equal(f.history.undoStack.length,1);
    f.history.undo();assert.deepEqual(JSON.parse(f.values.get("a")),[100,120,100,80]);f.history.redo();assert.deepEqual(JSON.parse(f.values.get("a")),[160,150,100,80]);
  }finally{f.dispose();}}
});

test("outline interiors select, drag and dispatch native shape double-click without aiming at its border",()=>{
  const f=fixture({outline:true});try{
    const click=f.event("pointerup",115,135);assert.equal(f.emit("click",click),false);assert.deepEqual(f.gfx.selection.selectedIds,["a"]);
    f.drag([115,135],[145,155]);assert.deepEqual(JSON.parse(f.values.get("a")),[130,140,100,80]);
    f.emit("doubleClick",f.event("pointerup",145,155));assert.equal(f.doubleClicks,1);
  }finally{f.dispose();}
});

test("legacy native Pan idle still selects and moves objects via the public native movement path",()=>{
  const f=fixture({nativeTool:"pan"});try{
    f.emit("click",f.event("pointerup",150,160));assert.deepEqual(f.gfx.selection.selectedIds,["a"]);
    f.drag([150,160],[190,185]);assert.deepEqual(JSON.parse(f.values.get("a")),[140,145,100,80]);assert.equal(f.history.undoStack.length,1);
    assert.equal(f.viewport.viewportX,0);assert.equal(f.gfx.tool.currentToolName$.peek(),"pan");
  }finally{f.dispose();}
});

test("creation tools, native text/control drags, right clicks and Shift marquee stay reserved",()=>{
  const f=fixture();try{
    for(const name of ["shape","connector","brush","highlighter","walkthru-eraser"]){f.gfx.tool.currentToolName$.value=name;assert.equal(f.emit("dragStart",f.event("pointerdown",450,300)),false);}
    f.gfx.tool.currentToolName$.value="default";
    for(const kind of ["text","control"])assert.equal(f.emit("dragStart",f.event("pointerdown",450,300,{target:new Element(kind)})),false);
    assert.equal(f.emit("dragStart",f.event("pointerdown",450,300,{button:2})),false);
    assert.equal(f.emit("dragStart",f.event("pointerdown",450,300,{shift:true})),false);
  }finally{f.dispose();}
});

test("temporary middle pan blocks the pinned PanTool swap and preserves armed tools, text ranges and native selection",()=>{
  for(const nativeTool of ["default","pan","walkthru-place","shape","brush","highlighter","walkthru-eraser"]){
    const f=fixture({nativeTool,editing:true,outerScale:.5}),previousDocument=globalThis.document;globalThis.document=f.gfx.std.host.ownerDocument;
    new PanTool(f.gfx).mounted();
    try{
      const bytes=Y.encodeStateAsUpdate(f.doc),selection=[...f.gfx.selection.selectedIds],text=structuredClone(f.gfx.std.selection.value),range=structuredClone(f.range.value);
      assert.equal(f.drag([450,300],[400,250],{button:1,target:new Element("text")}),true);
      assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);assert.equal(f.toolChanges,0);assert.equal(f.gfx.tool.currentToolName$.peek(),nativeTool);
      assert.deepEqual(f.gfx.selection.selectedIds,selection);assert.equal(f.gfx.selection.editing,true);assert.deepEqual(f.gfx.std.selection.value,text);assert.deepEqual(f.range.value,range);
      assert.deepEqual(Y.encodeStateAsUpdate(f.doc),bytes);assert.equal(f.history.undoStack.length,0);assert.deepEqual(f.placements,[]);
      const tap=f.event("pointerdown",450,300,{button:1});assert.equal(f.emit("pointerDown",tap),true);assert.equal(f.emit("click",f.event("pointerup",450,300,{button:1})),false);assert.equal(f.toolChanges,0);assert.equal(f.allowedToolEvents.includes("click"),false);
      cancelNotesIdleNavigation(f.gfx);assert.equal(f.gfx.cursor$.peek(),"default");
    }finally{f.dispose();globalThis.document=previousDocument;}
  }
});

test("temporary Space pan blocks the pinned tool swap while editable Space remains native typing",()=>{
  for(const nativeTool of ["default","shape","brush","highlighter","walkthru-place"]){
    const f=fixture({nativeTool}),previousDocument=globalThis.document;globalThis.document=f.gfx.std.host.ownerDocument;
    f.gfx.selection.set({elements:["a"],editing:false});f.gfx.tool.currentTool$=signal({toolName:nativeTool});
    const native=new NativeSpace();native.rootComponent={gfx:f.gfx,service:{selection:f.gfx.selection}};native._setEdgelessTool=(...args)=>f.gfx.tool.setTool(...args);native.std={event:{disposables:{addFromEvent:()=>{}}}};
    f.gfx.tool.addHook("keyDown",state=>native._space(state.raw));f.gfx.tool.addHook("keyUp",state=>native._space(state.raw));
    const key=(type,target)=>{const raw=new Event(type,{cancelable:true});Object.assign(raw,{code:"Space",key:" ",repeat:false});Object.defineProperty(raw,"target",{value:target});return{raw,keys:{shift:false}};};
    try{
      const bytes=Y.encodeStateAsUpdate(f.doc),text=structuredClone(f.gfx.std.selection.value),range=structuredClone(f.range.value);
      assert.equal(f.emit("keyDown",key("keydown",new Element())),true);
      assert.equal(f.drag([450,300],[400,250]),true);assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);
      assert.equal(f.emit("keyUp",key("keyup",new Element())),true);assert.equal(f.toolChanges,0);assert.equal(f.gfx.tool.currentToolName$.peek(),nativeTool);
      assert.deepEqual(f.gfx.selection.selectedIds,["a"]);assert.deepEqual(f.gfx.std.selection.value,text);assert.deepEqual(f.range.value,range);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),bytes);assert.equal(f.history.undoStack.length,0);
      // The pinned shortcut itself returns early for default text editing.
      f.gfx.tool.currentToolName$.value="default";f.gfx.tool.currentTool$.value={toolName:"default"};f.gfx.selection.editing=true;
      const typing=key("keydown",new Element("text"));assert.equal(f.emit("keyDown",typing),false);assert.equal(typing.raw.defaultPrevented,false);assert.equal(f.toolChanges,0);
    }finally{f.dispose();globalThis.document=previousDocument;}
  }
});

test("temporary Space ownership survives key release before crossing the drag threshold on creation tools",()=>{
  for(const nativeTool of ["shape","brush","highlighter","walkthru-eraser"]){const f=fixture({nativeTool});try{
    const key=type=>{const raw=new Event(type,{cancelable:true});Object.assign(raw,{code:"Space",key:" "});return{raw,keys:{shift:false}};};
    const before=Y.encodeStateAsUpdate(f.doc);
    assert.equal(f.emit("keyDown",key("keydown")),true);
    const down=f.event("pointerdown",450,300);assert.equal(f.emit("pointerDown",down),true);
    assert.equal(f.emit("keyUp",key("keyup")),true);f.gfx.keyboard.spaceKey$.value=false;
    assert.equal(f.emit("dragStart",down),true);assert.equal(f.emit("dragMove",f.event("pointermove",400,250)),true);
    assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);
    f.emit("dragEnd",f.event("pointerup",400,250));assert.equal(f.gfx.cursor$.peek(),"default");
    assert.equal(f.gfx.tool.currentToolName$.peek(),nativeTool);assert.equal(f.toolChanges,0);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}}
});

test("temporary taps retain click suppression across trusted-event microtask checkpoints then release hover on the next task",async()=>{
  for(const ending of ["host","outside","cancel"]){const f=fixture({nativeTool:"shape"});try{
    const down=f.event("pointerdown",450,300,{button:1});assert.equal(f.emit("pointerDown",down),true);
    const up=f.event(ending==="cancel"?"pointercancel":"pointerup",450,300,{button:1});
    if(ending==="host")f.emit("pointerUp",up);else f.gfx.std.host.ownerDocument.dispatchEvent(up.raw);
    // A trusted event may checkpoint here before native host click listeners.
    await Promise.resolve();
    assert.equal(f.emit("click",up),false);assert.equal(f.emit("pointerMove",f.event("pointermove",450,300)),false);assert.equal(f.allowedToolEvents.includes("click"),false);assert.equal(f.allowedToolEvents.includes("pointerMove"),false);
    await new Promise(resolve=>setTimeout(resolve,0));assert.equal(f.emit("pointerMove",f.event("pointermove",450,300)),false);assert.equal(f.allowedToolEvents.includes("pointerMove"),true);
    assert.deepEqual(f.placements,[]);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}}
  const f=fixture({nativeTool:"shape"});try{
    f.emit("pointerDown",f.event("pointerdown",450,300,{button:1}));f.emit("pointerUp",f.event("pointerup",450,300,{button:1}));
    // An old deferred cleanup cannot erase a newly owned reservation with the
    // same mouse pointer ID.
    f.emit("pointerDown",f.event("pointerdown",450,300,{button:1}));await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(f.emit("pointerMove",f.event("pointermove",450,300)),false);assert.equal(f.allowedToolEvents.includes("pointerMove"),false);cancelNotesIdleNavigation(f.gfx);
  }finally{f.dispose();}
});

test("native dispatcher host move/up bubbling drives temporary camera pan and resets taps before the next creation drag",async()=>{
  for(const nativeTool of ["brush","shape","walkthru-eraser","walkthru-place"]){
    const f=fixture({nativeTool,editing:true}),native=bubblingControllers(f);
    new PanTool(f.gfx).mounted();
    try{
      const before=Y.encodeStateAsUpdate(f.doc),text=structuredClone(f.gfx.std.selection.value),range=structuredClone(f.range.value);
      native.send("pointerdown",1,450,300,{button:1});native.send("pointermove",1,400,250,{button:1});native.send("pointerup",1,400,250,{button:1});
      assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);assert.equal(native.events.filter(name=>name==="dragStart").length,1);assert.equal(native.events.filter(name=>name==="dragEnd").length,1);
      native.send("pointerdown",1,450,300,{button:1});native.send("pointerup",1,450,300,{button:1});
      await new Promise(resolve=>setTimeout(resolve,0));native.send("pointermove",1,410,260,{button:-1});
      assert.equal(native.events.filter(name=>name==="dragStart").length,1,"Hover after a tap must not start a stale middle drag");
      assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);assert.deepEqual(f.placements,[]);assert.deepEqual(f.gfx.std.selection.value,text);assert.deepEqual(f.range.value,range);assert.equal(f.toolChanges,0);
      // The next ordinary primary drag must still reach creation dragStart.
      native.send("pointerdown",1,450,300);native.send("pointermove",1,410,260);native.send("pointerup",1,410,260);
      assert.equal(native.events.filter(name=>name==="dragStart").length,2);assert.equal(native.events.filter(name=>name==="dragEnd").length,2);
      assert.equal(f.allowedToolEvents.includes("dragStart"),nativeTool!=="walkthru-place");
    }finally{native.dispose();f.dispose();}
  }
});

test("native bubbling starts latched Space pan after key release and hook disposal leaves the owning tool usable",()=>{
  const f=fixture({nativeTool:"brush"}),native=bubblingControllers(f);try{
    const key=type=>{const raw=new Event(type,{cancelable:true});Object.assign(raw,{code:"Space",key:" "});return{raw,keys:{shift:false}};};
    f.emit("keyDown",key("keydown"));native.send("pointerdown",1,450,300);f.emit("keyUp",key("keyup"));
    native.send("pointermove",1,400,250);native.send("pointerup",1,400,250);
    assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);assert.equal(f.allowedToolEvents.includes("dragStart"),false);
    f.stopNavigation();native.send("pointerdown",1,450,300);native.send("pointerup",1,450,300);
    assert.equal(f.allowedToolEvents.includes("click"),true);assert.equal(f.toolChanges,0);
  }finally{native.dispose();f.dispose();}
});

test("armed click-to-place tools pan blank drags, move objects once with native history and retain their placement click",()=>{
  const f=fixture({nativeTool:"walkthru-place",outline:true,editing:true});try{
    f.gfx.cursor$.value="crosshair";const before=Y.encodeStateAsUpdate(f.doc);
    assert.equal(f.drag([450,300],[400,250]),true);assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);assert.deepEqual(f.placements,[]);
    assert.equal(f.gfx.tool.currentToolName$.peek(),"walkthru-place");assert.equal(f.gfx.cursor$.peek(),"crosshair");
    assert.equal(f.drag([65,85],[95,105]),true);assert.deepEqual(JSON.parse(f.values.get("a")),[130,140,100,80]);
    assert.deepEqual(f.placements,[]);assert.equal(f.values.size,2);assert.equal(f.history.undoStack.length,1);
    f.history.undo();assert.deepEqual(JSON.parse(f.values.get("a")),[100,120,100,80]);f.history.redo();assert.deepEqual(JSON.parse(f.values.get("a")),[130,140,100,80]);
    const historyLength=f.history.undoStack.length;
    assert.equal(f.emit("click",f.event("pointerup",450,300)),false);assert.deepEqual(f.placements,[[500,350]]);
    assert.equal(f.values.size,3);assert.equal(f.history.undoStack.length,historyLength+1);assert.equal(f.gfx.tool.currentToolName$.peek(),"walkthru-place");
    assert.equal(f.emit("doubleClick",f.event("pointerup",85,95)),false);assert.equal(f.doubleClicks,0);
    const afterPlacement=Y.encodeStateAsUpdate(f.doc);
    assert.equal(f.drag([450,300],[400,250],{target:new Element("text")}),true);
    assert.equal(f.viewport.viewportX,50);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),afterPlacement);assert.equal(f.placements.length,1);
  }finally{f.dispose();}
});

test("readonly object drags navigate without selection/model writes, while text ranges remain native",()=>{
  const f=fixture({readOnly:true});try{
    const before=Y.encodeStateAsUpdate(f.doc);assert.equal(f.drag([150,160],[110,140],{pointerType:"touch"}),true);
    assert.equal(f.viewport.viewportX,40);assert.equal(f.viewport.viewportY,20);assert.deepEqual(f.selections,[]);
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);
    assert.equal(f.emit("dragStart",f.event("pointerdown",150,160,{target:new Element("text")})),false);
  }finally{f.dispose();}
});

test("Shift adds object selection and secondary/unowned pointers do not interrupt the owned blank pan",()=>{
  const f=fixture();try{
    f.emit("click",f.event("pointerup",150,160));f.emit("click",f.event("pointerup",320,160,{shift:true}));assert.deepEqual(f.gfx.selection.selectedIds,["a","b"]);
    f.emit("pointerDown",f.event("pointerdown",450,300));f.emit("dragStart",f.event("pointerdown",450,300));
    f.emit("pointerDown",f.event("pointerdown",450,300,{id:2,isPrimary:false}));
    f.emit("dragMove",f.event("pointermove",100,100,{id:99}));assert.equal(f.viewport.viewportX,0);
    f.emit("dragMove",f.event("pointermove",400,250));assert.equal(f.viewport.viewportX,50);assert.equal(f.viewport.viewportY,50);
    f.emit("dragEnd",f.event("pointerup",400,250));assert.equal(f.gfx.cursor$.peek(),"default");
  }finally{f.dispose();}
});

test("public editor cancellation and tool changes release idle camera state without writes or native events",()=>{
  const f=fixture();try{
    let nativeUps=0;f.gfx.std.host.addEventListener("pointerup",()=>nativeUps++);
    const before=Y.encodeStateAsUpdate(f.doc);
    f.emit("dragStart",f.event("pointerdown",450,300));assert.equal(f.gfx.cursor$.peek(),"grabbing");
    cancelNotesIdleNavigation(f.gfx);assert.equal(f.gfx.cursor$.peek(),"default");
    f.emit("dragMove",f.event("pointermove",400,250));assert.equal(f.viewport.viewportX,0);
    f.emit("dragStart",f.event("pointerdown",450,300));assert.equal(f.gfx.cursor$.peek(),"grabbing");
    f.gfx.tool.currentToolName$.value="brush";assert.equal(f.gfx.cursor$.peek(),"default");
    f.emit("dragMove",f.event("pointermove",400,250));assert.equal(f.viewport.viewportX,0);
    assert.equal(nativeUps,0);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}
});

test("readonly cancellation/window blur end the pinned native drag so the next pan starts without writes or host capture",()=>{
  for(const nativeTool of ["default","pan"])for(const ending of ["pointercancel","blur"]){
    const f=fixture({nativeTool,readOnly:true}),host=f.gfx.std.host,root=host.ownerDocument,page=new EventTarget(),disposals=[],events=[];
    const previousDocument=globalThis.document;globalThis.document=root;root.defaultView=page;page.PointerEvent=Pointer;host.isConnected=true;
    host.std={dnd:{monitor:()=>()=>{}}};let captures=0,hostUps=0;
    host.setPointerCapture=()=>captures++;host.addEventListener("pointerup",()=>hostUps++);
    // Match the engine's navigation-only readonly gate. Public native model
    // interaction remains disabled, so only document up can be synthesized.
    const stopCompatibility=installPointerCancelCompatibility(host,{
      canRun:()=>["default","pan"].includes(f.gfx.tool.currentToolName$.peek()),
      getNativeHost:()=>host,hasNativeInteraction:()=>false,
    });
    const dispatcher={host,disposables:{add:fn=>disposals.push(fn),addFromEvent(target,type,fn){target.addEventListener(type,fn);disposals.push(()=>target.removeEventListener(type,fn));}},run(name,context){events.push(name);f.emit(name,context.get("pointerState"));}};
    new ClickController(dispatcher,()=>({left:0,top:0})).listen();new DragController(dispatcher,()=>({left:0,top:0})).listen();
    const send=(target,type,id,x,y)=>target.dispatchEvent(new Pointer(type,{id,x,y,pointerType:"touch"}));
    try{
      const before=Y.encodeStateAsUpdate(f.doc);
      send(host,"pointerdown",2,450,300);send(root,"pointermove",2,400,250);
      assert.equal(f.viewport.viewportX,50);assert.equal(f.gfx.cursor$.peek(),"grabbing");
      if(ending==="blur")page.dispatchEvent(new Event("blur"));else send(root,"pointercancel",2,400,250);
      assert.equal(f.gfx.cursor$.peek(),"default");assert.equal(events.filter(name=>name==="dragEnd").length,1);
      send(host,"pointerdown",3,400,250);send(root,"pointermove",3,350,200);send(root,"pointerup",3,350,200);
      assert.equal(f.viewport.viewportX,100);assert.equal(f.viewport.viewportY,100);
      assert.equal(events.filter(name=>name==="dragStart").length,2);assert.equal(events.filter(name=>name==="dragEnd").length,2);
      assert.equal(events.includes("click"),false);assert.equal(captures,0);assert.equal(hostUps,0);assert.deepEqual(f.selections,[]);
      assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);
    }finally{stopCompatibility();disposals.reverse().forEach(fn=>fn());f.dispose();globalThis.document=previousDocument;}
  }
});

test("pinned native out-and-back placement drags cannot place on release, while the next real tap still places",()=>{
  for(const mode of ["blank","object","text"]){
    const f=fixture({nativeTool:"walkthru-place",outline:true}),native=bubblingControllers(f);
    const text=mode==="text"?new Element("text"):undefined;
    const send=(type,id,x,y)=>native.send(type,id,x,y,{target:id===2?text:undefined});
    try{
      const before=Y.encodeStateAsUpdate(f.doc),[x,y]=mode!=="object"?[450,300]:[115,135];
      send("pointerdown",2,x,y);send("pointermove",2,x-40,y-40);send("pointermove",2,x-1,y-1);send("pointerup",2,x-1,y-1);
      assert.deepEqual(f.placements,[]);assert.equal(f.values.size,2);
      if(mode!=="object"){assert.deepEqual(Y.encodeStateAsUpdate(f.doc),before);assert.equal(f.history.undoStack.length,0);}
      else{assert.deepEqual(JSON.parse(f.values.get("a")),[99,119,100,80]);assert.equal(f.history.undoStack.length,1);f.history.undo();assert.deepEqual(JSON.parse(f.values.get("a")),[100,120,100,80]);f.history.redo();}
      assert.equal(f.gfx.tool.currentToolName$.peek(),"walkthru-place");
      send("pointerdown",3,450,300);send("pointerup",3,450,300);
      assert.equal(f.placements.length,1);assert.equal(f.values.size,3);
      assert.equal(native.events.filter(name=>name==="dragEnd").length,1);
    }finally{native.dispose();f.dispose();}
  }
});
