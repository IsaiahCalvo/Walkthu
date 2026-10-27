import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import ts from "typescript";
import * as Y from "yjs";

const compile=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const sharedPath=fileURLToPath(new URL("../../shared/src/notes-document.ts",import.meta.url));
const {NOTES_NATIVE_BOX_TYPE,notesBlockSnapshotSummary,serializeNotesDocument}=await import(data(compile(await readFile(sharedPath,"utf8"))));
const source=await readFile(new URL("../src/index.ts",import.meta.url),"utf8"),ast=ts.createSourceFile("index.ts",source,ts.ScriptTarget.Latest,true);
const functions=new Map(ast.statements.filter(ts.isFunctionDeclaration).map(node=>[node.name?.text,node]));
const snapshot=new Function("Y","serializeNotesDocument","notesBlockSnapshotSummary",`${compile(["encode","snapshot"].map(name=>functions.get(name).getText(ast)).join("\n"))}\nreturn snapshot;`)(Y,serializeNotesDocument,notesBlockSnapshotSummary);

// Execute the unchanged current save/import validators against exported bytes.
const securityPath=fileURLToPath(new URL("../../../apps/web/src/lib/notes-document-security.ts",import.meta.url));
const nativePath=fileURLToPath(new URL("../src/validate.ts",import.meta.url));
const code=buildSync({stdin:{contents:`import * as Y from 'yjs'; import {validateNativeDocument} from ${JSON.stringify(nativePath)}; export {assertSafeNotesDocumentJsonString} from ${JSON.stringify(securityPath)}; export function native(content){const doc=new Y.Doc({gc:false});doc.getMap('blocks');try{Y.applyUpdate(doc,Buffer.from(JSON.parse(content).update,'base64'));validateNativeDocument(doc);return true;}finally{doc.destroy();}}`,loader:"ts",resolveDir:fileURLToPath(new URL("../../..",import.meta.url))},bundle:true,write:false,platform:"node",format:"cjs",target:"node22",alias:{"@walkthrough/shared":sharedPath},logLevel:"silent"}).outputFiles[0].text;
const module={exports:{}};
new Function("module","exports","require",code)(module,module.exports,createRequire(import.meta.url));
const {assertSafeNotesDocumentJsonString,native}=module.exports;

function block(id,flavour,children=[]) {
  return new Y.Map([["sys:id",id],["sys:flavour",flavour],["sys:version",flavour === "affine:page" ? 2 : flavour === "affine:surface" ? 5 : 1],["sys:children",Y.Array.from(children)]]);
}

function fixture() {
  const doc=new Y.Doc(),blocks=doc.getMap("blocks");
  doc.transact(()=>{
    blocks.set("page",block("page","affine:page",["surface","note"]));blocks.get("page").set("prop:title",new Y.Text());
    const elements=new Y.Map();blocks.set("surface",block("surface","affine:surface"));blocks.get("surface").set("prop:elements",new Y.Map([["type",NOTES_NATIVE_BOX_TYPE],["value",elements]]));
    blocks.set("note",block("note","affine:note",["paragraph"]));blocks.get("note").set("prop:xywh","[32,32,480,160]");
    blocks.set("paragraph",block("paragraph","affine:paragraph"));const paragraph=blocks.get("paragraph");paragraph.set("prop:type","text");paragraph.set("prop:alignment","center");
    const text=new Y.Text();paragraph.set("prop:text",text);text.applyDelta([{insert:"Export",attributes:{bold:true}},{insert:" regression"}]);
    elements.set("shape",new Y.Map([["id","shape"],["type","shape"],["shapeType","rect"],["xywh","[80,230,90,60]"],["strokeWidth",2]]));
  });
  const shape=blocks.get("surface").get("prop:elements").get("value").get("shape"),paragraph=blocks.get("paragraph");
  const history=new Y.UndoManager(blocks,{trackedOrigins:new Set([doc.clientID])});
  const entry={doc:{spaceDoc:doc,yBlocks:blocks},store:{readonly:false},changed:false,listeners:new Set()};
  const update=()=>{entry.cachedSnapshot=undefined;entry.changed=true;};doc.on("update",update);
  const move=value=>{history.stopCapturing();doc.transact(()=>shape.set("xywh",value),doc.clientID);history.stopCapturing();};
  return {doc,blocks,shape,paragraph,history,entry,move,dispose(){doc.off("update",update);history.destroy();doc.destroy();}};
}

function canonical(bytes) {
  const doc=new Y.Doc({gc:false});doc.getMap("blocks");
  try {Y.applyUpdate(doc,bytes);return Y.encodeStateAsUpdate(doc);}finally {doc.destroy();}
}

test("native map movement Undo/Redo produces split live structs but exports a strict canonical snapshot without changing live history",()=>{
  const f=fixture();try{
    f.move("[125,280,90,60]");f.move("[155,305,90,60]");f.history.undo();f.history.redo();
    const raw=Y.encodeStateAsUpdate(f.doc),normalized=canonical(raw),before=f.blocks.toJSON(),vector=Y.encodeStateVector(f.doc);
    assert.notDeepEqual(raw,normalized,"The public Undo/Redo fixture must reproduce the live-struct canonical mismatch");
    const rawEnvelope=serializeNotesDocument({type:"walkthru-notes",version:1,engine:"blocksuite",engineVersion:"0.22.4",update:Buffer.from(raw).toString("base64"),summary:notesBlockSnapshotSummary(before)});
    assert.deepEqual(assertSafeNotesDocumentJsonString(rawEnvelope),{ok:false,reason:"Notes must contain a canonical complete canvas snapshot."});
    const stacks=[f.history.undoStack.length,f.history.redoStack.length],content=snapshot(f.entry);
    assert.deepEqual(Buffer.from(JSON.parse(content).update,"base64"),Buffer.from(normalized));
    assert.equal(assertSafeNotesDocumentJsonString(content).ok,true);assert.equal(native(content),true);
    assert.deepEqual(f.blocks.toJSON(),before);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),raw);assert.deepEqual(Y.encodeStateVector(f.doc),vector);
    assert.deepEqual([f.history.undoStack.length,f.history.redoStack.length],stacks);assert.equal(snapshot(f.entry),content);
    f.history.undo();assert.equal(f.shape.get("xywh"),"[125,280,90,60]");assert.equal(assertSafeNotesDocumentJsonString(snapshot(f.entry)).ok,true);
    f.history.redo();assert.equal(f.shape.get("xywh"),"[155,305,90,60]");assert.equal(assertSafeNotesDocumentJsonString(snapshot(f.entry)).ok,true);
    assert.equal(f.paragraph.get("prop:alignment"),"center");assert.deepEqual(f.paragraph.get("prop:text").toDelta(),[{insert:"Export",attributes:{bold:true}},{insert:" regression"}]);
  }finally {f.dispose();}
});

test("canonical export retains unsafe undo values for save validation while native import checks current values",()=>{
  const f=fixture();try{
    f.doc.transact(()=>f.paragraph.set("prop:alignment","diagonal"),f.doc.clientID);f.history.stopCapturing();
    f.doc.transact(()=>f.paragraph.set("prop:alignment","right"),f.doc.clientID);f.history.stopCapturing();
    const raw=Y.encodeStateAsUpdate(f.doc),stacks=[f.history.undoStack.length,f.history.redoStack.length],content=snapshot(f.entry);
    assert.equal(f.paragraph.get("prop:alignment"),"right");assert.equal(assertSafeNotesDocumentJsonString(content).ok,false);
    // Decoded structs can inherit their map key from an origin Item; integration
    // resolves that key. The unique unsafe value must still be present on disk.
    const retained=Y.decodeUpdate(Buffer.from(JSON.parse(content).update,"base64")).structs.some(struct=>struct instanceof Y.Item && struct.content.getContent().includes("diagonal"));
    assert.equal(retained,true);assert.equal(native(content),true);assert.deepEqual(Y.encodeStateAsUpdate(f.doc),raw);
    assert.deepEqual([f.history.undoStack.length,f.history.redoStack.length],stacks);
    f.history.undo();assert.equal(f.paragraph.get("prop:alignment"),"diagonal");assert.throws(()=>native(snapshot(f.entry)),/alignment/i);
  }finally {f.dispose();}
});
