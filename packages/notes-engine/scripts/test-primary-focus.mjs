import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import ts from "typescript";
import * as Y from "yjs";

const require=createRequire(import.meta.url),data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const installed=entry=>pathToFileURL(require.resolve(entry).replace("/src/","/dist/").replace(/\.ts$/,".js"));
const compiler={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext};
const compile=source=>ts.transpileModule(source,{compilerOptions:compiler}).outputText;
const stdEntry=installed("@blocksuite/std");
const viewportSource=(await readFile(new URL("./gfx/viewport.js",stdEntry),"utf8"))
  .replace("'@blocksuite/global/gfx'",JSON.stringify(installed("@blocksuite/global/gfx").href))
  .replace("'lodash-es/debounce'",JSON.stringify(pathToFileURL(require.resolve("lodash-es/debounce.js")).href))
  .replace("'rxjs'",JSON.stringify(import.meta.resolve("rxjs")));
const {Viewport}=await import(data(viewportSource));
const toolSource=(await readFile(new URL("./gfx/tool/tool.js",stdEntry),"utf8"))
  .replace("'@blocksuite/global/di'",JSON.stringify(installed("@blocksuite/global/di").href))
  .replace("'@blocksuite/global/disposable'",JSON.stringify(installed("@blocksuite/global/disposable").href))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("import { Extension } from '@blocksuite/store';","class Extension {}")
  .replace("import { GfxControllerIdentifier } from '../identifiers.js';","const GfxControllerIdentifier=Symbol('fixture-gfx');");
const toolURL=data(toolSource),{BaseTool}=await import(toolURL);
const controllerSource=(await readFile(new URL("./gfx/tool/tool-controller.js",stdEntry),"utf8"))
  .replace("'@blocksuite/global/disposable'",JSON.stringify(installed("@blocksuite/global/disposable").href))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'@preact/signals-core'",JSON.stringify(import.meta.resolve("@preact/signals-core")))
  .replace("'rxjs'",JSON.stringify(import.meta.resolve("rxjs")))
  .replace("import { GfxExtension, GfxExtensionIdentifier } from '../extension.js';","class GfxExtension {constructor(gfx){this.gfx=gfx;}get std(){return this.gfx.std;}} const GfxExtensionIdentifier=value=>Symbol(value);")
  .replace("'./tool.js'",JSON.stringify(toolURL));
const {ToolController}=await import(data(controllerSource));
const nativeText=(await readFile(new URL("./reactive/text/text.js",installed("@blocksuite/store")),"utf8"))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'@preact/signals-core'",JSON.stringify(import.meta.resolve("@preact/signals-core")))
  .replace("'yjs'",JSON.stringify(import.meta.resolve("yjs")));
const {Text}=await import(data(nativeText));
const {revealNotesPrimaryText}=await import(data(compile(await readFile(new URL("../src/primary-focus.ts",import.meta.url),"utf8"))));
const editCode=compile(await readFile(new URL("../src/edit-selection.ts",import.meta.url),"utf8")).replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
function declarations(source){const ast=ts.createSourceFile("source.ts",source,ts.ScriptTarget.Latest,true),found=new Map();function visit(node){if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name))found.set(node.name.text,node.initializer);if(ts.isFunctionDeclaration(node)&&node.name)found.set(node.name.text,node);ts.forEachChild(node,visit);}visit(ast);return {ast,found};}
const engine=declarations(await readFile(new URL("../src/index.ts",import.meta.url),"utf8"));
const extract=name=>compile(`const ${name}=${engine.found.get(name).getText(engine.ast)};`);
const {installNotesMiddleNavigationGuard}=await import(data(`${compile(engine.found.get("installNotesMiddleNavigationGuard").getText(engine.ast))}\nexport {installNotesMiddleNavigationGuard};`));
const dom=declarations(await readFile(new URL("./dom.js",installed("@blocksuite/affine-rich-text")),"utf8"));
const nativeFocus=["getRichTextByModel","asyncGetRichText","selectTextModel","focusTextModel"].map(name=>compile(dom.found.get(name).getText(dom.ast)).replace(/^export /gm,"")).join("\n");
const session=engine.found.get("session"),focusRoute=session.properties.find(property=>property.name?.getText(engine.ast)==="focus").initializer.getText(engine.ast);

// Native viewport, ToolController, BaseTool, Text and published focus helpers
// execute unchanged. The public Store/view/DOM contracts control render timing.
const mediaKeyboardSource=compile(await readFile(new URL("../src/readonly-input.ts",import.meta.url),"utf8")).replace(/^export /gm,"");

function fixture({rendered=true,readOnly=false,zoom=1,scale=1,center=[178,308],bounds=[32,32,292,160],text=""}={}){
  const doc=new Y.Doc(),values=doc.getMap("values"),native=new Text(text);values.set("primary-text",native.yText);values.set("ink",{points:[[900,600],[950,625]],color:"#75ddb7"});
  const history=new Y.UndoManager(values,{trackedOrigins:new Set([doc.clientID])}),before=Y.encodeStateAsUpdate(doc),ranges=[],focused=[],errors=[],events=[];
  const root=new EventTarget();let rect={left:133,top:191,width:340*scale,height:600*scale};
  const observers=[];globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;observers.push(this);}observe(){}unobserve(){}disconnect(){this.disconnected=true;}};
  globalThis.document=root;
  const host=new EventTarget();host.ownerDocument=root;host.contains=target=>!!target?.owned;host.getBoundingClientRect=()=>({...rect});host.focus=()=>{root.activeElement=host;focused.push("host");};
  Object.defineProperty(host,"offsetWidth",{get:()=>rect.width/scale});
  const viewport=new Viewport();viewport.setShellElement(host);viewport.setViewport(zoom,center,false);
  class Element{}class HTMLElement extends Element{}class HTMLInputElement extends HTMLElement{}class HTMLTextAreaElement extends HTMLElement{}
  class TextSelection{constructor(value){Object.assign(this,value);this.type="text";}get blockId(){return this.from.blockId;}}
  class ParagraphBlockModel{}class ListBlockModel{}class NoteBlockModel{}class KeyboardEvent{}
  const note=Object.assign(new NoteBlockModel(),{id:"primary",flavour:"affine:note",props:{xywh:JSON.stringify(bounds)},children:[]});
  const model=new ParagraphBlockModel();Object.assign(model,{id:"paragraph",flavour:"affine:paragraph",props:{type:"text"},text:native,parent:note,children:[]});note.children.push(model);
  const store={readonly:readOnly,getBlock:id=>id===model.id ? {model} : id===note.id ? {model:note} : undefined,getParent:item=>item.parent ?? null,captureSync:()=>history.stopCapturing(),addBlock:()=>{throw new Error("Focus must not append a paragraph");}};
  const rich=new (class RichText extends HTMLElement{})();rich.owned=true;rich.updateComplete=Promise.resolve();
  const editable=new HTMLElement();editable.ownerDocument=root;editable.owned=true;editable.isConnected=true;editable.isContentEditable=true;editable.focus=()=>{root.activeElement=editable;focused.push(model.id);};
  editable.blur=()=>{root.activeElement=new HTMLElement();};
  rich.inlineEditor={rootElement:editable,toDomRange:range=>({...range,blockId:model.id}),setInlineRange:range=>{rich.inlineRange=range;},setMarks:marks=>{rich.marks=marks;}};
  const view={querySelector:()=>rich,updateComplete:Promise.resolve()};
  let isRendered=rendered,resolveRender;const rendering=rendered ? Promise.resolve() : new Promise(resolve=>{resolveRender=resolve;});
  const selection={value:[],find:Type=>selection.value.find(value=>value instanceof Type),create:(Type,value)=>new Type(value),setGroup(_group,value){this.value=value;},clear(){this.value=[];}};
  root.getSelection=()=>null;
  const std={host,store,event:{active:true,add:()=>()=>{}},view:{getBlock:id=>isRendered && id===model.id ? view : null},selection,range:{set:range=>ranges.push(range),textSelectionToRange:value=>isRendered ? rich.inlineEditor.toDomRange(value.from) : null}};
  const editHelpers=new Function("TextSelection","getRichTextByModel",`${editCode}\nreturn {captureNotesEditSelection,remapNotesEditSelection,restoreNotesEditSelection,notesSelectionOwner};`)(TextSelection,(_std,id)=>_std.view.getBlock(id)?.querySelector("rich-text"));
  const gfx={std,doc:store,viewport,selection:{editing:false,elements:[],set(value){this.elements=value.elements;this.editing=!!value.editing;events.push({selection:value});},has:id=>gfx.selection.elements.includes(id)}};
  class DefaultTool extends BaseTool{static toolName="default";activate(){events.push({activate:"default"});}}
  class BrushTool extends BaseTool{static toolName="brush";deactivate(){events.push({deactivate:"brush"});}}
  class HighlighterTool extends BaseTool{static toolName="highlighter";}
  class ShapeTool extends BaseTool{static toolName="shape";}
  const tools=[DefaultTool,BrushTool,HighlighterTool,ShapeTool].map(Type=>new Type(gfx));std.provider={getAll:()=>tools};gfx.tool=new ToolController(gfx);gfx.tool.mounted();gfx.tool.setTool(BrushTool);
  root.activeElement=new HTMLElement();
  root.defaultView={requestAnimationFrame:callback=>queueMicrotask(callback)};
  const build=new Function("deps",`
    ${mediaKeyboardSource}
    const {std,gfx,host,root,entry,model,note,Text,DefaultTool,BrushTool,HighlighterTool,ShapeTool,TextSelection,ParagraphBlockModel,ListBlockModel,NoteBlockModel,KeyboardEvent,Element,HTMLElement,HTMLInputElement,HTMLTextAreaElement,revealNotesPrimaryText,errors,rendering}=deps;
    const {captureNotesEditSelection,remapNotesEditSelection,restoreNotesEditSelection,notesSelectionOwner}=deps.editHelpers;
    let disposed=false,active=true,token=1,input=false,originArmed=false,focusSequence=0,pendingFocus=null,lastWritingSelection,tool="draw",subTool="pen",settingTool=false,inputRevision;
    const readonlyRoot=root,options={readOnly:deps.readOnly,onError:error=>errors.push(error)},editor={updateComplete:rendering};
    const getGfx=()=>gfx,activate=()=>{entry.activeSubTool=subTool;},state=()=>{},cancelGesture=()=>{},primaryNote=()=>note,mark=()=>{input=true;entry.store.captureSync();};
    const asyncGetBlockComponent=async(_std,id)=>{await rendering;return std.view.getBlock(id);};
    const pendingEnter=()=>false,navigateTable=()=>{},tableRichText=()=>null;
    const refreshNotesTextSelection=()=>false,typingAttributes=()=>undefined,revealNotesEditingCaret=()=>{},NoteDisplayMode={EdgelessOnly:"edgeless"};
    ${extract("armNativeInput")}
    ${nativeFocus}
    ${["enterEditing","focusRendered","renderedRichText","focusBlock","pendingTextInput","rememberWritingSelection","restoreEditing","cancelPendingFocus","cancelFormattingRestoration","leaveTextEditing","focusPrimary"].map(extract).join("\n")}
    return {focus:${focusRoute},input:pendingTextInput,pending:()=>pendingFocus,state:()=>({tool,subTool}),
      choose:Type=>gfx.tool.setTool(Type),setActive:value=>{active=value;std.event.active=value;},
      leave:()=>{leaveTextEditing();tool="select";subTool=null;},
      restore:restoreEditing,handOff:cancelFormattingRestoration,pointerOutside:()=>cancelPendingFocus({composedPath:()=>[]}),
      dispose:()=>{disposed=true;token++;pendingFocus=null;}};
  `);
  const api=build({std,gfx,host,root,entry:{store,nativeRevision:0},model,note,Text,DefaultTool,BrushTool,HighlighterTool,ShapeTool,TextSelection,ParagraphBlockModel,ListBlockModel,NoteBlockModel,KeyboardEvent,Element,HTMLElement,HTMLInputElement,HTMLTextAreaElement,revealNotesPrimaryText,editHelpers,errors,rendering,readOnly});
  const type=value=>{for(const key of value){const event=new KeyboardEvent();Object.assign(event,{key,ctrlKey:false,metaKey:false,altKey:false,isComposing:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}});api.input(event);if(!event.stopped && root.activeElement===editable && std.event.active && !readOnly){const offset=rich.inlineRange.index;native.insert(key,offset);rich.inlineRange.index+=key.length;}}};
  return {...api,doc,native,history,before,viewport,gfx,std,host,root,rich,ranges,focused,errors,events,tools:{BrushTool,HighlighterTool,ShapeTool},type,
    render:async()=>{isRendered=true;resolveRender?.();for(let n=0;n<12;n++)await Promise.resolve();},
    resize:async(width,height)=>{rect={...rect,width:width*scale,height:height*scale};for(const observer of observers)if(!observer.disconnected)observer.callback();viewport.setViewport(viewport.zoom,[viewport.centerX,viewport.centerY],false,true);},
    dispose(){api.dispose();gfx.tool.unmounted();viewport.dispose();history.destroy();doc.destroy();}};
}

test("public Start typing leaves native Pen/Highlighter/Shape tools before synchronous caret and immediate text",()=>{
  for(const name of ["BrushTool","HighlighterTool","ShapeTool"]){const f=fixture();try{
    f.choose(f.tools[name]);assert.notEqual(f.gfx.tool.currentToolName$.peek(),"default");f.focus();
    assert.equal(f.gfx.tool.currentToolName$.peek(),"default");assert.equal(f.root.activeElement,f.rich.inlineEditor.rootElement);
    assert.deepEqual(f.state(),{tool:"text",subTool:"body"});assert.equal(f.gfx.selection.editing,true);
    assert.deepEqual(f.std.selection.value[0].from,{blockId:"paragraph",index:0,length:0});
    f.type("Lobby inspection");assert.equal(f.native.toString(),"Lobby inspection");assert.equal(f.pending(),null);assert.deepEqual(f.errors,[]);
  }finally{f.dispose();}}
});

test("offscreen primary text is revealed at unchanged native zoom and outer scale before focusing",()=>{
  for(const zoom of [1,1.5])for(const scale of [1,.75]){const f=fixture({zoom,scale,center:[1200,900]});try{
    const initialZoom=f.viewport.zoom;f.focus();const [x,y]=f.viewport.toViewCoord(32,32);
    assert.ok(Math.abs(x-24)<1e-8);assert.ok(Math.abs(y-24)<1e-8);assert.equal(f.viewport.zoom,initialZoom);
    assert.equal(f.root.activeElement,f.rich.inlineEditor.rootElement);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),f.before);assert.equal(f.history.undoStack.length,0);
    const center=[f.viewport.centerX,f.viewport.centerY];f.focus();assert.deepEqual([f.viewport.centerX,f.viewport.centerY],center);
  }finally{f.dispose();}}
});

test("visible primary text focus preserves camera, native data and undo history",()=>{
  const f=fixture();try{
    const center=[f.viewport.centerX,f.viewport.centerY],zoom=f.viewport.zoom;f.focus();
    assert.deepEqual([f.viewport.centerX,f.viewport.centerY],center);assert.equal(f.viewport.zoom,zoom);
    assert.deepEqual(Y.encodeStateAsUpdate(f.doc),f.before);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}
});

test("explicit Text resume restores the remembered writing range after leaving without appending content",()=>{
  const f=fixture({text:"Inspect lobby"});try{
    f.focus();f.std.selection.setGroup("note",[f.std.selection.create(f.std.selection.value[0].constructor,{from:{blockId:"paragraph",index:3,length:4},to:null,reverse:true})]);
    f.leave();assert.equal(f.std.selection.value.length,0);f.focus();
    assert.deepEqual(f.std.selection.value[0].from,{blockId:"paragraph",index:3,length:4});assert.equal(f.std.selection.value[0].reverse,true);
    assert.deepEqual(f.rich.inlineRange,{index:3,length:4});assert.equal(f.root.activeElement,f.rich.inlineEditor.rootElement);
    assert.equal(f.native.toString(),"Inspect lobby");assert.deepEqual(Y.encodeStateAsUpdate(f.doc),f.before);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}
});

test("leaving editing cancels delayed restoration while Text later resumes the remembered range",async()=>{
  const f=fixture({text:"Inspect lobby"});try{
    f.focus();f.restore({from:{blockId:"paragraph",index:2,length:5},to:null,reverse:true});
    f.leave();f.choose(f.tools.BrushTool);const focused=f.root.activeElement;await f.render();
    assert.equal(f.gfx.tool.currentToolName$.peek(),"brush");assert.equal(f.root.activeElement,focused);assert.deepEqual(f.std.selection.value,[]);
    f.focus();assert.equal(f.gfx.tool.currentToolName$.peek(),"default");assert.deepEqual(f.std.selection.value[0].from,{blockId:"paragraph",index:2,length:5});
    assert.equal(f.std.selection.value[0].reverse,true);assert.equal(f.native.toString(),"Inspect lobby");assert.deepEqual(Y.encodeStateAsUpdate(f.doc),f.before);
    assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}
});

test("keyboard handoff and outside actions cancel async restoration without returning focus to the old control",async()=>{
  for(const action of ["Tab","Escape","outside"]){const f=fixture({text:"Inspect lobby"});try{
    f.focus();let ownerFocus=0;const owner={isConnected:true,closest:()=>owner,focus(){ownerFocus++;f.root.activeElement=owner;}};
    f.root.activeElement=owner;
    f.restore({from:{blockId:"paragraph",index:0,length:7},to:null,reverse:true});assert.equal(ownerFocus,1);
    if(action==="outside")f.pointerOutside();else f.handOff({key:action});
    f.root.activeElement=f.rich.inlineEditor.rootElement;await f.render();
    assert.equal(f.root.activeElement,f.rich.inlineEditor.rootElement);assert.equal(ownerFocus,1);
  }finally{f.dispose();}}
});

test("revealed virtualized primary text buffers the first characters then focuses the native end caret",async()=>{
  const f=fixture({rendered:false,center:[1200,900]});try{
    f.focus();assert.equal(f.gfx.tool.currentToolName$.peek(),"default");assert.equal(f.pending().id,"paragraph");
    f.type("Lobby inspection");assert.equal(f.native.toString(),"Lobby inspection");assert.equal(f.pending().offset,16);
    await f.render();assert.equal(f.pending(),null);assert.equal(f.root.activeElement,f.rich.inlineEditor.rootElement);
    assert.deepEqual(f.ranges.at(-1),{blockId:"paragraph",index:16,length:0});assert.deepEqual(f.errors,[]);
    f.type(" complete");assert.equal(f.native.toString(),"Lobby inspection complete");
    f.history.stopCapturing();f.history.undo();assert.equal(f.native.toString(),"");f.history.redo();assert.equal(f.native.toString(),"Lobby inspection complete");
    const copy=new Y.Doc();try{Y.applyUpdate(copy,Y.encodeStateAsUpdate(f.doc));assert.equal(copy.getMap("values").get("primary-text").toString(),"Lobby inspection complete");assert.deepEqual(copy.getMap("values").get("ink"),{points:[[900,600],[950,625]],color:"#75ddb7"});}finally{copy.destroy();}
  }finally{f.dispose();}
});

test("readonly and inactive public focus never arm editable text or change tools, camera, bytes or history",()=>{
  for(const readOnly of [true,false]){const f=fixture({readOnly,center:[1200,900]});try{
    if(!readOnly)f.setActive(false);const center=[f.viewport.centerX,f.viewport.centerY];f.focus();f.type("discard");
    assert.equal(f.gfx.tool.currentToolName$.peek(),"brush");assert.equal(f.pending(),null);assert.equal(f.native.toString(),"");assert.deepEqual(f.std.selection.value,[]);
    assert.deepEqual([f.viewport.centerX,f.viewport.centerY],center);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),f.before);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}}
});

test("focus of oversized or very small writing areas stays finite without fitting or zoom changes",()=>{
  const f=fixture({zoom:4,center:[-500,-500],bounds:[32,32,480,5000]});try{
    f.focus();const [x,y]=f.viewport.toViewCoord(32,32);assert.ok(x>=0&&x<340);assert.ok(y>=0&&y<600);assert.equal(f.viewport.zoom,4);
    const center=[f.viewport.centerX,f.viewport.centerY];revealNotesPrimaryText(f.viewport,[NaN,0,100,100]);assert.deepEqual([f.viewport.centerX,f.viewport.centerY],center);
  }finally{f.dispose();}
});

function middleGuardFixture() {
  const dom=new JSDOM('<div id="notes"><div contenteditable="true">Inspect lobby</div></div><input id="outside">'),page=dom.window,root=page.document,host=root.getElementById("notes"),editable=host.firstElementChild;
  const doc=new Y.Doc(),values=doc.getMap("values"),text=new Text("Inspect lobby");values.set("text",text.yText);
  const before=Y.encodeStateAsUpdate(doc),history=new Y.UndoManager(values,{trackedOrigins:new Set([doc.clientID])});
  let active=true,pastes=0,pointers=0;
  // Native clipboard dispatch is a document bubble listener installed before
  // adapter guards. A middle paste must not reach it and create a canvas note.
  root.addEventListener("paste",event=>{if(event.target === host || host.contains(event.target)){pastes++;doc.transact(()=>values.set(`pasted-note-${pastes}`,"Inspect"),doc.clientID);}});
  host.addEventListener("pointerdown",()=>pointers++);
  const disposeGuard=installNotesMiddleNavigationGuard(host,()=>active);
  editable.focus();root.getSelection().setBaseAndExtent(editable.firstChild,7,editable.firstChild,0);
  const mouse=(type,button=1,target=host)=>{const event=new page.MouseEvent(type,{button,buttons:type.endsWith("up") ? 0 : button === 1 ? 4 : 1,bubbles:true,cancelable:true});target.dispatchEvent(event);return event;};
  const paste=(target=host)=>{const event=new page.Event("paste",{bubbles:true,cancelable:true});target.dispatchEvent(event);return event;};
  return {page,root,host,editable,doc,history,before,mouse,paste,get pastes(){return pastes;},get pointers(){return pointers;},
    active:value=>{active=value;},disposeGuard,dispose(){disposeGuard();history.destroy();doc.destroy();dom.window.close();}};
}

test("middle navigation prevents primary-selection paste without consuming pointer flow or changing the held range, native bytes or history",()=>{
  const f=middleGuardFixture();try{
    for(const type of ["pointerdown","mousedown","mouseup","auxclick"])assert.equal(f.mouse(type).defaultPrevented,true);
    assert.equal(f.pointers,1);assert.equal(f.paste().defaultPrevented,true);assert.equal(f.pastes,0);
    const input=new f.page.InputEvent("beforeinput",{inputType:"insertFromPaste",data:"Inspect",bubbles:true,cancelable:true});f.editable.dispatchEvent(input);assert.equal(input.defaultPrevented,true);
    assert.equal(f.root.getSelection().toString(),"Inspect");assert.equal(f.root.getSelection().anchorOffset,7);assert.equal(f.root.getSelection().focusOffset,0);
    assert.equal(f.root.activeElement,f.editable);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),f.before);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}
});

test("a deliberate key or primary pointer clears the middle reservation and ordinary Space and clipboard paste remain available",()=>{
  const f=middleGuardFixture();try{
    f.mouse("pointerdown");const space=new f.page.KeyboardEvent("keydown",{key:" ",code:"Space",bubbles:true,cancelable:true});f.editable.dispatchEvent(space);
    assert.equal(space.defaultPrevented,false);assert.equal(f.paste().defaultPrevented,false);assert.equal(f.pastes,1);
    f.mouse("pointerdown");assert.equal(f.mouse("pointerdown",0).defaultPrevented,false);assert.equal(f.paste().defaultPrevented,false);assert.equal(f.pastes,2);
    f.mouse("pointerdown");f.root.getElementById("outside").dispatchEvent(new f.page.KeyboardEvent("keydown",{key:"v",ctrlKey:true,bubbles:true}));assert.equal(f.paste().defaultPrevented,false);assert.equal(f.pastes,3);
  }finally{f.dispose();}
});

test("middle-default guards leave foreign controls, inactive sessions and disposed sessions alone",()=>{
  const f=middleGuardFixture();try{
    const outside=f.root.getElementById("outside");assert.equal(f.mouse("pointerdown",1,outside).defaultPrevented,false);assert.equal(f.paste(outside).defaultPrevented,false);
    f.active(false);assert.equal(f.mouse("pointerdown").defaultPrevented,false);assert.equal(f.paste().defaultPrevented,false);
    f.active(true);f.disposeGuard();assert.equal(f.mouse("pointerdown").defaultPrevented,false);assert.equal(f.mouse("auxclick").defaultPrevented,false);assert.equal(f.paste().defaultPrevented,false);
  }finally{f.dispose();}
});
