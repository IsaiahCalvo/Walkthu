import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source=await readFile(new URL("../src/readonly-input.ts",import.meta.url),"utf8");
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {readonlyKeyPolicy,guardReadonlyInput,guardReadonlyBarePointer,guardNotesMediaKeyboard}=await import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`);
const key=(value,patch={})=>({key:value,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...patch});
const documentMode={canvas:false},canvasMode={canvas:true};

test("readonly blocks native direct text mutation and history shortcuts",()=>{
  for(const value of ["Delete","Backspace","Enter","a","["])assert.equal(readonlyKeyPolicy(key(value),documentMode),"block");
  for(const value of ["d","v","x","z","y","b","i","u","g"])assert.equal(readonlyKeyPolicy(key(value,{ctrlKey:true}),canvasMode),"block");
});
test("readonly retains selection, copy, viewport and browser navigation",()=>{
  for(const value of ["a","c","+","-","=","0","f","p","l","r"])assert.equal(readonlyKeyPolicy(key(value,{ctrlKey:true}),documentMode),"allow");
  for(const value of ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End","PageDown","Escape"])assert.equal(readonlyKeyPolicy(key(value),documentMode),"allow");
  assert.equal(readonlyKeyPolicy(key(" "),documentMode),"navigation");
  assert.equal(readonlyKeyPolicy(key("l",{ctrlKey:true,shiftKey:true}),documentMode),"block");
  assert.equal(readonlyKeyPolicy(key("q",{ctrlKey:true}),documentMode),"block");
  for(const value of ["h","v"," "])assert.equal(readonlyKeyPolicy(key(value),canvasMode),"allow");
  for(const value of ["0","1","2"])assert.equal(readonlyKeyPolicy(key(value,{altKey:true}),canvasMode),"allow");
});
test("readonly Tab and canvas arrows suppress native mutation without preventing browser navigation",()=>{
  for(const [value,context] of [["Tab",documentMode],["Tab",canvasMode],[" ",documentMode],["ArrowLeft",canvasMode]]) {
    const event=new Event("keydown",{cancelable:true});Object.assign(event,key(value));
    let blockedNative=false;event.stopImmediatePropagation=()=>{blockedNative=true;};
    assert.equal(guardReadonlyInput(event,context),true);assert.equal(blockedNative,true);assert.equal(event.defaultPrevented,false);
  }
});
test("readonly beforeinput, cut, paste and drop stop before native handlers",()=>{
  for(const name of ["beforeinput","cut","paste","drop"]) {
    const target=new EventTarget(),event=new Event(name,{cancelable:true});let mutations=0;
    target.addEventListener(name,value=>guardReadonlyInput(value,documentMode));
    target.addEventListener(name,()=>mutations++);
    target.dispatchEvent(event);assert.equal(mutations,0);assert.equal(event.defaultPrevented,true);
  }
});
test("readonly Delete stops native Y.Text join before later readonly Store failure",()=>{
  const target=new EventTarget(),event=new Event("keydown",{cancelable:true});Object.assign(event,key("Delete"));let text="Alpha";
  target.addEventListener("keydown",value=>guardReadonlyInput(value,documentMode));
  target.addEventListener("keydown",()=>{text+="Beta";throw new Error("Cannot modify readonly");});
  target.dispatchEvent(event);assert.equal(text,"Alpha");assert.equal(event.defaultPrevented,true);
});
test("readonly bare-blank gesture blocks native synthesized click without preventing browser defaults",()=>{
  const blocked=new Set(),target=new EventTarget();let nativeEvents=0;
  for(const name of ["pointerdown","pointerup"]) {
    target.addEventListener(name,event=>guardReadonlyBarePointer(event,blocked,event.type==="pointerdown"));
    target.addEventListener(name,()=>nativeEvents++);
    const event=new Event(name,{cancelable:true});Object.assign(event,{pointerId:7});
    target.dispatchEvent(event);assert.equal(event.defaultPrevented,false);
  }
  assert.equal(nativeEvents,0);assert.equal(blocked.size,0);
});
test("readonly text-origin selection ending in blank space and unrelated pointers remain native",()=>{
  const blocked=new Set();let stopped=0;
  const event=(type,pointerId)=>({type,pointerId,stopImmediatePropagation:()=>stopped++});
  assert.equal(guardReadonlyBarePointer(event("pointerdown",1),blocked,false),false);
  assert.equal(guardReadonlyBarePointer(event("pointerup",1),blocked,true),false);
  assert.equal(guardReadonlyBarePointer(event("pointerdown",2),blocked,true),true);
  assert.equal(guardReadonlyBarePointer(event("pointerup",3),blocked,true),false);
  assert.equal(guardReadonlyBarePointer(event("pointercancel",2),blocked,false),true);
  assert.equal(guardReadonlyBarePointer(event("pointerup",2),blocked,false),false);
  assert.equal(stopped,2);assert.equal(blocked.size,0);
});


test("media keys reach player target handlers but never document canvas keymaps",async()=>{
  const {JSDOM}=await import("jsdom"),dom=new JSDOM("<div id='host'><audio controls></audio><video controls></video></div>");
  const original=Object.getOwnPropertyDescriptor(globalThis,"Element");
  Object.defineProperty(globalThis,"Element",{value:dom.window.Element,configurable:true});
  try{
    const doc=dom.window.document,host=doc.getElementById("host");
    for(const tag of ["audio","video"])for(const name of ["keydown","keyup","keypress"])for(const value of [" ","ArrowLeft","ArrowRight","Delete","Backspace","Tab"]){
      const player=doc.querySelector(tag),event=new dom.window.KeyboardEvent(name,{key:value,bubbles:true,cancelable:true});
      let targetEvents=0,nativeMutations=0;
      const readonlyCapture=event=>guardReadonlyInput(event,canvasMode),targetHandler=()=>targetEvents++,nativeHandler=()=>nativeMutations++;
      doc.addEventListener(name,readonlyCapture,true);player.addEventListener(name,targetHandler);
      host.addEventListener(name,guardNotesMediaKeyboard);doc.addEventListener(name,nativeHandler);
      player.dispatchEvent(event);
      assert.equal(targetEvents,1);assert.equal(nativeMutations,0);assert.equal(event.defaultPrevented,false);
      doc.removeEventListener(name,readonlyCapture,true);player.removeEventListener(name,targetHandler);
      host.removeEventListener(name,guardNotesMediaKeyboard);doc.removeEventListener(name,nativeHandler);
    }
    assert.equal(guardNotesMediaKeyboard(new dom.window.Event("pointerdown")),false);
    assert.equal(guardNotesMediaKeyboard(new dom.window.Event("keydown")),false);
  }finally{if(original)Object.defineProperty(globalThis,"Element",original);else delete globalThis.Element;dom.window.close();}
});
