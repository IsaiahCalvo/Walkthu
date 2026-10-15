import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as Y from "yjs";
import { signal } from "@preact/signals-core";

const require=createRequire(import.meta.url);
const data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const installed=entry=>pathToFileURL(require.resolve(entry).replace("/src/","/dist/").replace(/\.ts$/,".js"));
const dependency=entry=>import.meta.resolve(entry);
const storeEntry=installed("@blocksuite/store");
const textSource=(await readFile(new URL("./reactive/text/text.js",storeEntry),"utf8"))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'@preact/signals-core'",JSON.stringify(dependency("@preact/signals-core")))
  .replace("'yjs'",JSON.stringify(dependency("yjs")));
const textURL=data(textSource),{Text}=await import(textURL);
const idsURL=data((await readFile(new URL("./utils/id-generator.js",storeEntry),"utf8"))
  .replace("'lib0/random.js'",JSON.stringify(dependency("lib0/random.js")))
  .replace("'nanoid'",JSON.stringify(dependency("nanoid"))));
const fractionURL=data((await readFile(new URL("./fractional-indexing.js",installed("@blocksuite/affine-shared/utils")),"utf8"))
  .replace("'fractional-indexing'",JSON.stringify(dependency("fractional-indexing"))));
const nativeManagerSource=(await readFile(new URL("./table-data-manager.js",installed("@blocksuite/affine-block-table")),"utf8"))
  .replace("import { generateFractionalIndexingKeyBetween } from '@blocksuite/affine-shared/utils';",`import {generateFractionalIndexingKeyBetween} from ${JSON.stringify(fractionURL)};`)
  .replace("import { nanoid, Text } from '@blocksuite/store';",`import {nanoid} from ${JSON.stringify(idsURL)};import {Text} from ${JSON.stringify(textURL)};`)
  .replace("'@preact/signals-core'",JSON.stringify(dependency("@preact/signals-core")));
const {TableDataManager}=await import(data(nativeManagerSource));
const source=await readFile(new URL("../src/index.ts",import.meta.url),"utf8");
const ast=ts.createSourceFile("index.ts",source,ts.ScriptTarget.Latest,true),declarations=new Map();
function collect(node){if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name))declarations.set(node.name.text,node.initializer);ts.forEachChild(node,collect);}collect(ast);
const extract=name=>ts.transpileModule(`const ${name}=${declarations.get(name).getText(ast)};`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const inputPredicate=ts.transpileModule(ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text === "notesNativeInputChanged").getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const navigation=ts.transpileModule(await readFile(new URL("../src/table-navigation.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {tableTabTarget}=await import(data(navigation));

// Execute the installed TableDataManager/Text unchanged and the adapter's actual
// event/focus closures. Only public Store/view contracts and DOM rendering are
// fixtures; Yjs cell edits, row creation, serialization and history are native.
const mediaKeyboardSource=ts.transpileModule(await readFile(new URL("../src/readonly-input.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^export /gm,"");

function fixture({rows=2,columns=3}={}){
  const doc=new Y.Doc(),rowsY=doc.getMap("rows"),columnsY=doc.getMap("columns"),cellsY=doc.getMap("cells");
  const wrappers=new WeakMap();
  function properties(map,cells=false){
    const values=()=>Object.fromEntries([...map].map(([key,value])=>[key,cells ? {text:wrappers.get(value)??new Text(value)} : value]));
    const value$=signal(values());map.observe(()=>{value$.value=values();});
    const proxy=new Proxy({}, {
      get:(_target,key)=>value$.value[key],ownKeys:()=>Object.keys(value$.value),getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true}),
      set:(_target,key,value)=>{if(cells)wrappers.set(value.text.yText,value.text);map.set(key,cells ? value.text.yText : value);return true;},
      deleteProperty:(_target,key)=>{map.delete(key);return true;},
    });
    return {proxy,value$};
  }
  const r=properties(rowsY),c=properties(columnsY),cells=properties(cellsY,true);
  class TableBlockModel{}
  const model=new TableBlockModel();model.id="table";model.props={rows:r.proxy,rows$:r.value$,columns:c.proxy,columns$:c.value$,cells:cells.proxy,cells$:cells.value$};
  let history;
  const store={readonly:false,transact:fn=>doc.transact(fn,doc.clientID),captureSync:()=>history?.stopCapturing(),getBlock:id=>id===model.id ? {model} : undefined};model.store=store;
  const manager=new TableDataManager(model);manager.addNColumn(columns);manager.addNRow(rows);
  history=new Y.UndoManager([rowsY,columnsY,cellsY],{trackedOrigins:new Set([doc.clientID])});
  const focused=[],ranges=[],selections=[],errors=[],frames=[];
  let ready;const rendering=new Promise(resolve=>{ready=resolve;});
  const readonlyRoot={activeElement:null,defaultView:{requestAnimationFrame:fn=>frames.push(fn)}};
  class Element{owned=false;closest(){return null;}}
  class HTMLElement extends Element{isContentEditable=false;}
  class HTMLInputElement extends HTMLElement{}
  class HTMLTextAreaElement extends HTMLElement{}
  class KeyboardEvent{}
  class PointerEvent{}
  class RichText extends HTMLElement{
    constructor(cell,text){
      super();this.owned=true;this.cell=cell;this.text=text;this.updateComplete=Promise.resolve();this.readonly=false;
      const root=new HTMLElement();root.owned=true;root.isContentEditable=true;root.isConnected=true;root.rich=this;
      root.closest=()=>this;root.focus=options=>{readonlyRoot.activeElement=root;focused.push({cell:cell.key,options});};
      this.inlineEditor={rootElement:root,toDomRange:range=>range.index<=text.length ? {cell:cell.key,...range} : null,setInlineRange:range=>{this.inlineRange=range;}};
    }
    closest(selector){if(selector.includes("rich-text"))return this;if(selector==="affine-table")return view;if(selector.startsWith("td"))return this.cell;return null;}
  }
  let rendered=[];
  const view={model,isConnected:true,owned:true,updateComplete:rendering,querySelectorAll:()=>rendered};
  const host={contains:target=>!!target?.owned};
  readonlyRoot.activeElement=new HTMLElement();
  const std={event:{active:true},view:{getBlock:()=>view},range:{set:range=>ranges.push(range)},selection:{
    create:(_type,value)=>value,setGroup:(_name,value)=>selections.push(value),
  }};
  const build=new Function("deps",`
    ${mediaKeyboardSource}
    const {entry,std,editor,host,readonlyRoot,TableBlockModel,TableDataManager,TableSelection,tableTabTarget,RichText,Element,HTMLElement,HTMLInputElement,HTMLTextAreaElement,KeyboardEvent,PointerEvent,errors}=deps;
    const options={readOnly:false,onError:error=>errors.push(error)};let disposed=false,active=true,token=1,focusSequence=0,pendingFocus=null,input=false,originArmed=false,activePointer=null,inputRevision;
    const ParagraphBlockModel=class{},ListBlockModel=class{};
    const activate=()=>{},state=()=>{},updated=()=>{},mark=()=>{input=true;focusSequence++;entry.store.captureSync();};
    const refreshNotesTextSelection=()=>{throw new Error("Tab must retain table selection");};
    const focusTextModel=()=>{throw new Error("Table navigation must not create a paragraph text selection");};
    const focusBlock=()=>{throw new Error("Table input must retain its native table model");};
    const getComputedStyle=()=>({overflowX:"visible"});
    const getGfx=()=>null;
    const asyncGetRichText=async()=>std.view.getBlock("table").querySelectorAll()[0]?.rich ?? null;
    ${inputPredicate}
    ${["armNativeInput","armInput","pendingTextInput","cancelPendingFocus","navigateTable","tableTab","pendingEnter","focusRendered","tableRichText","renderedRichText","focusTable"].map(extract).join("\n")}
    return {focus:focusTable,pending:()=>pendingFocus,handle:pendingTextInput,tableTab,armInput,cancel:cancelPendingFocus,
      readOnly:value=>{options.readOnly=value;entry.store.readonly=value;},active:value=>{active=value;},invalidate:()=>{token++;pendingFocus=null;focusSequence++;}};
  `);
  const entry={store,changed:false,nativeRevision:0};doc.on("update",()=>{entry.changed=true;entry.nativeRevision++;});
  const api=build({entry,std,editor:{updateComplete:rendering},host,readonlyRoot,TableBlockModel,TableDataManager,TableSelection:class{},tableTabTarget,RichText,Element,HTMLElement,HTMLInputElement,HTMLTextAreaElement,KeyboardEvent,PointerEvent,errors});
  const cell=(row,column)=>{const r=manager.rows$.value[row],c=manager.columns$.value[column];return {key:`${r.rowId}:${c.columnId}`,text:manager.getCell(r.rowId,c.columnId).text};};
  const render=(only)=>{
    rendered=[];
    manager.rows$.value.forEach((row,r)=>manager.columns$.value.forEach((column,c)=>{
      if(only && !only.some(([wantedRow,wantedColumn])=>r===wantedRow && c===wantedColumn))return;
      const current=cell(r,c),element={key:current.key,dataset:{rowId:row.rowId,columnId:column.columnId},parentElement:view};
      element.rich=new RichText(element,current.text);element.querySelector=()=>element.rich;rendered.push(element);
    }));ready();
  };
  async function settle(){for(let n=0;n<12;n++)await Promise.resolve();}
  const send=(key,{shiftKey=false,isComposing=false,ctrlKey=false}={})=>{
    let prevented=false,stopped=false;
    const event=new KeyboardEvent();Object.assign(event,{key,shiftKey,isComposing,ctrlKey,altKey:false,metaKey:false,target:readonlyRoot.activeElement,
      preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;}});
    api.handle(event);
    if(!stopped && host.contains(event.target)){api.armInput(event);api.tableTab(event);}
    return {prevented,stopped};
  };
  return {...api,manager,doc,history,selections,focused,ranges,errors,render,settle,send,cell,readonlyRoot,
    outsideInput:()=>{readonlyRoot.activeElement=new HTMLInputElement();},
    pointerOutside:()=>api.cancel({composedPath:()=>[]}),
    nextFrame:async()=>{frames.splice(0).forEach(fn=>fn());await settle();},
    values:()=>manager.rows$.value.map((_,row)=>manager.columns$.value.map((_,column)=>cell(row,column).text.toString())),
    dispose:()=>{api.invalidate();history.destroy();doc.destroy();}};
}

test("first-frame typing and two Tabs buffer separate native cells and focus the final rendered destination",async()=>{
  const f=fixture();try{
    f.focus("table");for(const key of "Item")assert.deepEqual(f.send(key),{prevented:true,stopped:true});
    assert.deepEqual(f.send("Tab"),{prevented:true,stopped:true});for(const key of "Status")f.send(key);
    f.send("Tab");for(const key of "Owner")f.send(key);
    assert.deepEqual(f.values()[0],["Item","Status","Owner"]);
    assert.deepEqual(f.pending().table,{row:0,column:2});
    f.render();await f.settle();assert.equal(f.pending(),null);
    assert.deepEqual(f.focused.map(item=>item.cell),[f.cell(0,2).key]);assert.deepEqual(f.ranges.at(-1),{cell:f.cell(0,2).key,index:5,length:0});
    assert.deepEqual(f.errors,[]);
  }finally{f.dispose();}
});

test("pending ShiftTab crosses a row boundary and first-cell boundary leaves browser focus navigation",()=>{
  const f=fixture();try{
    f.focus("table",1,0);f.send("Tab",{shiftKey:true});f.send("x");
    assert.equal(f.cell(0,2).text.toString(),"x");assert.deepEqual(f.pending().table,{row:0,column:2});
    f.focus("table");assert.deepEqual(f.send("Tab",{shiftKey:true}),{prevented:false,stopped:true});assert.equal(f.pending(),null);
    assert.deepEqual(f.send("z"),{prevented:false,stopped:false});assert.equal(f.cell(0,0).text.toString(),"");
  }finally{f.dispose();}
});

test("rendered Tab buffers text while its destination cell is still rendering",async()=>{
  const f=fixture();try{
    f.render([[0,0]]);f.focus("table");assert.equal(f.pending(),null);
    assert.deepEqual(f.send("Tab"),{prevented:true,stopped:true});for(const key of "Status")f.send(key);
    f.send("Tab");for(const key of "Owner")f.send(key);
    assert.deepEqual(f.values()[0],["","Status","Owner"]);
    await f.settle();f.render();await f.nextFrame();await f.settle();
    assert.equal(f.pending(),null);assert.equal(f.focused.at(-1).cell,f.cell(0,2).key);assert.equal(f.ranges.at(-1).index,5);
    assert.deepEqual(f.errors,[]);
  }finally{f.dispose();}
});

test("pending last-cell Tab appends a native row and keeps native undo, redo and update bytes",()=>{
  const f=fixture({rows:1,columns:1});try{
    f.focus("table");for(const key of "Item")f.send(key);f.send("Tab");for(const key of "Owner")f.send(key);
    assert.deepEqual(f.values(),[["Item"],["Owner"]]);
    f.history.stopCapturing();f.history.undo();assert.deepEqual(f.values(),[["Item"],[""]]);
    f.history.undo();assert.deepEqual(f.values(),[["Item"]]);
    f.history.redo();f.history.redo();assert.deepEqual(f.values(),[["Item"],["Owner"]]);
    const copy=new Y.Doc();try{Y.applyUpdate(copy,Y.encodeStateAsUpdate(f.doc));assert.equal(copy.getMap("rows").size,2);assert.deepEqual([...copy.getMap("cells").values()].map(text=>text.toString()),["Item","Owner"]);}finally{copy.destroy();}
  }finally{f.dispose();}
});

test("size-limit Tab releases focus without appending a native row",()=>{
  const f=fixture({rows:1000,columns:1});try{
    f.focus("table",999,0);assert.deepEqual(f.send("Tab"),{prevented:false,stopped:true});
    assert.equal(f.pending(),null);assert.equal(f.manager.rows$.value.length,1000);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}
});

test("readonly and inactive pending table input cannot edit, navigate or append",()=>{
  for(const guard of ["readOnly","active"]){const f=fixture({rows:1,columns:1});try{
    f.focus("table");f[guard](guard==="readOnly");
    assert.deepEqual(f.send("x"),{prevented:false,stopped:false});assert.deepEqual(f.send("Tab"),{prevented:false,stopped:false});
    assert.deepEqual(f.values(),[[""]]);assert.equal(f.manager.rows$.value.length,1);assert.deepEqual(f.selections,[]);assert.equal(f.history.undoStack.length,0);
  }finally{f.dispose();}}
});

test("outside pointer, outside input and remount cancellation cannot steal focus or buffer subsequent keys",async()=>{
  for(const cancel of ["pointerOutside","outsideInput","invalidate"]){const f=fixture();try{
    f.focus("table");f.send("I");f[cancel]();assert.deepEqual(f.send("x"),{prevented:false,stopped:false});
    f.render();await f.settle();assert.deepEqual(f.focused,[]);assert.equal(f.cell(0,0).text.toString(),"I");
  }finally{f.dispose();}}
});

test("pending composition and modified shortcuts retain their native behavior",()=>{
  const f=fixture();try{
    f.focus("table");assert.deepEqual(f.send("Tab",{isComposing:true}),{prevented:false,stopped:false});
    assert.deepEqual(f.send("Tab",{ctrlKey:true}),{prevented:false,stopped:false});
    assert.deepEqual(f.values()[0],["","",""]);assert.deepEqual(f.pending().table,{row:0,column:0});
  }finally{f.dispose();}
});

test("first-frame table Enter stays a native cell line break and subsequent Tab advances the cell",()=>{
  const f=fixture();try{
    f.focus("table");for(const key of "Item")f.send(key);assert.deepEqual(f.send("Enter"),{prevented:true,stopped:true});
    for(const key of "detail")f.send(key);f.send("Tab");for(const key of "Status")f.send(key);
    assert.deepEqual(f.values()[0],["Item\ndetail","Status",""]);
    assert.equal(f.manager.rows$.value.length,2);assert.deepEqual(f.pending().table,{row:0,column:1});
  }finally{f.dispose();}
});
