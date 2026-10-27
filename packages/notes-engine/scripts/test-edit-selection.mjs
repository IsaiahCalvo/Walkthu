import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source=await readFile(new URL("../src/edit-selection.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
class TextSelection {
  constructor(value){Object.assign(this,value);}
}
const helpers=new Function("TextSelection","getRichTextByModel",`${code}\nreturn {copyNotesEditSelection,remapNotesEditSelection,captureNotesEditSelection,restoreNotesEditSelection,notesCaretShift,revealNotesEditingCaret};`)(TextSelection,(std,id)=>std.views.get(id));
const {copyNotesEditSelection,remapNotesEditSelection,restoreNotesEditSelection,notesCaretShift,revealNotesEditingCaret}=helpers;

test("paragraph/list replacement preserves backward multi-block endpoints and does not mutate the held range",()=>{
  const held={from:{blockId:"first",index:3,length:5},to:{blockId:"third",index:0,length:4},reverse:true};
  const copied=copyNotesEditSelection(held);copied.from.index=7;assert.equal(held.from.index,3);
  const mapped=remapNotesEditSelection(held,new Map([["first","list-a"],["third","list-c"]]),id=>({"list-a":12,"list-c":8})[id]);
  assert.deepEqual(mapped,{from:{blockId:"list-a",index:3,length:5},to:{blockId:"list-c",index:0,length:4},reverse:true});
  assert.equal(held.from.blockId,"first");assert.equal(held.to.blockId,"third");
});

test("caret and selected characters clamp safely when undo or replacement changes text length",()=>{
  for(const value of [
    {from:{blockId:"body",index:6,length:0},to:null},
    {from:{blockId:"body",index:2,length:20},to:null},
  ]) {
    const mapped=remapNotesEditSelection(value,new Map(),()=>4);
    assert.deepEqual(mapped.from,{blockId:"body",index:Math.min(value.from.index,4),length:value.from.index>4 ? 0 : 2});
  }
  assert.equal(remapNotesEditSelection({from:{blockId:"deleted",index:0,length:0},to:null},new Map(),()=>undefined),undefined);
  assert.equal(remapNotesEditSelection({from:{blockId:"present",index:0,length:1},to:{blockId:"deleted",index:0,length:1}},new Map(),id=>id==="present" ? 4 : undefined),undefined);
});

test("restoration focuses the real native editor and retains selected characters and reverse direction",()=>{
  const focused=[],ranges=[],directions=[],inlineRanges=[];
  const native={setBaseAndExtent:(...value)=>directions.push(value)};
  const views=new Map(["a","c"].map(id=>[id,{inlineEditor:{rootElement:{isConnected:true,ownerDocument:{getSelection:()=>native},focus:options=>focused.push({id,options})},setInlineRange:value=>inlineRanges.push(value)}}]));
  const range={startContainer:"start-node",startOffset:3,endContainer:"end-node",endOffset:5};
  const std={views,event:{active:false},selection:{create:(Type,value)=>new Type(value),setGroup(_group,value){this.value=value;}},range:{textSelectionToRange:()=>range,set:value=>ranges.push(value)}};
  const held={from:{blockId:"a",index:3,length:7},to:{blockId:"c",index:0,length:5},reverse:true};
  assert.equal(restoreNotesEditSelection(std,held),true);
  assert.deepEqual(focused,[{id:"a",options:{preventScroll:true}}]);assert.equal(std.event.active,true);
  assert.deepEqual(std.selection.value[0].from,held.from);assert.deepEqual(std.selection.value[0].to,held.to);
  assert.deepEqual(directions,[["end-node",5,"start-node",3]]);assert.deepEqual(ranges,[range]);assert.deepEqual(inlineRanges,[]);
  assert.equal(restoreNotesEditSelection(std,{from:{blockId:"c",index:2,length:4},to:null}),true);
  assert.equal(focused.at(-1).id,"c");assert.deepEqual(inlineRanges,[{index:2,length:4}]);
  assert.equal(restoreNotesEditSelection(std,held,false),true);assert.equal(focused.length,2);assert.equal(std.selection.value[0].reverse,true);
});

test("a replacement whose DOM has not rendered retains native endpoints without focusing a detached element",()=>{
  let focused=false;
  const std={views:new Map([["new-list",{inlineEditor:{rootElement:{isConnected:false,focus:()=>focused=true}}}]]),event:{active:false},selection:{create:(Type,value)=>new Type(value),setGroup(_group,value){this.value=value;}},range:{textSelectionToRange:()=>null}};
  assert.equal(restoreNotesEditSelection(std,{from:{blockId:"new-list",index:4,length:3},to:null}),false);
  assert.equal(focused,false);assert.deepEqual(std.selection.value[0].from,{blockId:"new-list",index:4,length:3});
});

test("immediate and async DOM restoration retain keyboard owner despite native selection autofocus",()=>{
  const focus=[],root={},document={activeElement:null};
  const owner={isConnected:true,closest:()=>owner,focus:options=>{document.activeElement=owner;focus.push({target:"toolbar",options});}};
  const native={setBaseAndExtent(){document.activeElement=root;}};document.getSelection=()=>native;document.activeElement=owner;
  Object.assign(root,{isConnected:true,ownerDocument:document,focus:options=>{document.activeElement=root;focus.push({target:"editor",options});}});
  const range={startContainer:{},startOffset:0,endContainer:{},endOffset:5};
  const rich={inlineEditor:{rootElement:root,setInlineRange(){document.activeElement=root;}}};
  const std={host:{ownerDocument:document,contains:()=>true},views:new Map([["body",rich]]),event:{active:true},selection:{create:(Type,value)=>new Type(value),setGroup(_group,value){this.value=value;}},range:{textSelectionToRange:()=>range,set(){document.activeElement=root;}}};
  const held={from:{blockId:"body",index:0,length:5},to:null,reverse:true};
  assert.equal(restoreNotesEditSelection(std,held,false),true);assert.equal(document.activeElement,owner);assert.equal(focus.at(-1).target,"toolbar");
  document.activeElement=root;assert.equal(restoreNotesEditSelection(std,held,false,owner),true);assert.equal(document.activeElement,owner);
  assert.equal(restoreNotesEditSelection(std,held,true),true);assert.equal(document.activeElement,root);assert.equal(focus.at(-1).target,"editor");
});

test("caret visibility uses the current zoom and outer scale without fitting the canvas",()=>{
  const visible={left:20,top:20,right:320,bottom:420};
  assert.deepEqual(notesCaretShift({left:25,top:25,right:26,bottom:42},visible,1),[0,0]);
  assert.deepEqual(notesCaretShift({left:350,top:450,right:352,bottom:472},visible,2),[16,26]);
  assert.deepEqual(notesCaretShift({left:10,top:8,right:11,bottom:28},visible,.5),[-20,-24]);
  assert.deepEqual(notesCaretShift({left:NaN,top:0,right:0,bottom:0},visible,1),[0,0]);
});

test("shrinking the visual viewport reveals an owned touch caret above the keyboard accessory",()=>{
  const node={},calls=[];
  const window={matchMedia:()=>({matches:true}),visualViewport:{offsetLeft:0,offsetTop:0,width:390,height:420},innerWidth:390,innerHeight:844};
  const root={defaultView:window,getSelection:()=>({focusNode:node,focusOffset:5,rangeCount:1}),createRange:()=>({setStart(){},collapse(){},getBoundingClientRect:()=>({left:100,top:500,right:101,bottom:520,height:20})})};
  const host={ownerDocument:root,contains:value=>value===node,getBoundingClientRect:()=>({left:20,top:150,right:360,bottom:800,width:340,height:650})};
  const viewport={zoom:1.5,viewScale:1,centerX:400,centerY:600,setViewport:(...value)=>calls.push(value)};
  revealNotesEditingCaret(host,viewport);
  assert.deepEqual(calls,[[1.5,[400,600+(520-312)/1.5],false]]);
  root.getSelection=()=>({focusNode:{},focusOffset:0,rangeCount:1});revealNotesEditingCaret(host,viewport);assert.equal(calls.length,1);
});

test("Safari keyboard scroll keeps the caret in the short canvas without changing zoom",()=>{
  const node={},calls=[];
  const window={scrollX:0,scrollY:247,matchMedia:()=>({matches:true}),visualViewport:{pageLeft:0,pageTop:246.5,offsetLeft:0,offsetTop:246.5,width:1180,height:266}};
  const root={defaultView:window,getSelection:()=>({focusNode:node,focusOffset:5,rangeCount:1}),createRange:()=>({setStart(){},collapse(){},getBoundingClientRect:()=>({left:100,top:220,right:101,bottom:256,height:36})})};
  const host={ownerDocument:root,contains:value=>value===node,getBoundingClientRect:()=>({left:0,top:95.5,right:1180,bottom:245.5,width:1180,height:150})};
  const viewport={zoom:1.71,viewScale:1,centerX:400,centerY:600,setViewport:(...value)=>calls.push(value)};
  revealNotesEditingCaret(host,viewport);
  assert.equal(calls.length,1);assert.equal(calls[0][0],1.71);assert.ok(calls[0][1][1]>600);
});
