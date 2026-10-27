import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Subject } from "rxjs";
import * as Y from "yjs";
import ts from "typescript";

const code=ts.transpileModule(await readFile(new URL("../src/paragraph-alignment.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {notesAlignment,notesModelAlignment,withNotesAlignment,installNotesParagraphAlignment}=await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

test("public schema extension adds a persistent default while retaining native model, flavour, hierarchy and version",()=>{
  for(const flavour of ["affine:paragraph","affine:list"]) {
    const model={},text={},native={version:1,model:{flavour,role:"content",parent:["affine:note","affine:list"],toModel:()=>model,props:internal=>({type:flavour==="affine:list" ? "todo" : "text",text:internal.Text(),collapsed:false})}};
    const extended=withNotesAlignment(native),props=extended.model.props({Text:()=>text});
    assert.equal(extended.version,1);assert.equal(extended.model.flavour,flavour);assert.equal(extended.model.toModel(),model);assert.equal(props.text,text);assert.equal(props.alignment,"left");
    assert.deepEqual(extended.model.parent,native.model.parent);assert.equal(native.model.props({Text:()=>text}).alignment,undefined);
  }
});

test("renderer only binds left, center or right and safely handles absent legacy alignment",()=>{
  for(const value of [undefined,null,"justify","right; color:red",{},1])assert.equal(notesAlignment(value),"left");
  for(const value of ["left","center","right"])assert.equal(notesModelAlignment({props:{alignment:value}}),value);
});

test("alignment persists in the native Yjs block property through snapshot reload and a single undo/redo",()=>{
  const doc=new Y.Doc(),blocks=doc.getMap("blocks"),paragraph=new Y.Map();
  paragraph.set("sys:flavour","affine:paragraph");paragraph.set("sys:version",1);paragraph.set("prop:alignment","left");blocks.set("body",paragraph);
  const history=new Y.UndoManager(blocks);
  history.stopCapturing();doc.transact(()=>paragraph.set("prop:alignment","center"));history.stopCapturing();
  assert.equal(history.undoStack.length,1);assert.equal(paragraph.get("prop:alignment"),"center");
  const restored=new Y.Doc();Y.applyUpdate(restored,Y.encodeStateAsUpdate(doc));assert.equal(restored.getMap("blocks").get("body").get("prop:alignment"),"center");
  history.undo();assert.equal(paragraph.get("prop:alignment"),"left");history.redo();assert.equal(paragraph.get("prop:alignment"),"center");
  restored.destroy();history.destroy();doc.destroy();
});

test("native view registration, model updates, replacement and disposal keep alignment scoped to each paragraph",()=>{
  const viewUpdated=new Subject(),propsUpdated=new Subject(),model={id:"body",flavour:"affine:paragraph",props:{alignment:"center"},propsUpdated};
  const first={model,dataset:{}},views=[first],std={view:{views,viewUpdated}},dispose=installNotesParagraphAlignment(std);
  assert.equal(first.dataset.notesAlignment,"center");
  model.props.alignment="right";propsUpdated.next({key:"alignment"});assert.equal(first.dataset.notesAlignment,"right");
  const replacement={model,dataset:{}};viewUpdated.next({method:"add",type:"block",view:replacement});
  model.props.alignment="left";propsUpdated.next({key:"alignment"});assert.equal(first.dataset.notesAlignment,"right");assert.equal(replacement.dataset.notesAlignment,"left");
  viewUpdated.next({method:"delete",type:"block",view:first});model.props.alignment="center";propsUpdated.next({key:"alignment"});assert.equal(replacement.dataset.notesAlignment,"center");
  const table={model:{...model,id:"table",flavour:"affine:table"},dataset:{}};viewUpdated.next({method:"add",type:"block",view:table});assert.equal(table.dataset.notesAlignment,undefined);
  dispose();model.props.alignment="right";propsUpdated.next({key:"alignment"});assert.equal(replacement.dataset.notesAlignment,"center");
  viewUpdated.complete();propsUpdated.complete();
});
