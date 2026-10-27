import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  NOTES_ENGINE_VERSION, NOTES_NATIVE_BOX_TYPE, notesBlockSnapshotSummary, serializeNotesDocument,
  type NotesDocumentV1,
} from "@walkthrough/shared";
import { assertSafeNotesDocumentJsonString } from "./notes-document-security";
import { validateNativeDocument } from "../../../../packages/notes-engine/src/validate";
import { projectAgentNotesContent } from "./agents/notes-projection";
import { publicToolCatalog, validateToolInput } from "./agents/catalog";

function block(id: string, flavour: string, children: string[] = []) {
  return new Y.Map<unknown>([
    ["sys:id", id], ["sys:flavour", flavour], ["sys:version", flavour === "affine:page" ? 2 : flavour === "affine:surface" ? 5 : 1],
    ["sys:children", Y.Array.from(children)],
  ]);
}

function fixture() {
  const doc = new Y.Doc({ gc: false });
  const blocks = doc.getMap<Y.Map<unknown>>("blocks");
  doc.transact(() => {
    blocks.set("page", block("page", "affine:page", ["surface", "note"]));
    blocks.get("page")!.set("prop:title", new Y.Text());
    blocks.set("surface", block("surface", "affine:surface"));
    blocks.get("surface")!.set("prop:elements", new Y.Map<unknown>([
      ["type", NOTES_NATIVE_BOX_TYPE], ["value", new Y.Map()],
    ]));
    blocks.set("note", block("note", "affine:note", ["paragraph", "table"]));
    blocks.get("note")!.set("prop:xywh", "[0,0,600,160]");
    blocks.set("paragraph", block("paragraph", "affine:paragraph"));
    blocks.get("paragraph")!.set("prop:type", "text");
    blocks.get("paragraph")!.set("prop:text", new Y.Text("A paragraph"));
    blocks.set("table", block("table", "affine:table"));
    blocks.get("table")!.set("prop:cells.row:column.text", new Y.Text("Native cell"));
    blocks.get("table")!.set("prop:rows.row.order", "a0");
    blocks.get("table")!.set("prop:rows.row.rowId", "row");
    blocks.get("table")!.set("prop:columns.column.width", 120);
    blocks.get("table")!.set("prop:columns.column.columnId", "column");
    blocks.get("table")!.set("prop:columns.column.order", "a0");
    const elements = surfaceElements(blocks);
    elements.set("shape", new Y.Map<unknown>([
      ["id", "shape"], ["type", "shape"], ["shapeType", "rect"], ["xywh", "[0,0,100,80]"],
      ["strokeWidth", 1.5], ["fillColor", "#fff"], ["text", new Y.Text("Shape label")],
    ]));
  });
  return { doc, blocks };
}

function surfaceElements(blocks: Y.Map<Y.Map<unknown>>) {
  return (blocks.get("surface")!.get("prop:elements") as Y.Map<unknown>).get("value") as Y.Map<Y.Map<unknown>>;
}

function appendList(blocks: Y.Map<Y.Map<unknown>>) {
  const list = block("list", "affine:list");
  blocks.set("list", list);
  list.set("prop:type", "todo");
  list.set("prop:checked", false);
  list.set("prop:text", new Y.Text("Inspect handrail"));
  (blocks.get("note")!.get("sys:children") as Y.Array<string>).push(["list"]);
  return list;
}

function envelope(doc: Y.Doc, overrides: Partial<NotesDocumentV1> = {}): NotesDocumentV1 {
  return {
    type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: NOTES_ENGINE_VERSION,
    update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
    summary: notesBlockSnapshotSummary(doc.getMap("blocks").toJSON()), ...overrides,
  };
}

function check(mutate?: (input: ReturnType<typeof fixture>) => void, overrides?: Partial<NotesDocumentV1>) {
  const input = fixture();
  try {
    mutate?.(input);
    return assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc, overrides)));
  } finally { input.doc.destroy(); }
}

describe("authenticated Notes payload validation", () => {
  const mediaRef = "walkthru-media:00000000-0000-4000-8000-000000000001";
  function addMedia(blocks: Y.Map<Y.Map<unknown>>, kind: "photo" | "audio" | "video") {
    const media=block("media",kind === "photo" ? "affine:image" : "affine:attachment");
    blocks.set("media",media);
    (blocks.get("surface")!.get("sys:children") as Y.Array<string>).push(["media"]);
    media.set("prop:sourceId",mediaRef);media.set("prop:size",128);media.set("prop:xywh","[32,32,200,120]");media.set("prop:caption","");
    if(kind !== "photo") {media.set("prop:name","Site recording");media.set("prop:type",kind === "audio" ? "audio/wav" : "video/webm");media.set("prop:embed",true);media.set("prop:style",kind === "audio" ? "horizontalThin" : "video");media.set("prop:footnoteIdentifier",null);}
    return media;
  }
  it.each(["photo","video","audio"] as const)("accepts native %s metadata and returns scoped IDs for server authorization without URLs in agent reads", kind=>{
    const input=fixture();
    try {
      addMedia(input.blocks,kind);
      expect(()=>validateNativeDocument(input.doc)).not.toThrow();
      const raw=serializeNotesDocument(envelope(input.doc));
      expect(assertSafeNotesDocumentJsonString(raw)).toEqual({ok:true,mediaReferences:[{ref:mediaRef,kind}]});
      expect(JSON.stringify(projectAgentNotesContent(raw))).not.toContain(mediaRef);
    } finally {input.doc.destroy();}
  });
  it.each([undefined,null,"https://example.com/file", "blob:local", "data:image/png;base64,A", "walkthru-media:bad-id"])("rejects an invalid native media source %s in both guards", ref=>{
    const input=fixture();try {addMedia(input.blocks,"photo").set("prop:sourceId",ref);
      expect(()=>validateNativeDocument(input.doc)).toThrow(/media/i);
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:false});
    } finally {input.doc.destroy();}
  });
  it.each(["cubeThick","horizontalThin","pdf","citation","video"])("accepts the pinned native attachment style %s in both guards",style=>{
    const input=fixture();try {addMedia(input.blocks,"audio").set("prop:style",style);
      expect(()=>validateNativeDocument(input.doc)).not.toThrow();
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:true});
    }finally{input.doc.destroy();}
  });
  it.each(["cube","thinSquare","horizontal","list",["video"],null])("rejects nonnative or nonstring attachment style %j",style=>{
    const input=fixture();try {addMedia(input.blocks,"audio").set("prop:style",style);
      expect(()=>validateNativeDocument(input.doc)).toThrow(/attachment/i);
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:false});
    }finally{input.doc.destroy();}
  });
  it.each(["paragraph","nested","inline"])("rejects a correctly namespaced media ID outside its native property: %s",location=>{
    const input=fixture();try {addMedia(input.blocks,"photo");
      const paragraph=input.blocks.get("paragraph")!;
      if(location === "paragraph")paragraph.set("prop:sourceId",mediaRef);
      else if(location === "nested")paragraph.set("prop:metadata",{sourceId:mediaRef});
      else (paragraph.get("prop:text") as Y.Text).format(0,1,{sourceId:mediaRef});
      expect(()=>validateNativeDocument(input.doc)).toThrow(/media/i);
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:false});
    } finally {input.doc.destroy();}
  });
  it("keeps deleted media references in native undo history for authorization",()=>{
    const input=fixture();try {addMedia(input.blocks,"audio");input.blocks.delete("media");
      (input.blocks.get("surface")!.get("sys:children") as Y.Array<string>).delete(0,1);
      const result=assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)));
      expect(result).toEqual({ok:true,mediaReferences:[{ref:mediaRef,kind:"audio",retainedOnly:true}]});
    } finally {input.doc.destroy();}
  });
  const addConnector = (blocks: Y.Map<Y.Map<unknown>>) => {
    const connector = new Y.Map<unknown>([
      ["id", "line"], ["type", "connector"], ["source", { position: [40, 160] }],
      ["target", { position: [200, 240] }], ["mode", 2], ["strokeWidth", 2],
    ]);
    surfaceElements(blocks).set("line", connector);
    return connector;
  };
  const addCallout = (blocks: Y.Map<Y.Map<unknown>>) => {
    const note=block("callout-label","affine:note",["callout-text"]);
    blocks.set("callout-label",note);note.set("prop:xywh","[180,200,120,32]");note.set("prop:displayMode","edgeless");
    note.set("prop:edgeless",{collapse:true,scale:1,style:{borderRadius:0,borderSize:1,borderStyle:"solid",shadowType:""}});
    const paragraph=block("callout-text","affine:paragraph");blocks.set("callout-text",paragraph);
    paragraph.set("prop:type","text");paragraph.set("prop:text",new Y.Text("Inspect door closer"));
    (blocks.get("page")!.get("sys:children") as Y.Array<string>).push(["callout-label"]);
    const connector=addConnector(blocks);connector.set("mode",0);connector.set("source",{id:"callout-label",position:[0,.5]});
    connector.set("target",{position:[80,216]});connector.set("walkthruCalloutKnee",[120,180]);
    return connector;
  };
  it("preserves a native rich callout and its knee through canonical load/save and semantic agent reads",()=>{
    const input=fixture(),restored=new Y.Doc({gc:false});
    try {
      addCallout(input.blocks);const raw=serializeNotesDocument(envelope(input.doc));
      expect(assertSafeNotesDocumentJsonString(raw)).toEqual({ok:true});
      restored.getMap("blocks");Y.applyUpdate(restored,Y.encodeStateAsUpdate(input.doc));
      expect(()=>validateNativeDocument(restored)).not.toThrow();
      expect(surfaceElements(restored.getMap("blocks")).get("line")!.get("walkthruCalloutKnee")).toEqual([120,180]);
      const projected=JSON.stringify(projectAgentNotesContent(raw));expect(projected).toContain("Inspect door closer");
      expect(projected).not.toContain("walkthruCalloutKnee");expect(publicToolCatalog()).toHaveLength(5);
    } finally {input.doc.destroy();restored.destroy();}
  });
  it.each([null,undefined,"[1,2]",[],[1],[1,2,3],[NaN,0],[Infinity,0],[10_000_001,0],[0,-10_000_001],["1",2],{x:1,y:2}].map(knee=>({knee})))
    ("rejects malformed callout knee values in both guards: %j",({knee})=>{
      const input=fixture();try {
        addCallout(input.blocks).set("walkthruCalloutKnee",knee);
        expect(()=>validateNativeDocument(input.doc)).toThrow(/callout/i);
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:false});
      } finally {input.doc.destroy();}
    });
  it.each(["page","paragraph","shape","endpoint","inline","prefixed"])("rejects callout metadata outside the connector field: %s",kind=>{
    const input=fixture();try {
      const connector=addCallout(input.blocks);
      if(kind === "shape")surfaceElements(input.blocks).get("shape")!.set("walkthruCalloutKnee",[120,180]);
      else if(kind === "endpoint")connector.set("source",{id:"callout-label",position:[0,.5],walkthruCalloutKnee:[120,180]});
      else if(kind === "inline")(input.blocks.get("paragraph")!.get("prop:text") as Y.Text).format(0,1,{walkthruCalloutKnee:[120,180]});
      else if(kind === "prefixed")connector.set("prop:walkthruCalloutKnee",[120,180]);
      else input.blocks.get(kind)!.set("walkthruCalloutKnee",[120,180]);
      expect(()=>validateNativeDocument(input.doc)).toThrow(/callout/i);
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:false});
    } finally {input.doc.destroy();}
  });
  it.each(["missing-label","wrong-label","not-spatial","attached-tip","curved-mode","curve-field","duplicate-label"])
    ("rejects a malformed callout association: %s",kind=>{
      const input=fixture();try {
        const connector=addCallout(input.blocks);
        if(kind === "missing-label")connector.set("source",{id:"missing"});
        else if(kind === "wrong-label")connector.set("source",{id:"paragraph"});
        else if(kind === "not-spatial")input.blocks.get("callout-label")!.set("prop:displayMode",0);
        else if(kind === "attached-tip")connector.set("target",{id:"shape",position:[80,216]});
        else if(kind === "curved-mode")connector.set("mode",2);
        else if(kind === "curve-field")connector.set("walkthruCurve",[0,0]);
        else surfaceElements(input.blocks).set("second-callout",new Y.Map([...connector.entries()].map(([key,value])=>[key,key === "id" ? "second-callout" : value])));
        expect(()=>validateNativeDocument(input.doc)).toThrow(/callout/i);
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:false});
      } finally {input.doc.destroy();}
    });
  it.each(["superseded","deleted"])("rejects malformed knee retained in %s history",kind=>{
    const input=fixture();try {
      const connector=addCallout(input.blocks);connector.set("walkthruCalloutKnee",[10_000_001,0]);
      if(kind === "deleted")connector.delete("walkthruCalloutKnee");else connector.set("walkthruCalloutKnee",[120,180]);
      expect(()=>validateNativeDocument(input.doc)).toThrow(/callout/i);
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ok:false});
    } finally {input.doc.destroy();}
  });
  it.each([[0, 0], [-120, 85], [-10_000_000, 10_000_000]].map(bend => ({ bend })))
    ("preserves an optional connector-only atomic bend %j through canonical save and native load", ({ bend }) => {
      const input = fixture(), restored = new Y.Doc({ gc: false });
      try {
        addConnector(input.blocks).set("walkthruCurve", bend);
        const raw = serializeNotesDocument(envelope(input.doc));
        expect(assertSafeNotesDocumentJsonString(raw)).toEqual({ ok: true });
        restored.getMap("blocks");
        Y.applyUpdate(restored, Y.encodeStateAsUpdate(input.doc));
        expect(() => validateNativeDocument(restored)).not.toThrow();
        expect(surfaceElements(restored.getMap("blocks")).get("line")!.get("walkthruCurve")).toEqual(bend);
      } finally { input.doc.destroy(); restored.destroy(); }
    });
  it.each([null, undefined, "[1,2]", [], [1], [1, 2, 3], [NaN, 0], [Infinity, 0], [10_000_001, 0], [0, -10_000_001], ["1", 2], { x: 1, y: 2 }].map(bend => ({ bend })))
    ("rejects malformed connector bends in both load guards: %j", ({ bend }) => {
      const input = fixture();
      try {
        addConnector(input.blocks).set("walkthruCurve", bend);
        expect(() => validateNativeDocument(input.doc)).toThrow(/curve/i);
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ ok: false });
      } finally { input.doc.destroy(); }
    });
  it.each(["page", "paragraph", "shape", "endpoint", "inline", "prefixed"])
    ("rejects bend metadata outside its native connector property: %s", kind => {
      const input = fixture();
      try {
        const connector = addConnector(input.blocks);
        if (kind === "shape") surfaceElements(input.blocks).get("shape")!.set("walkthruCurve", [0, 40]);
        else if (kind === "endpoint") connector.set("source", { position: [40, 160], walkthruCurve: [0, 40] });
        else if (kind === "inline") (input.blocks.get("paragraph")!.get("prop:text") as Y.Text).format(0, 1, { walkthruCurve: [0, 40] });
        else if (kind === "prefixed") connector.set("prop:walkthruCurve", [0, 40]);
        else input.blocks.get(kind)!.set("walkthruCurve", [0, 40]);
        expect(() => validateNativeDocument(input.doc)).toThrow(/curve/i);
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ ok: false });
      } finally { input.doc.destroy(); }
    });
  it.each(["superseded", "deleted"])("rejects a malformed bend retained in %s history", kind => {
    const input = fixture();
    try {
      const connector = addConnector(input.blocks);
      connector.set("walkthruCurve", [10_000_001, 0]);
      if (kind === "deleted") connector.delete("walkthruCurve");
      else connector.set("walkthruCurve", [0, 40]);
      expect(() => validateNativeDocument(input.doc)).toThrow(/curve/i);
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toMatchObject({ ok: false });
    } finally { input.doc.destroy(); }
  });
  it("accepts safe bend undo history and deletion while excluding geometry from agent-readable Notes", () => {
    const input = fixture();
    try {
      const connector = addConnector(input.blocks);
      connector.set("walkthruCurve", [0, 50]); connector.set("walkthruCurve", [-20, 30]);
      connector.delete("walkthruCurve");
      expect(() => validateNativeDocument(input.doc)).not.toThrow();
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toEqual({ ok: true });
      const projected = JSON.stringify(projectAgentNotesContent(serializeNotesDocument(envelope(input.doc))));
      expect(projected).not.toContain("walkthruCurve");
      expect(publicToolCatalog()).toHaveLength(5);
    } finally { input.doc.destroy(); }
  });
  it.each(["superseded", "deleted"])("accepts an empty garbage-collected curve history marker after %s without changing the drawing", kind => {
    const input = fixture(), restored = new Y.Doc({ gc: false });
    try {
      input.doc.gc = true;
      const connector = addConnector(input.blocks);
      connector.set("walkthruCurve", [0, 50]);
      if (kind === "deleted") { connector.delete("walkthruCurve"); connector.set("mode", 0); }
      else connector.set("walkthruCurve", [-20, 30]);
      const markers = [...input.doc.store.clients.values()].flat().filter(struct =>
        struct instanceof Y.Item && struct.parentSub === "walkthruCurve" &&
        struct.content instanceof Y.ContentDeleted && struct.content.getContent().length === 0);
      expect(markers.length).toBeGreaterThan(0);
      const bytes = Y.encodeStateAsUpdate(input.doc);
      restored.getMap("blocks"); Y.applyUpdate(restored, bytes);
      expect(() => validateNativeDocument(restored)).not.toThrow();
      const raw = serializeNotesDocument(envelope(restored));
      expect(assertSafeNotesDocumentJsonString(raw)).toEqual({ ok: true });
      expect(surfaceElements(restored.getMap("blocks")).get("line")!.toJSON()).toEqual(connector.toJSON());
      expect(Y.encodeStateAsUpdate(input.doc)).toEqual(bytes);
    } finally { input.doc.destroy(); restored.destroy(); }
  });
  it.each([[0, 0], [-400, 0], [0, -300], [-10_000_000, -10_000_000]].map(origin => ({ origin })))
    ("loads and saves the optional native root canvas origin %j without mutating the document", ({ origin }) => {
      const input = fixture();
      const restored = new Y.Doc({ gc: false });
      const blocks = restored.getMap<Y.Map<unknown>>("blocks");
      try {
        input.blocks.get("page")!.set("prop:canvasOrigin", Y.Array.from(origin));
        input.blocks.get("note")!.set("prop:xywh", "[-400,-300,600,160]");
        const before = Y.encodeStateAsUpdate(input.doc);
        expect(() => validateNativeDocument(input.doc)).not.toThrow();
        expect(Y.encodeStateAsUpdate(input.doc)).toEqual(before);
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toEqual({ ok: true });
        Y.applyUpdate(restored, before);
        expect(() => validateNativeDocument(restored)).not.toThrow();
        expect((blocks.get("page")!.get("prop:canvasOrigin") as Y.Array<number>).toArray()).toEqual(origin);
      } finally { input.doc.destroy(); restored.destroy(); }
    });
  it.each([[], [0], [0, 0, 0], [1, 0], [0, 1], [-10_000_001, 0], [0, -10_000_001], ["-400", 0], [null, 0], [Infinity, 0], [NaN, 0]]
    .map(origin => ({ origin })))
    ("rejects malformed native canvas origin tuples before mount and save: %j", ({ origin }) => {
      const input = fixture();
      try {
        input.blocks.get("page")!.set("prop:canvasOrigin", Y.Array.from<string | number | null>(origin));
        expect(() => validateNativeDocument(input.doc)).toThrow("Invalid Notes canvas origin.");
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc))))
          .toEqual({ ok: false, reason: "The canvas contains invalid canvas origin." });
      } finally { input.doc.destroy(); }
    });
  it.each([null, undefined, "[-400,-300]", [-400, -300], { x: -400, y: -300 }].map(origin => ({ origin })))
    ("rejects nonnative canvas origin representation before mount and save: %j", ({ origin }) => {
      const input = fixture();
      try {
        input.blocks.get("page")!.set("prop:canvasOrigin", origin);
        expect(() => validateNativeDocument(input.doc)).toThrow("Invalid Notes canvas origin.");
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc))))
          .toEqual({ ok: false, reason: "The canvas contains invalid canvas origin." });
      } finally { input.doc.destroy(); }
    });
  it.each(["surface", "note", "paragraph", "table", "shape", "nested", "inline"])
    ("rejects root canvas origin on unsupported native content: %s", (kind) => {
      const input = fixture();
      try {
        const origin = Y.Array.from([-400, -300]);
        if (kind === "shape") surfaceElements(input.blocks).get("shape")!.set("prop:canvasOrigin", origin);
        else if (kind === "nested") input.blocks.get("page")!.set("prop:extra", new Y.Map<unknown>([
          ["sys:flavour", "affine:page"], ["prop:canvasOrigin", origin],
        ]));
        else if (kind === "inline") (input.blocks.get("paragraph")!.get("prop:text") as Y.Text).format(0, 1, { canvasOrigin: [-400, -300] });
        else input.blocks.get(kind)!.set("prop:canvasOrigin", origin);
        expect(() => validateNativeDocument(input.doc)).toThrow("Invalid Notes canvas origin.");
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc))))
          .toEqual({ ok: false, reason: "The canvas contains invalid canvas origin." });
      } finally { input.doc.destroy(); }
    });
  it.each(["superseded", "deleted", "removed-coordinate", "wrong-retained-dimensions"])
    ("rejects malformed canvas origin retained in native snapshot history: %s", (kind) => {
      expect(check(({ blocks }) => {
        const page = blocks.get("page")!;
        const origin = Y.Array.from(kind === "wrong-retained-dimensions" ? [-400, -300, 0] : [1, -300]);
        page.set("prop:canvasOrigin", origin);
        if (kind === "deleted") page.delete("prop:canvasOrigin");
        else if (kind === "removed-coordinate") {
          origin.delete(0, 1);
          origin.insert(0, [-400]);
        } else page.set("prop:canvasOrigin", Y.Array.from([-400, -300]));
      })).toEqual({ ok: false, reason: "The canvas contains invalid canvas origin." });
    });
  it("accepts valid root canvas origin tuples after property replacement, undo deletion and native garbage collection", () => {
    expect(check(({ blocks }) => {
      const page = blocks.get("page")!;
      page.set("prop:canvasOrigin", Y.Array.from([-400, -300]));
      page.set("prop:canvasOrigin", Y.Array.from([-600, -500]));
      page.delete("prop:canvasOrigin");
    })).toEqual({ ok: true });
    const input = fixture();
    const restored = new Y.Doc();
    const blocks = restored.getMap<Y.Map<unknown>>("blocks");
    try {
      Y.applyUpdate(restored, Y.encodeStateAsUpdate(input.doc));
      blocks.get("page")!.set("prop:canvasOrigin", Y.Array.from([-400, -300]));
      blocks.get("page")!.delete("prop:canvasOrigin");
      expect(() => validateNativeDocument(restored)).not.toThrow();
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(restored)))).toEqual({ ok: true });
    } finally { input.doc.destroy(); restored.destroy(); }
  });
  it.each(["left", "center", "right"])("loads and saves native paragraph/list alignment %s without mutating the document", (alignment) => {
    const input = fixture();
    const restored = new Y.Doc({ gc: false });
    restored.getMap("blocks");
    try {
      input.blocks.get("paragraph")!.set("prop:alignment", alignment);
      appendList(input.blocks).set("prop:alignment", alignment);
      const before = Y.encodeStateAsUpdate(input.doc);
      expect(() => validateNativeDocument(input.doc)).not.toThrow();
      expect(Y.encodeStateAsUpdate(input.doc)).toEqual(before);
      const saved = serializeNotesDocument(envelope(input.doc));
      expect(assertSafeNotesDocumentJsonString(saved)).toEqual({ ok: true });
      Y.applyUpdate(restored, before);
      expect(() => validateNativeDocument(restored)).not.toThrow();
      const blocks = restored.getMap<Y.Map<unknown>>("blocks");
      expect(blocks.get("paragraph")!.get("prop:alignment")).toBe(alignment);
      expect(blocks.get("list")!.get("prop:alignment")).toBe(alignment);
    } finally { input.doc.destroy(); restored.destroy(); }
  });
  it("keeps older documents with absent alignment and negative native canvas positions loadable", () => {
    const input = fixture();
    try {
      appendList(input.blocks);
      input.blocks.get("note")!.set("prop:xywh", "[-400,-300,600,160]");
      surfaceElements(input.blocks).get("shape")!.set("xywh", "[-600,-500,100,80]");
      expect(input.blocks.get("paragraph")!.has("prop:alignment")).toBe(false);
      expect(input.blocks.get("list")!.has("prop:alignment")).toBe(false);
      expect(input.blocks.get("page")!.has("prop:canvasOrigin")).toBe(false);
      const before = Y.encodeStateAsUpdate(input.doc);
      expect(() => validateNativeDocument(input.doc)).not.toThrow();
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc)))).toEqual({ ok: true });
      expect(Y.encodeStateAsUpdate(input.doc)).toEqual(before);
      expect(input.blocks.get("page")!.has("prop:canvasOrigin")).toBe(false);
    } finally { input.doc.destroy(); }
  });
  it.each([null, undefined, false, 0, "", "justify", "LEFT", "center; color:red", [], { value: "center" }].map(alignment => ({ alignment })))
    ("rejects malformed native alignment before mount and authenticated save: %j", ({ alignment }) => {
      for (const id of ["paragraph", "list"]) {
        const input = fixture();
        try {
          appendList(input.blocks);
          input.blocks.get(id)!.set("prop:alignment", alignment);
          expect(() => validateNativeDocument(input.doc)).toThrow("Invalid Notes text alignment.");
          expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc))))
            .toEqual({ ok: false, reason: "The canvas contains invalid text alignment." });
        } finally { input.doc.destroy(); }
      }
    });
  it.each(["page", "note", "table", "shape", "nested", "nested-native", "inline"])
    ("rejects paragraph/list alignment stored on unsupported native content: %s", (kind) => {
      const input = fixture();
      try {
        if (kind === "shape") surfaceElements(input.blocks).get("shape")!.set("prop:alignment", "center");
        else if (kind === "nested") input.blocks.get("paragraph")!.set("prop:extra", { "prop:alignment": "center" });
        else if (kind === "nested-native") input.blocks.get("paragraph")!.set("prop:extra", new Y.Map<unknown>([
          ["sys:flavour", "affine:paragraph"], ["prop:alignment", "center"],
        ]));
        else if (kind === "inline") (input.blocks.get("paragraph")!.get("prop:text") as Y.Text).format(0, 1, { alignment: "center" });
        else input.blocks.get(kind)!.set("prop:alignment", "center");
        expect(() => validateNativeDocument(input.doc)).toThrow("Invalid Notes text alignment.");
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc))))
          .toEqual({ ok: false, reason: "The canvas contains invalid text alignment." });
      } finally { input.doc.destroy(); }
    });
  it.each(["superseded", "deleted", "deleted-block", "removed-inline"])
    ("rejects unsafe alignment retained in native history: %s", (kind) => {
      expect(check(({ blocks }) => {
        const paragraph = blocks.get("paragraph")!;
        if (kind === "removed-inline") {
          const text = paragraph.get("prop:text") as Y.Text;
          text.format(0, 1, { alignment: "justify" });
          text.format(0, 1, { alignment: null });
        } else {
          paragraph.set("prop:alignment", "justify");
          if (kind === "superseded") paragraph.set("prop:alignment", "left");
          else if (kind === "deleted") paragraph.delete("prop:alignment");
          else {
            (blocks.get("note")!.get("sys:children") as Y.Array<string>).delete(0, 1);
            blocks.delete("paragraph");
          }
        }
      })).toEqual({ ok: false, reason: "The canvas contains invalid text alignment." });
    });
  it("allows safe alignment changes and removed native blocks in retained undo history", () => {
    expect(check(({ blocks }) => {
      const paragraph = blocks.get("paragraph")!;
      paragraph.set("prop:alignment", "right");
      paragraph.set("prop:alignment", "left");
      paragraph.delete("prop:alignment");
      const list = appendList(blocks);
      list.set("prop:alignment", "center");
      (blocks.get("note")!.get("sys:children") as Y.Array<string>).delete(2, 1);
      blocks.delete("list");
    })).toEqual({ ok: true });
  });
  it("allows native garbage collection of removed alignment properties", () => {
    const input = fixture();
    const restored = new Y.Doc();
    const blocks = restored.getMap<Y.Map<unknown>>("blocks");
    try {
      Y.applyUpdate(restored, Y.encodeStateAsUpdate(input.doc));
      const paragraph = blocks.get("paragraph")!;
      paragraph.set("prop:alignment", "right");
      paragraph.set("prop:alignment", "left");
      paragraph.delete("prop:alignment");
      expect(() => validateNativeDocument(restored)).not.toThrow();
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(restored)))).toEqual({ ok: true });
    } finally { input.doc.destroy(); restored.destroy(); }
  });
  it("projects aligned formatted/list/table content through existing read access without exposing updates or permitting writes", () => {
    const input = fixture();
    try {
      const paragraph = input.blocks.get("paragraph")!;
      input.blocks.get("page")!.set("prop:canvasOrigin", Y.Array.from([-400, -300]));
      paragraph.set("prop:alignment", "center");
      (paragraph.get("prop:text") as Y.Text).format(0, 1, { bold: true });
      appendList(input.blocks).set("prop:alignment", "right");
      const document = envelope(input.doc, { legacyContent: "Private original note" });
      const raw = serializeNotesDocument(document);
      expect(assertSafeNotesDocumentJsonString(raw)).toEqual({ ok: true });
      expect(projectAgentNotesContent(raw)).toEqual({
        text: "Shape label\nA paragraph\nNative cell\nInspect handrail",
        content: { kind: "canvas", version: 1, blockCount: 6, shapeCount: 1 },
      });
      const projection = JSON.stringify(projectAgentNotesContent(raw));
      for (const excluded of [document.update, "Private original note", "prop:alignment", "prop:canvasOrigin", "-400", "-300", "center", "right", "bold"]) {
        expect(projection).not.toContain(excluded);
      }
      expect(publicToolCatalog()).toHaveLength(5);
      const id = "00000000-0000-4000-8000-000000000011";
      expect(validateToolInput("walkthrough_read", { id })).toBe(true);
      expect(validateToolInput("walkthrough_read", { id, alignment: "center" })).toBe(false);
      expect(validateToolInput("walkthrough_read", { id, canvasOrigin: [-400, -300] })).toBe(false);
      expect(validateToolInput("notes_align", { id, alignment: "center" })).toBe(false);
    } finally { input.doc.destroy(); }
  });
  it("accepts an empty native Boxed surface with a zero drawing count", () => {
    expect(check(({ blocks }) => surfaceElements(blocks).delete("shape"))).toEqual({ ok: true });
  });
  it.each(["bare-map", "wrong-marker", "extra-key", "non-map-value"])
    ("rejects malformed native Boxed surface: %s", (kind) => {
      const input = fixture();
      try {
        const initial = envelope(input.doc);
        const container = input.blocks.get("surface")!.get("prop:elements") as Y.Map<unknown>;
        if (kind === "bare-map") input.blocks.get("surface")!.set("prop:elements", new Y.Map());
        if (kind === "wrong-marker") container.set("type", "other");
        if (kind === "extra-key") container.set("extra", true);
        if (kind === "non-map-value") container.set("value", []);
        const update = Buffer.from(Y.encodeStateAsUpdate(input.doc)).toString("base64");
        expect(assertSafeNotesDocumentJsonString(serializeNotesDocument({ ...initial, update }))).toMatchObject({ ok: false });
      } finally { input.doc.destroy(); }
    });
  it("accepts the native spaceDoc blocks map, flat table cells, rich text and drawing attrs", () => {
    expect(check(({ blocks }) => {
      const text = blocks.get("paragraph")!.get("prop:text") as Y.Text;
      text.format(0, 1, { bold: true, link: "https://example.com/help" });
      blocks.get("table")!.set("prop:cells.row:second.text", new Y.Text("Second cell"));
      blocks.get("table")!.set("prop:columns.second.columnId", "second");
      blocks.get("table")!.set("prop:columns.second.order", "a1");
    })).toEqual({ ok: true });
  });
  it.each(["shape", "connector", "brush", "highlighter", "text"])
    ("accepts supported native %s elements", (type) => {
      expect(check(({ blocks }) => {
        const elements = surfaceElements(blocks);
        elements.get("shape")!.set("type", type);
        elements.get("shape")!.set("points", [[0, 0, 0.5], [5, 8, 1]]);
      })).toEqual({ ok: true });
    });
  it("accepts identical complete snapshot retries without conflating them with permission", () => {
    const { doc } = fixture();
    try {
      const raw = serializeNotesDocument(envelope(doc));
      expect(assertSafeNotesDocumentJsonString(raw)).toEqual({ ok: true });
      expect(assertSafeNotesDocumentJsonString(raw)).toEqual({ ok: true });
    } finally { doc.destroy(); }
  });
  it("rejects forged summaries including a hidden table-cell change", () => {
    expect(check(undefined, { summary: { text: "", blockCount: 0, shapeCount: 0 } })).toMatchObject({ ok: false });
    const input = fixture();
    try {
      const oldSummary = envelope(input.doc).summary;
      (input.blocks.get("table")!.get("prop:cells.row:column.text") as Y.Text).insert(0, "Hidden ");
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc, { summary: oldSummary })))).toMatchObject({ ok: false });
    } finally { input.doc.destroy(); }
  });
  it.each(["affine:image", "affine:attachment", "affine:embed-youtube", "future:unknown"])
    ("rejects unsupported block flavour %s", (flavour) => {
      expect(check(({ blocks }) => blocks.get("paragraph")!.set("sys:flavour", flavour))).toMatchObject({ ok: false });
    });
  it.each(["image", "group", "unknown"])("rejects unsupported surface type %s", (type) => {
    expect(check(({ blocks }) => {
      const elements = surfaceElements(blocks);
      elements.get("shape")!.set("type", type);
    })).toMatchObject({ ok: false });
  });
  it.each(["src", "sourceId", "url", "dataUrl", "blobId", "reference"])
    ("rejects media/reference attrs even inside an allowed drawing: %s", (key) => {
      expect(check(({ blocks }) => {
        const elements = surfaceElements(blocks);
        elements.get("shape")!.set(key, "https://external.example/file?token=secret");
      })).toMatchObject({ ok: false });
    });
  it.each(["javascript:alert(1)", "data:text/html,test", "blob:local", "//external.example", "https://example.com/storage/v1/object/sign/file?token=secret"])
    ("rejects unsafe rich-text links: %s", (link) => {
      expect(check(({ blocks }) => (blocks.get("paragraph")!.get("prop:text") as Y.Text).format(0, 1, { link }))).toMatchObject({ ok: false });
    });
  it("inspects retained deleted properties and marks, rather than only the live projection", () => {
    expect(check(({ blocks }) => {
      const paragraph = blocks.get("paragraph")!;
      paragraph.set("prop:src", "data:image/png;base64,hidden");
      paragraph.delete("prop:src");
    })).toMatchObject({ ok: false });
    expect(check(({ blocks }) => {
      const text = blocks.get("paragraph")!.get("prop:text") as Y.Text;
      text.format(0, 1, { link: "javascript:old" });
      text.format(0, 1, { link: null });
    })).toMatchObject({ ok: false });
  });
  it("allows native rich-text formatting resets without allowing null drawing colors", () => {
    expect(check(({ blocks }) => {
      const text = blocks.get("paragraph")!.get("prop:text") as Y.Text;
      text.format(0, 1, { color: "#fff" });
      text.format(0, 1, { color: null });
    })).toEqual({ ok: true });
  });
  it("rejects unknown root shares, disconnected blocks and cyclic hierarchies", () => {
    expect(check(({ doc }) => doc.getMap("metadata").set("hidden", "value"))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => blocks.set("orphan", block("orphan", "affine:paragraph")))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => (blocks.get("paragraph")!.get("sys:children") as Y.Array<string>).push(["note"]))).toMatchObject({ ok: false });
  });
  it("rejects a future block schema even when the outer engine claims to be current", () => {
    expect(check(({ blocks }) => blocks.get("table")!.set("sys:version", 99))).toMatchObject({ ok: false });
  });
  it("rejects embedded text objects, XML and binary content", () => {
    expect(check(({ blocks }) => (blocks.get("paragraph")!.get("prop:text") as Y.Text).insertEmbed(0, { image: "hidden" }))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => blocks.get("paragraph")!.set("prop:extra", new Y.XmlFragment()))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => blocks.get("paragraph")!.set("prop:extra", new Y.XmlHook("unsupported")))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => blocks.get("paragraph")!.set("prop:extra", new Uint8Array([1])))).toMatchObject({ ok: false });
  });
  it("bounds compact updates with enormous logical history without allocating that history", () => {
    const { doc } = fixture();
    try {
      doc.store.clients.set(1, [new Y.GC(Y.createID(1, 0), 4_000_001)]);
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(doc)))).toMatchObject({ ok: false });
    } finally { doc.destroy(); }
  });
  it("rejects excessive property nesting and nonfinite coordinates", () => {
    expect(check(({ blocks }) => {
      let value: unknown = "end";
      for (let i = 0; i < 70; i++) value = { nested: value };
      blocks.get("paragraph")!.set("prop:extra", value);
    })).toMatchObject({ ok: false });
    expect(check(({ blocks }) => blocks.get("paragraph")!.set("prop:rotate", Infinity))).toMatchObject({ ok: false });
  });
  it.each([
    ["shapeType", "arbitrary-unsupported-shape"], ["xywh", "not-json"],
    ["xywh", { x: 0, y: 0, width: 1, height: 1 }], ["xywh", "[0,0,1e300,1e300]"],
    ["xywh", "[0,0,-1,1]"], ["strokeWidth", -10], ["strokeStyle", "unknown"],
  ])("rejects malformed renderer properties %s", (key, value) => {
    expect(check(({ blocks }) => {
      const elements = surfaceElements(blocks);
      elements.get("shape")!.set(key as string, value);
    })).toMatchObject({ ok: false });
  });
  it("accepts supported styles and negative canvas positions within the generous bounds", () => {
    expect(check(({ blocks }) => {
      const elements = surfaceElements(blocks);
      elements.get("shape")!.set("shapeType", "triangle");
      elements.get("shape")!.set("xywh", "[-400,-300,200,100]");
      elements.get("shape")!.set("strokeStyle", "dash");
    })).toEqual({ ok: true });
  });
  it("rejects scalar rich text, negative column widths and native hierarchy mismatches", () => {
    expect(check(({ blocks }) => blocks.get("paragraph")!.set("prop:text", 123))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => blocks.get("table")!.set("prop:columns.column.width", -10))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => {
      (blocks.get("page")!.get("sys:children") as Y.Array<string>).delete(0, 1);
      (blocks.get("paragraph")!.get("sys:children") as Y.Array<string>).push(["surface"]);
    })).toMatchObject({ ok: false });
  });
  it("rejects malformed stroke pressure and endpoint positions", () => {
    expect(check(({ blocks }) => {
      const elements = surfaceElements(blocks);
      elements.get("shape")!.set("type", "brush");
      elements.get("shape")!.set("points", [[0, 0, 5]]);
    })).toMatchObject({ ok: false });
    expect(check(({ blocks }) => {
      const elements = surfaceElements(blocks);
      elements.get("shape")!.set("type", "connector");
      elements.get("shape")!.set("source", { position: "bad" });
    })).toMatchObject({ ok: false });
  });
  it.each(["#fff", "rgba(0, 0, 0, .5)", "var(--affine-primary-color)", { normal: "#fff" }, { dark: "#000", light: "#fff" }])
    ("accepts published native color representation %j", (color) => {
      expect(check(({ blocks }) => {
        const elements = surfaceElements(blocks);
        elements.get("shape")!.set("fillColor", color);
      })).toEqual({ ok: true });
    });
  it.each([null, 123, { normal: 123 }, "url(https://external.example/image)"])
    ("rejects malformed or fetching native color %j", (color) => {
      expect(check(({ blocks }) => {
        const elements = surfaceElements(blocks);
        elements.get("shape")!.set("fillColor", color);
      })).toMatchObject({ ok: false });
    });
  it.each(["normal", "themed"])("accepts a deleted native %s color map with safe retained children", (kind) => {
    expect(check(({ blocks }) => {
      const paragraph = blocks.get("paragraph")!;
      const color = new Y.Map<unknown>(kind === "normal" ? [["normal", "#fff"]] : [["dark", "#000"], ["light", "#fff"]]);
      paragraph.set("prop:color", color);
      paragraph.set("prop:color", "rgba(0, 0, 0, .5)");
      expect(color.toJSON()).toEqual({});
    })).toEqual({ ok: true });
  });
  it.each(["normal", "dark", "light"])("rejects an unsafe retained %s color child after the native map is deleted", (key) => {
    expect(check(({ blocks }) => {
      const paragraph = blocks.get("paragraph")!;
      const color = new Y.Map<unknown>([["normal", "#fff"], ["dark", "#000"], ["light", "#fff"]]);
      paragraph.set("prop:color", color);
      color.set(key, "url(https://external.example/hidden)");
      color.set(key, "#fff");
      paragraph.set("prop:color", "#fff");
      expect(color.toJSON()).toEqual({});
    })).toMatchObject({ ok: false, reason: "The canvas contains a malformed or unsafe color." });
  });
  it("rejects an unsafe superseded color child in a live native map", () => {
    expect(check(({ blocks }) => {
      const color = new Y.Map<unknown>([["normal", "#fff"]]);
      blocks.get("paragraph")!.set("prop:color", color);
      color.set("normal", "javascript:hidden");
      color.set("normal", "#fff");
      expect(color.toJSON()).toEqual({ normal: "#fff" });
    })).toMatchObject({ ok: false, reason: "The canvas contains a malformed or unsafe color." });
  });
  it.each(["empty", "invalid-child"])("rejects a live malformed native color map: %s", (kind) => {
    expect(check(({ blocks }) => {
      blocks.get("paragraph")!.set("prop:color", new Y.Map<unknown>(kind === "empty" ? [] : [["normal", 123]]));
    })).toMatchObject({ ok: false, reason: "The canvas contains a malformed or unsafe color." });
  });
  it("rejects missing or scalar table ordering before native edits use it", () => {
    expect(check(({ blocks }) => blocks.get("table")!.delete("prop:rows.row.order"))).toMatchObject({ ok: false });
    expect(check(({ blocks }) => blocks.get("table")!.set("prop:columns.column.order", 123))).toMatchObject({ ok: false });
  });
  it("rejects partial updates, malformed binaries and trailing bytes", () => {
    const input = fixture();
    try {
      const vector = Y.encodeStateVector(input.doc);
      (input.blocks.get("paragraph")!.get("prop:text") as Y.Text).insert(0, "delta");
      const partial = Buffer.from(Y.encodeStateAsUpdate(input.doc, vector)).toString("base64");
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc, { update: partial })))).toMatchObject({ ok: false });
      const bytes = Buffer.from(Y.encodeStateAsUpdate(input.doc));
      const trailing = Buffer.concat([bytes, Buffer.from([1])]).toString("base64");
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc, { update: trailing })))).toMatchObject({ ok: false });
      expect(assertSafeNotesDocumentJsonString(serializeNotesDocument(envelope(input.doc, { update: "AAAA" })))).toMatchObject({ ok: false });
    } finally { input.doc.destroy(); }
  });
  it("retains the existing TipTap image URL boundary for original content", () => {
    const safe = JSON.stringify({ type: "doc", content: [{ type: "image", attrs: { src: "/api/media-assets/asset/file" } }] });
    const unsafe = JSON.stringify({ type: "doc", content: [{ type: "image", attrs: { src: "data:image/png;base64,unsafe" } }] });
    expect(assertSafeNotesDocumentJsonString("ordinary text")).toEqual({ ok: true });
    expect(assertSafeNotesDocumentJsonString(safe)).toEqual({ ok: true });
    expect(assertSafeNotesDocumentJsonString(unsafe)).toMatchObject({ ok: false });
    expect(check(undefined, { legacyContent: safe })).toEqual({ ok: true });
    expect(check(undefined, { legacyContent: unsafe })).toMatchObject({ ok: false });
  });
  it("rejects deeply nested legacy content before the existing recursive image scan", () => {
    let node: unknown = { type: "text", text: "deep" };
    for (let i = 0; i < 70; i++) node = { type: "paragraph", content: [node] };
    expect(assertSafeNotesDocumentJsonString(JSON.stringify({ type: "doc", content: [node] }))).toMatchObject({ ok: false });
  });
  it("rejects invalid and unknown envelopes rather than silently saving them as empty", () => {
    expect(assertSafeNotesDocumentJsonString('{"type":"walkthru-notes",')).toMatchObject({ ok: false });
    expect(assertSafeNotesDocumentJsonString('{"type":"walkthru-notes","version":2}')).toMatchObject({ ok: false });
    expect(assertSafeNotesDocumentJsonString('{"other":"data"}')).toMatchObject({ ok: false });
  });
});
