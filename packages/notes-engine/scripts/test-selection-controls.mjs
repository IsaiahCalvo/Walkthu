import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as Y from "yjs";

const require=createRequire(import.meta.url),data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const installed=entry=>pathToFileURL(require.resolve(entry).replace("/src/","/dist/").replace(/\.ts$/,".js"));
const nothing=Symbol("nothing"),html=(strings,...values)=>({strings:[...strings],values}),styleMap=value=>value;
const repeat=(items,_key,render)=>items.map(render),classMap=value=>Object.keys(value).filter(key=>value[key]).join(" ");
const nativeEntry=installed("@blocksuite/affine-widget-edgeless-selected-rect");
const rectSource=await readFile(new URL("./edgeless-selected-rect.js",nativeEntry),"utf8");
function methods(source,names){const ast=ts.createSourceFile("native.js",source,ts.ScriptTarget.Latest,true),found=new Map();function visit(node){if(ts.isMethodDeclaration(node)&&names.includes(node.name.getText(ast)))found.set(node.name.getText(ast),node.getText(ast));ts.forEachChild(node,visit);}visit(ast);for(const name of names)assert.ok(found.has(name),`Installed ${name} must exist`);return names.map(name=>found.get(name)).join("\n");}
const handleSource=(await readFile(new URL("./resize-handles.js",nativeEntry),"utf8")).replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
const RenderResizeHandles=new Function("html","nothing","repeat","styleMap",handleSource+"\nreturn RenderResizeHandles;")(html,nothing,repeat,styleMap);
class ConnectorElementModel{}
const NativeRect=new Function("html","nothing","repeat","styleMap","RenderResizeHandles","ConnectorElementModel",`return class {
 constructor(element){this.dataset={widgetId:"edgeless-selected-rect"};this.model={id:"root"};this.store={readonly:false};this.selection={inoperable:false,selectedElements:[element]};this.autoCompleteOff=false;this._isResizing=false;this._selectedRect={left:0,top:0,width:50,height:40};this.gfx={viewport:{toViewCoord:(x,y)=>[x,y]}};this.block={};this._allowedHandles=element instanceof ConnectorElementModel ? null : {rotatable:true,resizeHandles:["top-left","top-right","bottom-right","bottom-left"]};this.calls=[];this._interaction={activeInteraction$:{value:null},handleElementResize:args=>this.calls.push({kind:"resize",...args}),handleElementRotate:args=>this.calls.push({kind:"rotate",...args})};this._updateCursor=()=>"cursor";this._dragEndCleanup=()=>{};
  this.renderRoot={children:[],append:node=>{this.renderRoot.children.push(node);node.remove=()=>{this.renderRoot.children=this.renderRoot.children.filter(child=>child!==node);};}};
  this.ownerDocument={createElement:tag=>({tagName:tag,dataset:{},textContent:""})};}
 ${methods(rectSource,["_renderAutoComplete","_renderHandles"])}
};`)(html,nothing,repeat,styleMap,RenderResizeHandles,ConnectorElementModel);
const viewSource=(await readFile(new URL("./view/view-store.js",installed("@blocksuite/std")),"utf8"))
  .replace("'rxjs'",JSON.stringify(import.meta.resolve("rxjs")))
  .replace("import { LifeCycleWatcher } from '../extension/index.js';","class LifeCycleWatcher {constructor(std){this.std=std;}}");
const {ViewStore}=await import(data(viewSource));
const helper=ts.transpileModule(await readFile(new URL("../src/selection-controls.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const disableNotesConnectionControls=new Function("EdgelessSelectedRectWidget","EDGELESS_SELECTED_RECT_WIDGET",helper.replace(/^import .*;\n/gm,"").replace("export function","function")+"\nreturn disableNotesConnectionControls;")(NativeRect,"edgeless-selected-rect");

class ShapeElementModel{}class MindmapElementModel{}
const autoSource=await readFile(new URL("./edgeless-auto-complete.js",nativeEntry),"utf8");
const NativeAutoComplete=new Function("ShapeElementModel","MindmapElementModel","isNoteBlock","html","nothing","styleMap","classMap","Direction","ArrowUpBigIcon","PlusIcon",`return class {
 constructor(current){this.current=current;this.gfx={selection:{selectedElements:[current]},viewport:{zoom:1}};this._isHover=true;this._isMoving=false;this.selectedRect={left:0,top:0,width:50,height:40};this.removeOverlay=()=>{};}
 ${methods(autoSource,["_canAutoComplete","_renderArrow","render"])}
};`)(ShapeElementModel,MindmapElementModel,element=>element.type==="note",html,nothing,styleMap,classMap,{Top:"top",Right:"right",Bottom:"bottom",Left:"left"},()=>"shape-arrow",()=>"plus");
const utilsSource=await readFile(new URL("./utils.js",nativeEntry),"utf8"),utilsAST=ts.createSourceFile("utils.js",utilsSource,ts.ScriptTarget.Latest,true);
let create;function findCreate(node){if(ts.isFunctionDeclaration(node)&&node.name?.text==="createEdgelessElement")create=node.getText(utilsAST);ts.forEachChild(node,findCreate);}findCreate(utilsAST);assert.ok(create);
const createEdgelessElement=new Function("isShape","EdgelessCRUDIdentifier",create.replace("export function","function")+"\nreturn createEdgelessElement;")(value=>value instanceof ShapeElementModel,Symbol("native-crud"));
const primitive=type=>({type,id:type,rotate:0,xywh:"[0,0,50,40]",isLocked:()=>false});

test("native ink selection reproduces left/right diagram controls outside hover and an unsupported click path",()=>{
  for(const type of ["brush","highlighter"]){const ink=primitive(type),component=new NativeAutoComplete(ink);
    assert.equal(component._canAutoComplete(),false);assert.equal(component.render(),nothing);
    component._isHover=false;const rendered=component.render();assert.equal(rendered.values.at(-1).length,2);
    assert.throws(()=>createEdgelessElement({std:{get:()=>({})},store:{}},ink,{serialize:()=>"[60,0,50,40]"}),TypeError);
  }
});

test("public widget registration disables auto-complete before render while retaining native resize and rotate dispatch",()=>{
  const std={store:{root:{id:"root"}}};std.view=new ViewStore(std);const dispose=disableNotesConnectionControls(std);
  try{for(const type of ["brush","highlighter","shape","text"]){const element=primitive(type),rect=new NativeRect(element);
    std.view.setWidget(rect);assert.equal(rect.autoCompleteOff,true);assert.equal(rect._renderAutoComplete(),nothing);
    const handles=rect._renderHandles()[0].values[0];assert.deepEqual(handles.map(handle=>handle.values[0]),["top-left","top-right","bottom-right","bottom-left"]);
    let stopped=0;const resizeEvent={target:{classList:{contains:()=>false}},stopPropagation:()=>stopped++};handles[2].values[1](resizeEvent);
    assert.equal(stopped,1);assert.equal(rect.calls[0].kind,"resize");assert.equal(rect.calls[0].handle,"bottom-right");assert.equal(rect.calls[0].event,resizeEvent);assert.deepEqual(rect.calls[0].elements,[element]);
    const rotateEvent={target:{classList:{contains:()=>true}},stopPropagation(){}};handles[0].values[1](rotateEvent);assert.equal(rect.calls[1].kind,"rotate");assert.equal(rect.calls[1].event,rotateEvent);
  }}finally{dispose();}
});

test("duplicate connector controls are suppressed in the widget root without changing native markup or styles",()=>{
  const element=Object.assign(new ConnectorElementModel(),primitive("connector"),{frontEndpointStyle:"arrow",rearEndpointStyle:"triangle",strokeWidth:3,stroke:"#75ddb7"});
  const rect=new NativeRect(element),std={store:{root:{id:"root"}}};std.view=new ViewStore(std);std.view.setWidget(rect);
  const before=rect._renderHandles(),serialized=JSON.stringify(element),dispose=disableNotesConnectionControls(std);
  try{assert.equal(rect._renderAutoComplete(),nothing);assert.deepEqual(rect._renderHandles(),before);assert.ok(before[0].strings.join("").includes("edgeless-connector-handle"));assert.equal(JSON.stringify(element),serialized);
    assert.equal(rect.renderRoot.children.length,1);assert.equal(rect.renderRoot.children[0].textContent,"edgeless-connector-handle{display:none !important}:host([data-notes-callout-selected]) .affine-edgeless-selected-rect{display:none !important}");
  }finally{dispose();assert.equal(rect.renderRoot.children.length,0);}
});

test("existing widgets and replacements retain the policy, unrelated views and disposal stay isolated",()=>{
  const std={store:{root:{id:"root"}}};std.view=new ViewStore(std);const initial=new NativeRect(primitive("shape"));std.view.setWidget(initial);
  const dispose=disableNotesConnectionControls(std);assert.equal(initial.autoCompleteOff,true);
  const unrelated={dataset:{widgetId:"unrelated"},model:{id:"root"},autoCompleteOff:false};std.view.setWidget(unrelated);std.view.setBlock({model:{id:"block"}});assert.equal(unrelated.autoCompleteOff,false);
  std.view.deleteWidget(initial);assert.equal(initial.renderRoot.children.length,0);const replacement=new NativeRect(primitive("brush"));std.view.setWidget(replacement);assert.equal(replacement.autoCompleteOff,true);
  dispose();assert.equal(replacement.renderRoot.children.length,0);const afterDisposal=new NativeRect(primitive("shape"));std.view.setWidget(afterDisposal);assert.equal(afterDisposal.autoCompleteOff,false);assert.equal(afterDisposal.renderRoot.children.length,0);
});

test("widget configuration does not change native data, selection or undo history and installs before host rendering",async()=>{
  const doc=new Y.Doc(),elements=doc.getMap("elements");elements.set("shape",{xywh:"[0,0,50,40]",strokeColor:"#75ddb7"});const history=new Y.UndoManager(elements),before=Y.encodeStateAsUpdate(doc);
  const std={store:{root:{id:"root"},doc}};std.view=new ViewStore(std);const rect=new NativeRect(primitive("shape")),selection=rect.selection,dispose=disableNotesConnectionControls(std);
  try{std.view.setWidget(rect);assert.deepEqual(Y.encodeStateAsUpdate(doc),before);assert.equal(rect.selection,selection);assert.equal(history.undoStack.length,0);
    const source=await readFile(new URL("../src/index.ts",import.meta.url),"utf8");assert.ok(source.indexOf("effects.push(disableNotesConnectionControls(std))")<source.indexOf("editor = std.render()"));
  }finally{dispose();history.destroy();doc.destroy();}
});
