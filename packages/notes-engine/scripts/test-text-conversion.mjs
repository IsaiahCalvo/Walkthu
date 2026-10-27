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
const conversionCode=ts.transpileModule(await readFile(new URL("../src/text-conversion.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {notesTextConversionTarget}=await import(data(conversionCode));

const source=await readFile(new URL("../src/index.ts",import.meta.url),"utf8");
const ast=ts.createSourceFile("index.ts",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const declarations=new Map();
function collect(node) {
  if(ts.isVariableDeclaration(node) && ts.isIdentifier(node.name))declarations.set(node.name.text,node.initializer);
  ts.forEachChild(node,collect);
}
collect(ast);
const extract=name=>ts.transpileModule(`const ${name}=${declarations.get(name).getText(ast)};`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const bridgeSource=await readFile(new URL("../src/text-selection.ts",import.meta.url),"utf8");
const bridgeCode=ts.transpileModule(bridgeSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {refreshNotesTextSelection}=await import(`data:text/javascript;base64,${Buffer.from(bridgeCode).toString("base64")}`);
const editCode=ts.transpileModule(await readFile(new URL("../src/edit-selection.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
const {captureNotesEditSelection,remapNotesEditSelection}=new Function("TextSelection",`${editCode}\nreturn {captureNotesEditSelection,remapNotesEditSelection};`)(class TextSelection{});
const notesModelAlignment=model=>model?.props?.alignment ?? "left",notesAlignment=value=>["center","right"].includes(value) ? value : "left";
globalThis.Node ??= {DOCUMENT_POSITION_PRECEDING:2};

function fixture({readOnly=false,start="second",end=start,reversed=false,existingBlock=false,foreign=false,table=false,nativeTool="default",listTypes={}}={}) {
  const doc=new Y.Doc(),rows=doc.getMap("blocks"),order=doc.getArray("order");
  const children=["first","second","third"].map(id=>({id,flavour:listTypes[id] ? "affine:list" : "affine:paragraph",props:{type:listTypes[id] ?? "text",text:new Text([{insert:id.slice(0,2),attributes:{bold:true,color:"#3b82f6"}},{insert:id.slice(2)}]),alignment:"center",...(listTypes[id] ? {checked:true} : {})},children:[],get text(){return this.props.text;}}));
  const record=model=>{const row=new Y.Map();rows.set(model.id,row);row.set("flavour",model.flavour);for(const [key,value] of Object.entries(model.props))row.set(key,value instanceof Text ? value.yText : value);};
  children.forEach(record);order.push(children.map(model=>model.id));
  children.forEach(model=>{model.props.text=new Text(rows.get(model.id).get("text"));});
  const before=Y.encodeStateAsUpdate(doc),history=new Y.UndoManager([rows,order],{trackedOrigins:new Set([doc.clientID])});
  const note={id:"note",children},models=new Map(children.map(model=>[model.id,model])),pendingModels=new Map(),updated=[],focused=[],restored=[],commandCalls=[],toolTransitions=[],transactionErrors=[];
  let transactionDepth=0;
  let serial=0,syncs=0;
  const store={readonly:readOnly,root:{id:"root"},getBlock:id=>models.has(id) ? {model:models.get(id)} : undefined,getParent:()=>note,captureSync:()=>history.stopCapturing(),
    transact(fn){transactionDepth++;try{doc.transact(fn,doc.clientID);}catch(error){transactionErrors.push(error);}finally{transactionDepth--;if(!transactionDepth){for(const [id,model] of pendingModels){
      // Native y2Native publishes a new Text wrapper after Y.Text integration;
      // retaining the detached clone wrapper leaves its length signal at zero.
      model.props.text=new Text(rows.get(id).get("text"));models.set(id,model);
    }pendingModels.clear();}}},
    updateBlock(model,patch){this.transact(()=>{updated.push(model.id);Object.assign(model.props,patch);for(const [key,value] of Object.entries(patch))rows.get(model.id).set(key,value instanceof Text ? value.yText : value);});},
    addBlock(flavour,props,_parent,index){const model={id:`new-${serial++}`,flavour,props,children:[],get text(){return this.props.text;}};this.transact(()=>{pendingModels.set(model.id,model);const position=index ?? children.length;children.splice(position,0,model);record(model);order.insert(position,[model.id]);});return model.id;},
    moveBlocks(blocks,parent){parent.children.push(...blocks);},
    deleteBlock(model){this.transact(()=>{models.delete(model.id);const index=children.indexOf(model);children.splice(index,1);rows.delete(model.id);order.delete(index,1);});}};
  const startNode={blockId:start,compareDocumentPosition:()=>reversed ? 2 : 4},endNode=start === end ? startNode : {blockId:end,compareDocumentPosition:()=>reversed ? 2 : 4};
  const endOffset=start === end ? 3 : 2,range={startContainer:startNode,endContainer:endNode,startOffset:1,endOffset};
  const native={rangeCount:1,anchorNode:reversed ? endNode : startNode,focusNode:reversed ? startNode : endNode,anchorOffset:reversed ? endOffset : 1,focusOffset:reversed ? 1 : endOffset,getRangeAt:()=>range};
  const host={ownerDocument:{getSelection:()=>native},contains:node=>!foreign && [startNode,endNode].includes(node)};
  const std={store,selection:{value:existingBlock ? [{type:"block",blockId:"first"}] : [{type:"text",from:{blockId:"first",index:1,length:2},to:null}],find(){return this.value.find(selection=>selection.type==="text");}},
    range:{getClosestBlock(node){return {blockId:node.blockId,model:table ? {flavour:"affine:table"} : models.get(node.blockId)};},
      rangeToTextSelection(_range,reverse){return {type:"text",from:{blockId:start,index:1,length:2},to:start === end ? null : {blockId:end,index:0,length:2},reverse};},
      syncRangeToTextSelection(_range,reverse){syncs++;std.selection.value=[this.rangeToTextSelection(_range,reverse)];}},
    command:{exec(_command,args){commandCalls.push(args);const selection=std.selection.value[0];const ids=[selection.from?.blockId ?? selection.blockId,selection.to?.blockId ?? selection.from?.blockId ?? selection.blockId];const indexes=ids.map(id=>children.findIndex(model=>model.id===id));return [true,{selectedModels:children.slice(Math.min(...indexes),Math.max(...indexes)+1)}];}}};
  const build=new Function("deps",`
    const {entry,std,host,refreshNotesTextSelection,focused,restored,toolTransitions,Text,captureNotesEditSelection,remapNotesEditSelection,notesModelAlignment,notesAlignment,notesTextConversionTarget}=deps;
    const options={readOnly:deps.readOnly};let disposed=false,active=true,tool="select",subTool=null,settingTool=false;
    std.event={active:true};
    let nativeTool=deps.nativeTool;
    class DefaultTool {static toolName="default";}
    const getGfx=()=>({selection:{editing:false},tool:{currentToolName$:{peek:()=>nativeTool},setTool(Type){nativeTool=Type.toolName;toolTransitions.push(nativeTool);std.selection.value=[];}}}),getSelectedModelsCommand="selected-models";
    const mark=()=>entry.store.captureSync(),state=()=>{},focusBlock=id=>focused.push(id);
    const selectedTable=()=>null,selectedTextModels=()=>selectedModels().filter(model=>["affine:paragraph","affine:list"].includes(model.flavour));
    const restoreEditing=(selection,replacements=new Map())=>{const mapped=selection && remapNotesEditSelection(selection,replacements,id=>entry.store.getBlock(id)?.model.text?.length);if(!mapped)return false;std.selection.value=[{type:"text",...mapped}];restored.push(mapped);return true;};
    const primaryNote=()=>{throw new Error("Unexpected append instead of text conversion");};
    ${extract("CAPABILITIES")}
    ${extract("selectedModels")}
    ${extract("insertText")}
    ${extract("execute")}
    return {execute,getState:()=>({tool,subTool})};
  `);
  const saved=()=>order.toArray().map(id=>{const row=rows.get(id);return {id,flavour:row.get("flavour"),type:row.get("type"),alignment:row.get("alignment"),checked:row.get("checked"),text:row.get("text").toDelta()};});
  return {...build({entry:{store},std,host,refreshNotesTextSelection,focused,restored,toolTransitions,Text,captureNotesEditSelection,remapNotesEditSelection,notesModelAlignment,notesAlignment,notesTextConversionTarget,readOnly,nativeTool}),std,host,children,updated,focused,restored,toolTransitions,transactionErrors,commandCalls,doc,history,before,saved,get syncs(){return syncs;}};
}

test("rapid caret-to-Title refreshes stale native state and converts the actual second paragraph",()=>{
  const editor=fixture();assert.equal(editor.execute("insert-title"),true);
  assert.equal(editor.syncs,1);assert.deepEqual(editor.updated,["second"]);
  assert.equal(editor.children[0].props.type,"text");assert.equal(editor.children[1].props.type,"h1");
  assert.equal(editor.children.length,3);assert.deepEqual(editor.getState(),{tool:"text",subTool:"title"});
  assert.deepEqual(editor.restored[0],{from:{blockId:"second",index:1,length:2},to:null,reverse:false});assert.deepEqual(editor.focused,[]);
});

test("backward multi-block range converts every paragraph in native document order and keeps its text",()=>{
  const editor=fixture({start:"first",end:"third",reversed:true});
  assert.equal(editor.execute("list-bullet"),true);
  assert.equal(editor.std.selection.value[0].reverse,true);
  assert.deepEqual(editor.children.map(model=>model.flavour),["affine:list","affine:list","affine:list"]);
  assert.deepEqual(editor.children.map(model=>model.props.text.toString()),["first","second","third"]);
  assert.deepEqual(editor.focused,[]);
  assert.deepEqual(editor.restored[0],{from:{blockId:editor.children[0].id,index:1,length:2},to:{blockId:editor.children[2].id,index:0,length:2},reverse:true});
  assert.deepEqual(editor.children.map(model=>model.props.alignment),["center","center","center"]);
  assert.deepEqual(editor.transactionErrors,[]);
  assert.deepEqual(editor.commandCalls[0],{types:["text","block"],mode:"flat"});
});

test("readonly public conversion does not synchronize selection or change content",()=>{
  const editor=fixture({readOnly:true});assert.equal(editor.execute("insert-title"),false);
  assert.equal(editor.syncs,0);assert.deepEqual(editor.updated,[]);
  assert.deepEqual(editor.children.map(model=>model.props.type),["text","text","text"]);
});

test("alignment applies to every paragraph in the current range while preserving the endpoints",()=>{
  const editor=fixture({start:"first",end:"third",reversed:true});
  assert.equal(editor.execute("align-right"),true);
  assert.deepEqual(editor.children.map(model=>model.props.alignment),["right","right","right"]);
  assert.deepEqual(editor.updated,["first","second","third"]);assert.equal(editor.restored[0].reverse,true);
  assert.deepEqual(editor.restored[0].from,{blockId:"first",index:1,length:2});
});

test("readonly alignment commands leave selection and all paragraph properties untouched",()=>{
  const editor=fixture({readOnly:true});
  for(const command of ["align-left","align-center","align-right"])assert.equal(editor.execute(command),false);
  assert.equal(editor.syncs,0);assert.deepEqual(editor.updated,[]);assert.deepEqual(editor.restored,[]);
  assert.deepEqual(editor.children.map(model=>model.props.alignment),["center","center","center"]);
});

test("quick Checklist leaves an active drawing tool after capturing the paragraph and restores its selected characters",()=>{
  const editor=fixture({nativeTool:"brush"});assert.equal(editor.execute("list-check"),true);
  assert.deepEqual(editor.toolTransitions,["default"]);assert.equal(editor.children[1].flavour,"affine:list");assert.equal(editor.children[1].props.type,"todo");
  assert.deepEqual(editor.std.selection.value[0].from,{blockId:editor.children[1].id,index:1,length:2});assert.equal(editor.children.length,3);
});

test("paragraph-to-checklist replacement waits for native model publication and deletes its source exactly once",()=>{
  const editor=fixture();assert.equal(editor.execute("list-check"),true);
  assert.deepEqual(editor.children.map(model=>[model.flavour,model.text.toString()]),[["affine:paragraph","first"],["affine:list","second"],["affine:paragraph","third"]]);
  assert.equal(editor.std.selection.value[0].from.blockId,editor.children[1].id);assert.deepEqual(editor.transactionErrors,[]);
});

test("the DOM bridge leaves block selections, table cells and foreign ranges unchanged",()=>{
  for(const options of [{existingBlock:true},{table:true},{foreign:true},{readOnly:true}]) {
    const editor=fixture(options),before=editor.std.selection.value;
    assert.equal(refreshNotesTextSelection(editor.std,editor.host),false);
    assert.equal(editor.syncs,0);assert.equal(editor.std.selection.value,before);
  }
});

test("same Checklist, bullet and numbered choices remove the list while keeping native marks, alignment and caret",()=>{
  for(const [command,type] of [["list-check","todo"],["list-bullet","bulleted"],["list-number","numbered"]]) {
    const editor=fixture({listTypes:{second:type},reversed:true}),before=editor.saved();
    assert.equal(editor.execute(command),true);const after=editor.saved();
    assert.equal(editor.children[1].flavour,"affine:paragraph");assert.equal(editor.children[1].props.type,"text");
    assert.deepEqual(after[1].text,before[1].text);assert.equal(after[1].alignment,"center");assert.equal(after[1].checked,undefined);
    assert.deepEqual(editor.getState(),{tool:"text",subTool:"body"});assert.equal(editor.restored[0].reverse,true);
    assert.deepEqual(editor.restored[0].from,{blockId:editor.children[1].id,index:1,length:2});assert.equal(editor.children.length,3);
    assert.equal(editor.history.undoStack.length,1);editor.history.undo();assert.deepEqual(editor.saved(),before);
    editor.history.redo();assert.deepEqual(editor.saved(),after);assert.deepEqual(editor.transactionErrors,[]);
  }
});

test("a uniformly matching backward list range toggles off every item in one undo step",()=>{
  const editor=fixture({start:"first",end:"third",reversed:true,listTypes:{first:"todo",second:"todo",third:"todo"}}),before=editor.saved();
  assert.equal(editor.execute("list-check"),true);assert.deepEqual(editor.children.map(model=>model.flavour),["affine:paragraph","affine:paragraph","affine:paragraph"]);
  assert.equal(editor.restored[0].reverse,true);assert.equal(editor.restored[0].to.blockId,editor.children[2].id);
  assert.deepEqual(editor.saved().map(model=>model.text),before.map(model=>model.text));assert.equal(editor.history.undoStack.length,1);
  editor.history.undo();assert.deepEqual(editor.saved(),before);
});

test("mixed lists and paragraphs apply the requested list uniformly instead of toggling a subset off",()=>{
  const editor=fixture({start:"first",end:"third",listTypes:{first:"todo",third:"numbered"}}),before=editor.saved();
  assert.equal(editor.execute("list-check"),true);assert.deepEqual(editor.children.map(model=>[model.flavour,model.props.type]),[["affine:list","todo"],["affine:list","todo"],["affine:list","todo"]]);
  assert.deepEqual(editor.saved().map(model=>model.text),before.map(model=>model.text));assert.deepEqual(editor.children.map(model=>model.props.alignment),["center","center","center"]);
  assert.equal(editor.children[0].props.checked,true);assert.equal(editor.history.undoStack.length,1);editor.history.undo();assert.deepEqual(editor.saved(),before);
});

test("list removal moves nested children to the replacement paragraph",()=>{
  const editor=fixture({listTypes:{second:"todo"}}),child={id:"nested",flavour:"affine:list",props:{type:"bulleted",alignment:"right"},children:[]};editor.children[1].children.push(child);
  assert.equal(editor.execute("list-check"),true);assert.deepEqual(editor.children[1].children,[child]);assert.equal(editor.children[1].flavour,"affine:paragraph");
});

test("readonly same-list commands leave native bytes, history and selection untouched",()=>{
  for(const [command,type] of [["list-check","todo"],["list-bullet","bulleted"],["list-number","numbered"]]) {
    const editor=fixture({readOnly:true,listTypes:{second:type}}),selection=editor.std.selection.value;
    assert.equal(editor.execute(command),false);assert.deepEqual(Y.encodeStateAsUpdate(editor.doc),editor.before);
    assert.equal(editor.std.selection.value,selection);assert.equal(editor.history.undoStack.length,0);assert.deepEqual(editor.restored,[]);
  }
});
