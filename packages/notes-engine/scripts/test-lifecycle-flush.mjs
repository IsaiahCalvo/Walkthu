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
const compile=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const nativeText=(await readFile(new URL("./reactive/text/text.js",installed("@blocksuite/store")),"utf8"))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'@preact/signals-core'",JSON.stringify(import.meta.resolve("@preact/signals-core")))
  .replace("'yjs'",JSON.stringify(import.meta.resolve("yjs")));
const {Text}=await import(data(nativeText));
const {installNotesLifecycleFlush}=await import(data(compile(await readFile(new URL("../src/lifecycle-flush.ts",import.meta.url),"utf8"))));
const {createNotesStatePublisher}=await import(data(compile(await readFile(new URL("../src/state-publisher.ts",import.meta.url),"utf8"))));
const source=await readFile(new URL("../src/index.ts",import.meta.url),"utf8"),ast=ts.createSourceFile("index.ts",source,ts.ScriptTarget.Latest,true),declarations=new Map();
function collect(node){if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name))declarations.set(node.name.text,node.initializer);ts.forEachChild(node,collect);}collect(ast);
const extract=name=>compile(`const ${name}=${declarations.get(name).getText(ast)};`);
const inputPredicate=compile(ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text === "notesNativeInputChanged").getText(ast));

const mediaKeyboardSource=compile(await readFile(new URL("../src/readonly-input.ts",import.meta.url),"utf8")).replace(/^export /gm,"");

function fixture({readOnly=false,onChangeThrows=false}={}){
  const dom=new JSDOM('<button id="start">Start typing</button><div id="notes"></div>',{url:"https://notes-fixture.test"}),page=dom.window,root=page.document,host=root.getElementById("notes");
  let visibility="visible";Object.defineProperty(root,"visibilityState",{configurable:true,get:()=>visibility});root.getElementById("start").focus();
  const doc=new Y.Doc(),text=new Text(),values=doc.getMap("values");values.set("primary-text",text.yText);
  const history=new Y.UndoManager(values,{trackedOrigins:new Set([doc.clientID])}),entry={doc,changed:false,nativeRevision:0,store:{get canUndo(){return history.undoStack.length>0;},canRedo:false}};
  const states=[],changes=[],order=[],errors=[],saved=[];
  let frame=0;const frames=new Map();page.requestAnimationFrame=callback=>{frames.set(++frame,callback);return frame;};page.cancelAnimationFrame=id=>frames.delete(id);
  const paint=()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(0));};
  // These host handlers are intentionally registered before the engine. Real
  // DOM event phases must still let capture serialization precede autosave.
  const autosave=()=>{order.push("autosave");const draft=page.localStorage.getItem("draft");if(draft)saved.push(draft);};
  page.addEventListener("pagehide",autosave);root.addEventListener("visibilitychange",()=>{if(root.visibilityState==="hidden")autosave();});
  const build=new Function("deps",`
    ${mediaKeyboardSource}
    const {entry,host,readonlyRoot,Text,states,changes,order,errors,page,installNotesLifecycleFlush,createNotesStatePublisher}=deps;
    class TextSelection {}
    let disposed=false,active=true,token=1,focusSequence=1,input=false,originArmed=false,saveTimer,inputRevision;
    let pendingFocus={id:"paragraph",viewToken:1,sequence:1,text:deps.text,offset:0};
    const {Element,HTMLElement,HTMLInputElement,HTMLTextAreaElement}=page;
    const options={readOnly:deps.readOnly,onChange:content=>{order.push("native-change");if(deps.onChangeThrows)throw new Error("Host backup failed");changes.push(content);page.localStorage.setItem("draft",content);},onError:error=>errors.push(error),onState:state=>states.push(state)};
    const std={command:{chain:()=>({})},selection:{find:()=>undefined}},mode="canvas",tool="text",subTool="body",style={},selectedTable=()=>null,selectionKind=()=>"text",textKind=()=>"body",getGfx=()=>null,notesSelectedCallout=()=>null;
    const isFormatSupported=()=>({run:()=>[false]}),selectedPrimitiveTool=()=>null,selectedTextModels=()=>[],selectedTextObject=()=>undefined,rememberWritingSelection=()=>{},activate=()=>{},deriveStyle=()=>{},pendingEnter=()=>false,navigateTable=()=>{};
    const snapshot=entry=>Buffer.from(deps.Y.encodeStateAsUpdate(entry.doc)).toString("base64");
    ${inputPredicate}
    ${["armNativeInput","CAPABILITIES","getState","statePublisher","state","flush","updated","pendingTextInput"].map(extract).join("\n")}
    const disposeLifecycleFlush=installNotesLifecycleFlush(readonlyRoot,flush);
    entry.doc.on("update",()=>{entry.changed=true;entry.nativeRevision++;updated();});
    readonlyRoot.addEventListener("keydown",pendingTextInput,true);
    return {flush,getState,visibility:value=>deps.visibility(value),active:value=>{active=value;},
      dispose:()=>{disposed=true;statePublisher.dispose();disposeLifecycleFlush();readonlyRoot.removeEventListener("keydown",pendingTextInput,true);if(saveTimer)clearTimeout(saveTimer);},
      changedWithoutInput:()=>{pendingFocus=null;input=false;deps.text.insert("external",0);}};
  `);
  const api=build({entry,host,readonlyRoot:root,Text,text,states,changes,order,errors,page,installNotesLifecycleFlush,createNotesStatePublisher,Y,readOnly,onChangeThrows,visibility:value=>visibility=value});
  const type=value=>{for(const key of value)root.dispatchEvent(new page.KeyboardEvent("keydown",{key,bubbles:true,cancelable:true}));};
  const pagehide=()=>page.dispatchEvent(new page.PageTransitionEvent("pagehide"));
  const changeVisibility=value=>{visibility=value;root.dispatchEvent(new page.Event("visibilitychange"));};
  const restored=content=>{const copy=new Y.Doc();try{Y.applyUpdate(copy,Buffer.from(content,"base64"));return copy.getMap("values").get("primary-text").toString();}finally{copy.destroy();}};
  return {...api,page,root,entry,text,history,states,changes,order,errors,saved,type,pagehide,changeVisibility,restored,paint,detach:api.dispose,
    dispose(){api.dispose();history.destroy();doc.destroy();dom.window.close();}};
}

test("immediate first-frame text then pagehide emits native bytes before the older host autosave listener",()=>{
  const f=fixture();try{
    f.type("Lobby inspection");assert.equal(f.text.toString(),"Lobby inspection");assert.equal(f.changes.length,0);assert.equal(f.getState().pendingNativeChanges,true);
    f.pagehide();assert.deepEqual(f.order,["native-change","autosave"]);assert.equal(f.saved.length,1);assert.equal(f.restored(f.saved[0]),"Lobby inspection");
    assert.equal(f.getState().pendingNativeChanges,false);f.paint();assert.equal(f.states.at(-1).pendingNativeChanges,false);
    f.history.stopCapturing();f.history.undo();assert.equal(f.text.toString(),"");f.history.redo();assert.equal(f.text.toString(),"Lobby inspection");
  }finally{f.dispose();}
});

test("pending native text does not consume keyboard activation inside a formatting toolbar",()=>{
  const f=fixture();try{
    const toolbar=f.root.createElement("div"),button=f.root.createElement("button");toolbar.setAttribute("role","toolbar");toolbar.setAttribute("data-notes-selection-owner","fixture");toolbar.append(button);f.root.body.append(toolbar);button.focus();
    for(const key of ["Enter","x","Backspace"])button.dispatchEvent(new f.page.KeyboardEvent("keydown",{key,bubbles:true,cancelable:true}));
    assert.equal(f.text.toString(),"");assert.equal(f.entry.changed,false);assert.deepEqual(f.changes,[]);
  }finally{f.dispose();}
});

test("hidden visibility serializes before document autosave, visible visibility and repeated exit do not duplicate bytes",()=>{
  const f=fixture();try{
    f.type("Inspection checklist");f.changeVisibility("visible");assert.deepEqual(f.order,[]);assert.equal(f.getState().pendingNativeChanges,true);
    f.changeVisibility("hidden");assert.deepEqual(f.order,["native-change","autosave"]);assert.equal(f.restored(f.saved[0]),"Inspection checklist");
    f.pagehide();f.changeVisibility("hidden");assert.equal(f.changes.length,1);f.paint();assert.equal(f.states.at(-1).pendingNativeChanges,false);
  }finally{f.dispose();}
});

test("untouched, readonly and non-input native updates never emit a blank or external snapshot on exit",()=>{
  for(const mode of ["untouched","readonly","external"]){const f=fixture({readOnly:mode==="readonly"});try{
    if(mode==="readonly")f.type("blocked");if(mode==="external")f.changedWithoutInput();
    f.pagehide();f.changeVisibility("hidden");assert.deepEqual(f.changes,[]);assert.deepEqual(f.saved,[]);assert.equal(f.getState().pendingNativeChanges,false);
    if(mode!=="external")assert.equal(f.text.toString(),"");
  }finally{f.dispose();}}
});

test("removed lifecycle capture listeners cannot serialize after disposal",()=>{
  const f=fixture();try{
    f.type("Unsaved fixture");f.detach();f.pagehide();f.changeVisibility("hidden");assert.deepEqual(f.changes,[]);assert.deepEqual(f.saved,[]);assert.deepEqual(f.order,["autosave","autosave"]);
  }finally{f.dispose();}
});

test("a failed host serialization callback retains native pending state and bytes for retry",()=>{
  const f=fixture({onChangeThrows:true});try{
    f.type("Keep this draft");f.pagehide();assert.equal(f.errors.length,1);assert.equal(f.getState().pendingNativeChanges,true);f.paint();assert.equal(f.states.at(-1).pendingNativeChanges,true);
    assert.equal(f.text.toString(),"Keep this draft");assert.equal(f.history.undoStack.length,1);assert.deepEqual(f.saved,[]);
  }finally{f.dispose();}
});
