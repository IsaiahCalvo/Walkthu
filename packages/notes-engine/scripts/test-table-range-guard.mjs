import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const require=createRequire(import.meta.url),installed=pathToFileURL(require.resolve("@blocksuite/std").replace("/src/","/dist/").replace(/\.ts$/,".js"));
const diInstalled=pathToFileURL(require.resolve("@blocksuite/global/di").replace("/src/","/dist/").replace(/\.ts$/,".js"));
const {Container,createIdentifier}=await import(diInstalled.href);
const native=ts.createSourceFile("range-manager.js",await readFile(new URL("./inline/range/range-manager.js",installed),"utf8"),ts.ScriptTarget.Latest,true);
let nativeClear,nativeSet;function find(node){if(ts.isMethodDeclaration(node)&&node.name.getText(native)==="clear")nativeClear=node.getText(native);if(ts.isMethodDeclaration(node)&&node.name.getText(native)==="set")nativeSet=node.getText(native);ts.forEachChild(node,find);}find(native);assert.ok(nativeClear);assert.ok(nativeSet);
const lifecycle=ts.createSourceFile("lifecycle-watcher.js",await readFile(new URL("./extension/lifecycle-watcher.js",installed),"utf8"),ts.ScriptTarget.Latest,true);
let nativeSetup;function findSetup(node){if(ts.isMethodDeclaration(node)&&node.name.getText(lifecycle)==="setup")nativeSetup=node.getText(lifecycle);ts.forEachChild(node,findSetup);}findSetup(lifecycle);assert.ok(nativeSetup);
const scope=ts.createSourceFile("std-scope.js",await readFile(new URL("./scope/std-scope.js",installed),"utf8"),ts.ScriptTarget.Latest,true);
let nativeRangeLookup;function findRange(node){if(ts.isGetAccessorDeclaration(node)&&node.name.getText(scope)==="range")nativeRangeLookup=node.getText(scope);ts.forEachChild(node,findRange);}findRange(scope);assert.ok(nativeRangeLookup);
const compiled=ts.transpileModule(await readFile(new URL("../src/table-range-guard.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
const editCompiled=ts.transpileModule(await readFile(new URL("../src/edit-selection.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
const {notesSelectionOwner}=new Function(`${editCompiled}\nreturn {notesSelectionOwner};`)();

function fixture(){
  const cleared=[],blurred=[];let nativeSelection;
  class HTMLElement {
    constructor(name){this.name=name;this.children=new Set();this.isContentEditable=false;this.isConnected=true;}
    contains(node){return node===this || this.children.has(node) || [...this.children].some(child=>child.contains?.(node));}
    closest(selector){return selector.includes("affine-table") ? this.table ?? null : selector.includes("data-notes-selection-owner") && this.selectionOwner ? this : null;}
    getAttribute(name){return name==="data-block-id" ? this.id : null;}
    blur(){blurred.push(this.name);if(document.activeElement===this)document.activeElement=body;}
    focus(){document.activeElement=this;}
  }
  const body=new HTMLElement("body"),host=new HTMLElement("host"),outer=new HTMLElement("note"),table=new HTMLElement("table"),cell=new HTMLElement("cell");
  table.id="table";cell.table=table;cell.isContentEditable=true;outer.isContentEditable=true;
  const text={};cell.children.add(text);host.children.add(cell);host.children.add(table);outer.children.add(cell);
  const document={activeElement:cell,getSelection:()=>nativeSelection};host.ownerDocument=document;host.querySelector=()=>outer;
  nativeSelection={rangeCount:1,anchorNode:text,focusNode:text,removeAllRanges(){cleared.push(true);this.rangeCount=0;this.anchorNode=null;this.focusNode=null;},addRange(range){this.rangeCount=1;this.anchorNode=range.startContainer;this.focusNode=range.endContainer;document.activeElement=cell;}};
  const gfx={selection:{editing:true},tool:{currentToolName$:{peek:()=>"default"}}},StdIdentifier=createIdentifier("FixtureStd"),GfxController=createIdentifier("FixtureGfx"),LifeCycleWatcherIdentifier=createIdentifier("FixtureLifeCycleWatcher");
  // Execute the pinned public clear implementation unchanged, so a delegated
  // clear really removes the DOM range and blurs the editor as in the browser.
  const RangeManager=new Function("document","HTMLElement","LifeCycleWatcherIdentifier","StdIdentifier",`return class RangeManager {static key="rangeManager";constructor(std){this.std=std;}unmounted(){}${nativeSetup}${nativeClear}${nativeSet}}`)(document,HTMLElement,LifeCycleWatcherIdentifier,StdIdentifier);
  const Scope=new Function("RangeManager",`return class Scope {get(identifier){return this.provider.get(identifier);}${nativeRangeLookup}}`)(RangeManager);
  const std=Object.assign(new Scope(),{host,store:{readonly:false},event:{active:true},selection:{value:[{type:"table",blockId:"table"},{type:"cursor"}]}});
  const {ownsNotesTableRange,notesTableRangeExtension}=new Function("deps",`const {RangeManager,StdIdentifier,GfxController,HTMLElement,notesSelectionOwner}=deps;${compiled}\nreturn {ownsNotesTableRange,notesTableRangeExtension};`)({RangeManager,StdIdentifier,GfxController,HTMLElement,notesSelectionOwner});
  const di=new Container();di.addImpl(StdIdentifier,std);di.addImpl(GfxController,gfx);RangeManager.setup(di);notesTableRangeExtension.setup(di);
  std.provider=di.provider();
  const manager=std.provider.get(RangeManager),lifecycleManager=std.provider.get(LifeCycleWatcherIdentifier(RangeManager.key));
  assert.equal(manager,std.range);assert.equal(manager,lifecycleManager);assert.equal(std.provider.getAll(LifeCycleWatcherIdentifier).size,1);
  return {manager,std,gfx,cell,table,host,document,body,nativeSelection,cleared,blurred,text,owner:()=>Object.assign(new HTMLElement("format-bold"),{selectionOwner:true}),owns:()=>ownsNotesTableRange(std)};
}

test("a delayed cursor RAF clear preserves the active excluded cell range and keyboard target",async()=>{
  const f=fixture();assert.equal(f.owns(),true);
  await Promise.resolve();f.manager.clear();
  assert.equal(f.nativeSelection.rangeCount,1);assert.equal(f.document.activeElement,f.cell);assert.deepEqual(f.cleared,[]);assert.deepEqual(f.blurred,[]);
});

test("the normal native clear runs when table selection, editing, tool or owned focus changes",()=>{
  for(const change of [
    f=>{f.std.selection.value=[{type:"surface"}];},
    f=>{f.std.selection.value=[{type:"table",blockId:"other"}];},
    f=>{f.gfx.selection.editing=false;},
    f=>{f.gfx.tool.currentToolName$.peek=()=>"brush";},
    f=>{f.cell.isContentEditable=false;},
    f=>{f.nativeSelection.focusNode={};},
  ]){
    const f=fixture();change(f);assert.equal(f.owns(),false);f.manager.clear();assert.deepEqual(f.cleared,[true]);assert.equal(f.document.activeElement,f.body);
  }
});

test("readonly, inactive and disposed scopes delegate clearing instead of retaining a private editable range",()=>{
  for(const change of [f=>{f.std.store.readonly=true;},f=>{f.std.event.active=false;},f=>{f.manager.unmounted();}]){
    const f=fixture();change(f);f.manager.clear();assert.deepEqual(f.cleared,[true]);assert.equal(f.document.activeElement,f.body);
  }
});

test("a clear outside the owned table keeps native behavior without claiming external focus",()=>{
  const f=fixture();f.document.activeElement=f.body;f.manager.clear();assert.deepEqual(f.cleared,[true]);assert.equal(f.document.activeElement,f.body);
});

test("a delayed native range set keeps the keyboard formatting control while restoring an owned range",async()=>{
  const f=fixture(),owner=f.owner();f.document.activeElement=owner;
  await Promise.resolve();f.manager.set({startContainer:f.text,endContainer:f.text});
  assert.equal(f.document.activeElement,owner);assert.equal(f.nativeSelection.rangeCount,1);assert.equal(f.nativeSelection.anchorNode,f.text);
  f.manager.unmounted();f.manager.set({startContainer:f.text,endContainer:f.text});assert.equal(f.document.activeElement,f.cell);
});
