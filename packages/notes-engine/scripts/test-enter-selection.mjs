import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as Y from "yjs";

const require=createRequire(import.meta.url),data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const installed=entry=>pathToFileURL(require.resolve(entry).replace("/src/","/dist/").replace(/\.ts$/,".js"));
const nativeText=(await readFile(new URL("./reactive/text/text.js",installed("@blocksuite/store")),"utf8"))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'@preact/signals-core'",JSON.stringify(import.meta.resolve("@preact/signals-core")))
  .replace("'yjs'",JSON.stringify(import.meta.resolve("yjs")));
const {Text}=await import(data(nativeText));
const compiler={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext};
const compile=source=>ts.transpileModule(source,{compilerOptions:compiler}).outputText;
function declarations(source){const ast=ts.createSourceFile("source.ts",source,ts.ScriptTarget.Latest,true),found=new Map();function visit(node){if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name))found.set(node.name.text,node.initializer);if(ts.isFunctionDeclaration(node)&&node.name)found.set(node.name.text,node);ts.forEachChild(node,visit);}visit(ast);return {ast,found};}
const engine=declarations(await readFile(new URL("../src/index.ts",import.meta.url),"utf8"));
const extract=name=>compile(`const ${name}=${engine.found.get(name).getText(engine.ast)};`);
async function nativeDeclaration(entry,file,name,factory=false){const {ast,found}=declarations(await readFile(new URL(file,installed(entry)),"utf8"));const node=found.get(name);assert.ok(node,`Installed ${name} must exist`);return compile(`const ${factory ? name+"Factory" : name}=${(factory ? node.arguments[0] : node).getText(ast)};`);}
const nativeCode=(await Promise.all([
  nativeDeclaration("@blocksuite/affine-block-paragraph","./paragraph-keymap.js","ParagraphKeymapExtension",true),
  nativeDeclaration("@blocksuite/affine-block-list","./list-keymap.js","ListKeymapExtension",true),
  nativeDeclaration("@blocksuite/affine-block-paragraph","./commands/add-paragraph.js","addParagraphCommand"),
  nativeDeclaration("@blocksuite/affine-block-paragraph","./commands/split-paragraph.js","splitParagraphCommand"),
  nativeDeclaration("@blocksuite/affine-block-list","./commands/split-list.js","splitListCommand"),
])).join("\n");
const stdURL=installed("@blocksuite/std");
const keyboard=(await readFile(new URL("./event/keymap.js",stdURL),"utf8"))
  .replace("import { IS_MAC } from '@blocksuite/global/env';","const IS_MAC=false;")
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'w3c-keyname'",JSON.stringify(import.meta.resolve("w3c-keyname")));
const {bindKeymap}=await import(data(keyboard));
const dispatcherSource=await readFile(new URL("./event/dispatcher.js",stdURL),"utf8"),dispatcherAST=ts.createSourceFile("dispatcher.js",dispatcherSource,ts.ScriptTarget.Latest,true);
let buildScope;function method(node){if(ts.isMethodDeclaration(node)&&node.name.getText(dispatcherAST)==="buildEventScope")buildScope=node.getText(dispatcherAST);ts.forEachChild(node,method);}method(dispatcherAST);assert.ok(buildScope);
const NativeDispatcher=new Function(`return class {${buildScope}};`)();
const bridge=compile(await readFile(new URL("../src/text-selection.ts",import.meta.url),"utf8"));
const {refreshNotesTextSelection}=await import(data(bridge));
globalThis.Node ??= {DOCUMENT_POSITION_PRECEDING:2};

const mediaKeyboardSource=compile(await readFile(new URL("../src/readonly-input.ts",import.meta.url),"utf8")).replace(/^export /gm,"");

function fixture({flavour="affine:paragraph",type="text",text="Inspect lobby",caret=text.length,attributes,foreign=false,blockSelection=false,table=false}={}){
  const doc=new Y.Doc(),texts=doc.getMap("texts"),models=new Map(),focused=[],errors=[];
  class ParagraphBlockModel{}class ListBlockModel{}class CalloutBlockModel{}
  class Element{closest(){return null;}}class HTMLElement extends Element{}
  class KeyboardEvent{}class PointerEvent{}class RichText extends HTMLElement{}
  class TextSelection{constructor(value){Object.assign(this,value);this.type="text";}get blockId(){return this.from.blockId;}}
  const note={id:"note",flavour:"affine:note",role:"hub",children:[]};models.set(note.id,note);
  let serial=0;
  const store={readonly:false,getBlock:id=>{const model=models.get(id);return model ? {model,flavour:model.flavour} : undefined;},getParent:value=>typeof value==="string" ? models.get(value)?.parent : value?.parent,
    captureSync(){},transact:fn=>doc.transact(fn,doc.clientID),
    updateBlock(model,props){if(typeof model==="string")model=models.get(model);Object.assign(model.props,props);},
    addBlock(kind,props={},parent=note,index){
      if(typeof parent==="string")parent=models.get(parent);
      const model=new (kind==="affine:list" ? ListBlockModel : ParagraphBlockModel)();model.id=`block-${serial++}`;model.flavour=kind;model.parent=parent;model.children=[];
      model.props={type:kind==="affine:list" ? "todo" : "text",checked:false,order:null,...props,text:props.text??new Text()};
      Object.defineProperty(model,"text",{get:()=>model.props.text});model.props.type$={get value(){return model.props.type;}};
      texts.set(model.id,model.text.yText);models.set(model.id,model);parent.children.splice(index??parent.children.length,0,model);
      model.inline={getInlineRange:()=>{const selection=std.selection.find(TextSelection);return selection?.blockId===model.id ? {index:selection.from.index,length:selection.from.length} : null;}};
      return model.id;
    },
    deleteBlock(model){model.parent.children.splice(model.parent.children.indexOf(model),1);models.delete(model.id);texts.delete(model.id);},
    moveBlocks(children,parent){for(const model of [...children]){model.parent.children.splice(model.parent.children.indexOf(model),1);parent.children.push(model);model.parent=parent;}},
    getPrev:model=>model.parent.children[model.parent.children.indexOf(model)-1],
  };
  const node={compareDocumentPosition:()=>4,parentElement:null};
  const nativeRange={startContainer:node,endContainer:node},native={rangeCount:1,anchorNode:node,focusNode:node,anchorOffset:caret,focusOffset:caret,getRangeAt:()=>nativeRange};
  const host={store,updateComplete:Promise.resolve(),ownerDocument:{getSelection:()=>native},contains:target=>!foreign && (target===node||target===rich)};
  const std={host,store,event:{active:true},selection:{value:[],find(Type){return this.value.find(item=>item instanceof Type);},create:(Type,value)=>new Type(value),setGroup(_name,value){this.value=value;}},range:{
    getClosestBlock:()=>({model:table ? {flavour:"affine:table"} : initial,blockId:initial.id}),
    rangeToTextSelection:()=>new TextSelection({from:{blockId:initial.id,index:caret,length:0},to:null}),
    syncRangeToTextSelection(){std.selection.setGroup("note",[this.rangeToTextSelection()]);},
  }};
  const initialId=store.addBlock(flavour,{type,text:new Text(text)}),initial=models.get(initialId);
  if(attributes)initial.text.format(0,initial.text.length,attributes);
  std.selection.value=blockSelection ? [{type:"block",blockId:initialId}] : [{type:"surface",blockId:note.id},{type:"cursor",blockId:"surface"}];
  const rich=new RichText();rich.inlineEditor={marks:attributes};rich.closest=()=>rich;node.parentElement=rich;
  const readonlyRoot={getSelection:()=>native,activeElement:null};
  const build=new Function("deps",`
    ${mediaKeyboardSource}
    const {std,entry,host,readonlyRoot,initial,focused,errors,TextSelection,ParagraphBlockModel,ListBlockModel,CalloutBlockModel,Element,HTMLElement,KeyboardEvent,PointerEvent,RichText,refreshNotesTextSelection,bindKeymap}=deps;
    let disposed=false,active=true,token=1,focusSequence=0,pendingFocus=null,input=false,originArmed=false,activePointer=null,inputRevision;
    const options={readOnly:false,onError:error=>errors.push(error)},activate=()=>{},updated=()=>{},state=()=>{},mark=()=>{input=true;focusSequence++;entry.store.captureSync();};
    const HTMLInputElement=class{},HTMLTextAreaElement=class{};
    const getGfx=()=>({selection:{editing:true,has:()=>true}}),enterEditing=()=>{};
    const notesModelAlignment=model=>model?.props?.alignment ?? "left";
    const focusRendered=()=>false,getRichTextByModel=()=>null,renderedRichText=()=>new Promise(()=>{});
    const matchModels=(model,types)=>types.some(Type=>model instanceof Type),getInlineEditorByModel=(_std,id)=>entry.store.getBlock(typeof id==="string" ? id : id.id)?.model.inline;
    const getNextContinuousNumberedLists=()=>[],correctNumberedListsOrderToPrev=()=>{},calculateCollapsedSiblings=()=>[];
    const canDedentListCommand=()=>{},dedentListCommand=()=>{},getTextStyle=Symbol("native-text-style"),IS_MAC=false;
    const focusTextModel=(_std,id,offset=0)=>{focused.push(id);std.selection.setGroup("note",[new TextSelection({from:{blockId:id,index:offset,length:0},to:null})]);};
    ${nativeCode}
    std.command={exec(command,args={}){if(command===getTextStyle)return [true,{textStyle:deps.attributes}];let ok=false,result={};command({std,...args},value=>{ok=true;result={...result,...value};});return [ok,result];},chain(){const steps=[];return {pipe(command,args){steps.push([command,args]);return this;},run(){let result=[false,{}];for(const [command,args] of steps)result=std.command.exec(command,args);return result;}};}};
    ${["notesNativeInputChanged","armNativeInput","armInput","typingAttributes","followNativeEnter","pendingTextInput","pendingEnter","focusBlock","cancelPendingFocus"].map(extract).join("\n")}
    const paragraph=bindKeymap(ParagraphKeymapExtensionFactory(std)),list=bindKeymap(ListKeymapExtensionFactory(std));
    return {arm:armInput,pending:()=>pendingFocus,input:pendingTextInput,focus:focusBlock,paragraph,list,
      readOnly:value=>{options.readOnly=value;entry.store.readonly=value;},setActive:value=>{active=value;std.event.active=value;},
      cancel:()=>{pendingFocus=null;focusSequence++;},dispose:()=>{disposed=true;token++;pendingFocus=null;}};
  `);
  const entry={store,changed:false,nativeRevision:0};doc.on("update",()=>{entry.changed=true;entry.nativeRevision++;});
  const api=build({std,entry,host,readonlyRoot,initial,focused,errors,TextSelection,ParagraphBlockModel,ListBlockModel,CalloutBlockModel,Element,HTMLElement,KeyboardEvent,PointerEvent,RichText,refreshNotesTextSelection,bindKeymap,attributes});
  const dispatcher=new NativeDispatcher();dispatcher.std=std;dispatcher._handlersMap={keyDown:[{flavour:"affine:paragraph",fn:api.paragraph},{flavour:"affine:list",fn:api.list}]};
  async function send(key,{shiftKey=false,capture=true,isComposing=false}={}){
    const event=new KeyboardEvent();Object.assign(event,{key,keyCode:key==="Enter" ? 13 : 0,shiftKey,isComposing,ctrlKey:false,metaKey:false,altKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;},stopPropagation(){}});
    api.input(event);
    if(!event.stopped && capture)api.arm(event);
    if(!event.stopped && std.event.active && !store.readonly && !isComposing){const context={get:()=>({raw:event})};for(const handler of dispatcher.buildEventScope("keyDown",std.selection.value.map(selection=>selection.blockId))??[])if(handler.fn(context))break;}
    await Promise.resolve();await Promise.resolve();return event;
  }
  return {...api,initial,note,std,doc,send,focused,errors,models,dispose(){api.dispose();doc.destroy();}};
}

test("native paragraph/list Enter reproduces missing-selection fallback without capture refresh",async()=>{
  for(const flavour of ["affine:paragraph","affine:list"]){const f=fixture({flavour,type:flavour==="affine:list" ? "todo" : "text"});try{
    assert.equal((await f.send("Enter",{capture:false})).defaultPrevented,false);assert.equal(f.note.children.length,1);
  }finally{f.dispose();}}
});

test("existing paragraph Enter uses native add/split commands and buffers immediate text in the new block",async()=>{
  for(const caret of [13,7]){const f=fixture({caret});try{
    assert.equal((await f.send("Enter")).defaultPrevented,true);assert.equal(f.note.children.length,2);
    for(const key of "Photo ")await f.send(key);
    assert.equal(f.note.children[0].text.toString(),caret===13 ? "Inspect lobby" : "Inspect");
    assert.equal(f.note.children[1].text.toString(),caret===13 ? "Photo " : "Photo  lobby");
    assert.equal(f.pending().id,f.note.children[1].id);assert.equal(f.pending().offset,6);
  }finally{f.dispose();}}
});

test("native checklist, bullet and numbered Enter create distinct items for immediate typing",async()=>{
  for(const type of ["todo","bulleted","numbered"]){const f=fixture({flavour:"affine:list",type});try{
    assert.equal((await f.send("Enter")).defaultPrevented,true);for(const key of "Take a photo")await f.send(key);
    assert.deepEqual(f.note.children.map(model=>model.text.toString()),["Inspect lobby","Take a photo"]);
    assert.deepEqual(f.note.children.map(model=>model.props.type),[type,type]);assert.equal(f.note.children[1].props.checked,false);
  }finally{f.dispose();}}
});

test("pending paragraph/list Enter before DOM render uses native creation and empty-list exit",async()=>{
  for(const flavour of ["affine:paragraph","affine:list"]){const f=fixture({flavour,type:flavour==="affine:list" ? "todo" : "text"});try{
    f.focus(f.initial.id);await f.send("Enter");for(const key of "Photo")await f.send(key);
    assert.deepEqual(f.note.children.map(model=>model.text.toString()),["Inspect lobby","Photo"]);
    await f.send("Enter");await f.send("Enter");
    assert.equal(f.note.children.at(-1).flavour,"affine:paragraph");assert.equal(f.pending().id,f.note.children.at(-1).id);assert.equal(f.errors.length,0);
  }finally{f.dispose();}}
});

test("empty existing checklist Enter exits through the native split-list command",async()=>{
  const f=fixture({flavour:"affine:list",type:"todo",text:""});try{
    assert.equal((await f.send("Enter")).defaultPrevented,true);assert.equal(f.note.children.length,1);assert.equal(f.note.children[0].flavour,"affine:paragraph");
    for(const key of "Body")await f.send(key);assert.equal(f.note.children[0].text.toString(),"Body");
  }finally{f.dispose();}
});

test("ShiftEnter keeps native soft-break behavior and a pending list stays the same marked item",async()=>{
  const f=fixture({flavour:"affine:list",type:"todo",attributes:{bold:true,color:"#d8eee0"}});try{
    assert.equal((await f.send("Enter",{shiftKey:true})).defaultPrevented,false);assert.equal(f.note.children.length,1);
    f.focus(f.initial.id);await f.send("Enter",{shiftKey:true});for(const key of "detail")await f.send(key);
    assert.equal(f.initial.text.toString(),"Inspect lobby\ndetail");assert.equal(f.note.children.length,1);
  }finally{f.dispose();}
});

test("native text marks survive the immediate new-item buffer and Yjs update round trip",async()=>{
  const attributes={bold:true,italic:true,color:"#75ddb7"};for(const pending of [false,true]){const f=fixture({flavour:"affine:list",type:"todo",attributes});try{
    if(pending)f.focus(f.initial.id);
    await f.send("Enter");for(const key of "Photo")await f.send(key);
    assert.deepEqual(f.note.children[1].text.toDelta(),[{insert:"Photo",attributes}]);
    const copy=new Y.Doc();try{Y.applyUpdate(copy,Y.encodeStateAsUpdate(f.doc));assert.deepEqual(copy.getMap("texts").get(f.note.children[1].id).toDelta(),[{insert:"Photo",attributes}]);}finally{copy.destroy();}
  }finally{f.dispose();}}
});

test("foreign, block-selected, table, readonly, inactive and composition ranges cannot trigger the repair",async()=>{
  for(const options of [{foreign:true},{blockSelection:true},{table:true},{readOnly:true},{inactive:true},{composing:true}]){
    const f=fixture(options);try{if(options.readOnly)f.readOnly(true);if(options.inactive)f.setActive(false);
      await f.send("Enter",{isComposing:!!options.composing});assert.equal(f.note.children.length,1);assert.equal(f.pending(),null);
    }finally{f.dispose();}
  }
});

test("canceling pending native Enter prevents subsequent characters and delayed focus",async()=>{
  const f=fixture();try{await f.send("Enter");f.cancel();for(const key of "Photo")await f.send(key);assert.equal(f.note.children[1].text.toString(),"");assert.equal(f.pending(),null);}finally{f.dispose();}
});
