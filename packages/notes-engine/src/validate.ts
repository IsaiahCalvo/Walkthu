import * as Y from "yjs";
import { NOTES_NATIVE_BOX_TYPE, isNotesMediaSourceId, notesMediaKindForType, NOTES_MEDIA_MAX_BYTES, validNotesMediaName } from "@walkthrough/shared";

const FLAVOURS = new Set(["affine:page","affine:surface","affine:note","affine:paragraph","affine:list","affine:table","affine:edgeless-text","affine:image","affine:attachment"]);
function mediaSource(key: string, value: unknown, parent: unknown) {
  const flavour=parent instanceof Y.Map ? parent.get("sys:flavour") ?? parent._map.get("sys:flavour")?.content.getContent()[0] : undefined;
  if(key !== "prop:sourceId" || !(parent instanceof Y.Map) || !parent.doc || parent._item?.parent !== parent.doc.getMap("blocks") ||
      !["affine:image","affine:attachment"].includes(String(flavour)) || !isNotesMediaSourceId(value)) throw new Error("Invalid Notes media reference.");
}
const ELEMENTS = new Set(["shape","connector","brush","highlighter","text"]);
const ALIGNMENTS = new Set(["left","center","right"]);
const geometryLimit = 10_000_000;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= geometryLimit;
const object = (value: unknown): value is Record<string,unknown> => !!value && typeof value === "object" && !Array.isArray(value);
function plain(value: unknown): unknown { return value instanceof Y.Map ? value.toJSON() : value; }
function bound(value: unknown) {
  if (typeof value !== "string") return false;
  try { const b:unknown = JSON.parse(value); return Array.isArray(b) && b.length === 4 && b.every(finite) && b[2] >= 0 && b[3] >= 0; } catch { return false; }
}
function text(value: unknown) { return value instanceof Y.Text && value.length <= 200_000; }
function endpoint(value: unknown) {
  const point = plain(value);
  return object(point) && (point.id === undefined || typeof point.id === "string") && (point.position === undefined || Array.isArray(point.position) && point.position.length === 2 && point.position.every(finite));
}
function alignment(value: unknown, parent: unknown) {
  if (!(parent instanceof Y.Map) || !parent.doc || parent._item?.parent !== parent.doc.getMap("blocks") ||
      !["affine:paragraph","affine:list"].includes(String(parent.get("sys:flavour"))) ||
      typeof value !== "string" || !ALIGNMENTS.has(value)) throw new Error("Invalid Notes text alignment.");
}
function canvasOrigin(value: unknown, parent: unknown) {
  if (!(parent instanceof Y.Map) || !parent.doc || parent._item?.parent !== parent.doc.getMap("blocks") ||
      parent.get("sys:flavour") !== "affine:page" || !(value instanceof Y.Array) || value.length !== 2 ||
      !value.toArray().every(coordinate=>finite(coordinate) && coordinate <= 0)) throw new Error("Invalid Notes canvas origin.");
}
function connectorCurve(key: string, value: unknown, parent: unknown, property: "walkthruCurve"|"walkthruCalloutKnee"="walkthruCurve") {
  const retained = (map: Y.Map<unknown>, property: string) => map.get(property) ?? map._map.get(property)?.content.getContent()[0];
  const elements = parent instanceof Y.Map ? parent._item?.parent : undefined;
  const wrapper = elements instanceof Y.Map ? elements._item?.parent : undefined;
  const surface = wrapper instanceof Y.Map ? wrapper._item?.parent : undefined;
  if (key !== property || !(parent instanceof Y.Map) || !parent.doc ||
      retained(parent, "type") !== "connector" || !(elements instanceof Y.Map) || parent._item?.parentSub === null ||
      !(wrapper instanceof Y.Map) || elements._item?.parentSub !== "value" || retained(wrapper, "type") !== NOTES_NATIVE_BOX_TYPE ||
      !(surface instanceof Y.Map) || wrapper._item?.parentSub !== "prop:elements" || retained(surface, "sys:flavour") !== "affine:surface" ||
      surface._item?.parent !== parent.doc.getMap("blocks") || !Array.isArray(value) || value.length !== 2 || !value.every(finite)) {
    throw new Error(property === "walkthruCurve" ? "Invalid Notes connector curve." : "Invalid Notes callout knee.");
  }
}
function validInk(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > 64) return false;
  let rings = 0, vertices = 0;
  for (const polygon of value) {
    if (!Array.isArray(polygon) || !polygon.length) return false;
    for (const ring of polygon) {
      if (++rings > 128 || !Array.isArray(ring) || ring.length < 4 || (vertices += ring.length) > 32768) return false;
      let area = 0;
      for (let index = 0; index < ring.length; index++) {
        const point = ring[index];
        if (!Array.isArray(point) || point.length !== 2 || !point.every(finite)) return false;
        if (index) area += (ring[index - 1][0] - ring[0][0]) * (point[1] - ring[0][1]) - (point[0] - ring[0][0]) * (ring[index - 1][1] - ring[0][1]);
      }
      if (!area || ring[0][0] !== ring.at(-1)![0] || ring[0][1] !== ring.at(-1)![1]) return false;
    }
  }
  return true;
}
function ink(key: string, value: unknown, parent: unknown) {
  const retained = (map: Y.Map<unknown>, property: string) => map.get(property) ?? map._map.get(property)?.content.getContent()[0];
  const elements = parent instanceof Y.Map ? parent._item?.parent : undefined;
  const wrapper = elements instanceof Y.Map ? elements._item?.parent : undefined;
  const surface = wrapper instanceof Y.Map ? wrapper._item?.parent : undefined;
  if (key !== "walkthruInk" || !(parent instanceof Y.Map) || !parent.doc ||
      !["brush", "highlighter"].includes(String(retained(parent, "type"))) || !(elements instanceof Y.Map) || parent._item?.parentSub === null ||
      !(wrapper instanceof Y.Map) || elements._item?.parentSub !== "value" || retained(wrapper, "type") !== NOTES_NATIVE_BOX_TYPE ||
      !(surface instanceof Y.Map) || wrapper._item?.parentSub !== "prop:elements" || retained(surface, "sys:flavour") !== "affine:surface" ||
      surface._item?.parent !== parent.doc.getMap("blocks") || !validInk(value)) throw new Error("Invalid Notes retained ink.");
}
function calloutAssociation(element: Y.Map<unknown>, blocks: Y.Map<Y.Map<unknown>>, labels: Set<string>) {
  if(!element.has("walkthruCalloutKnee"))return;
  const source=plain(element.get("source")),target=plain(element.get("target"));
  const id=object(source) && typeof source.id === "string" ? source.id : undefined;
  const note=id ? blocks.get(id) : undefined;
  if(element.get("type") !== "connector" || element.get("mode") !== 0 || element.has("walkthruCurve") ||
      !id || !note || note.get("sys:flavour") !== "affine:note" || note.get("prop:displayMode") !== "edgeless" || labels.has(id) ||
      !object(target) || target.id !== undefined || !Array.isArray(target.position) || target.position.length !== 2 || !target.position.every(finite)) {
    throw new Error("Invalid Notes callout attachment.");
  }
  labels.add(id);
}
/** Validate before instantiating native models or exposing imported content. */
export function validateNativeDocument(doc: Y.Doc) {
  if ([...doc.share.keys()].some(key=>key !== "blocks")) throw new Error("Unsupported Notes document data.");
  const blocks = doc.getMap<Y.Map<unknown>>("blocks");
  if (!blocks.size || blocks.size > 100_000) throw new Error("Invalid Notes block count.");
  let root: string | undefined; const parents = new Map<string,string>();
  let visitedValues = 0;
  function inspect(value: unknown,depth=0) {
    if (++visitedValues > 400_000 || depth > 32) throw new Error("Notes document exceeds its structural limits.");
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Invalid numeric Notes data.");
    if (value instanceof Y.Text) {
      if (value.length > 200_000) throw new Error("Notes text exceeds its limits.");
      for(const delta of value.toDelta()) {
        if(typeof delta.insert !== "string") throw new Error("Embedded text objects are unsupported.");
        for(const [key,attribute] of Object.entries(delta.attributes ?? {})) {
          if(key === "alignment" || key === "prop:alignment") throw new Error("Invalid Notes text alignment.");
          if(key === "canvasOrigin" || key === "prop:canvasOrigin") throw new Error("Invalid Notes canvas origin.");
          if(key.split(/[.:]/).at(-1) === "walkthruCurve") throw new Error("Invalid Notes connector curve.");
          if(key.split(/[.:]/).at(-1) === "walkthruCalloutKnee") throw new Error("Invalid Notes callout knee.");
          if(key.split(/[.:]/).at(-1) === "walkthruInk") throw new Error("Invalid Notes retained ink.");
          if(key === "link" && !(typeof attribute === "string" && /^(https?:\/\/|mailto:|tel:)/i.test(attribute))) throw new Error("Unsupported Notes link.");
          if(["reference","mention","latex","footnote"].includes(key)) throw new Error("Unsupported Notes inline content.");
          inspect(attribute,depth+1);
        }
      }
    } else if(value instanceof Y.Map) {
      for(const [key,entry] of value) { if(["__proto__","constructor","prototype"].includes(key))throw new Error("Invalid Notes data key.");if(key.split(/[.:]/).at(-1) === "sourceId")mediaSource(key,entry,value);if(key === "prop:alignment")alignment(entry,value);if(key === "prop:canvasOrigin")canvasOrigin(entry,value);if(key.split(/[.:]/).at(-1) === "walkthruCurve")connectorCurve(key,entry,value);if(key.split(/[.:]/).at(-1) === "walkthruCalloutKnee")connectorCurve(key,entry,value,"walkthruCalloutKnee");if(key.split(/[.:]/).at(-1) === "walkthruInk")ink(key,entry,value);inspect(entry,depth+1); }
    } else if(value instanceof Y.Array || Array.isArray(value)) {
      const items = value instanceof Y.Array ? value.toArray() : value;
      if(items.length > 100_000)throw new Error("Notes array exceeds its limits.");for(const item of items)inspect(item,depth+1);
    } else if(object(value)) for(const [key,entry] of Object.entries(value)) {if(["__proto__","constructor","prototype"].includes(key))throw new Error("Invalid Notes data key.");if(key.split(/[.:]/).at(-1) === "sourceId")mediaSource(key,entry,value);if(key === "prop:alignment")alignment(entry,value);if(key === "prop:canvasOrigin")canvasOrigin(entry,value);if(key.split(/[.:]/).at(-1) === "walkthruCurve")connectorCurve(key,entry,value);if(key.split(/[.:]/).at(-1) === "walkthruCalloutKnee")connectorCurve(key,entry,value,"walkthruCalloutKnee");if(key.split(/[.:]/).at(-1) === "walkthruInk")ink(key,entry,value);inspect(entry,depth+1);}
  }
  for(const [id,block] of blocks) {
    if(!(block instanceof Y.Map) || block.get("sys:id") !== id || !FLAVOURS.has(String(block.get("sys:flavour"))) || !Number.isInteger(block.get("sys:version"))) throw new Error("Unsupported or malformed Notes block.");
    const flavour=String(block.get("sys:flavour")),children=block.get("sys:children");
    if(!(children instanceof Y.Array) || children.length > 100_000)throw new Error("Invalid Notes block children.");
    if(flavour === "affine:page") { if(root)throw new Error("Notes requires one document root.");root=id;if(!text(block.get("prop:title")))throw new Error("Invalid Notes title."); }
    if(["affine:note","affine:edgeless-text"].includes(flavour) && !bound(block.get("prop:xywh")))throw new Error("Invalid Notes block geometry.");
    if(["affine:image","affine:attachment"].includes(flavour)) {
      const size=block.get("prop:size");
      if(!isNotesMediaSourceId(block.get("prop:sourceId")) || !bound(block.get("prop:xywh")) || typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0 || size > NOTES_MEDIA_MAX_BYTES || children.length)throw new Error("Invalid Notes media.");
      if(flavour === "affine:attachment" && (!validNotesMediaName(block.get("prop:name")) || !["audio","video"].includes(String(notesMediaKindForType(block.get("prop:type")))) ||
          typeof block.get("prop:embed") !== "boolean" || (typeof block.get("prop:style") !== "string" || !["cubeThick","horizontalThin","pdf","citation","video"].includes(block.get("prop:style") as string)) || block.get("prop:footnoteIdentifier") != null))throw new Error("Invalid Notes attachment.");
    }
    if(["affine:paragraph","affine:list"].includes(flavour)) {
      if(!text(block.get("prop:text")))throw new Error("Invalid Notes rich text.");
      const type=block.get("prop:type");
      if(flavour === "affine:list" && (!["bulleted","numbered","todo","toggle"].includes(String(type)) || typeof block.get("prop:checked") !== "boolean"))throw new Error("Invalid Notes list.");
      if(flavour === "affine:paragraph" && !["text","quote","h1","h2","h3","h4","h5","h6"].includes(String(type)))throw new Error("Invalid Notes paragraph.");
    }
    if(flavour === "affine:table") {
      const rows=new Set<string>(),columns=new Set<string>();
      for(const [key,value] of block) {
        const row=/^prop:rows\.([^.]+)\.rowId$/.exec(key),column=/^prop:columns\.([^.]+)\.columnId$/.exec(key);
        if(row) {if(value!==row[1])throw new Error("Invalid table row.");rows.add(row[1]);}
        if(column) {if(value!==column[1])throw new Error("Invalid table column.");columns.add(column[1]);}
        if(/^prop:columns\.[^.]+\.width$/.test(key) && (!finite(value)||value<24||value>10_000))throw new Error("Invalid table column width.");
        if(/^prop:cells\.[^.]+\.text$/.test(key) && !text(value))throw new Error("Invalid table cell text.");
      }
      if(!rows.size||!columns.size||rows.size>1000||columns.size>1000||rows.size*columns.size>100_000)throw new Error("Invalid Notes table size.");
      for(const r of rows)for(const c of columns)if(!text(block.get(`prop:cells.${r}:${c}.text`)))throw new Error("Missing Notes table cell.");
    }
    for(const child of children.toArray()) { if(typeof child !== "string" || !blocks.has(child) || parents.has(child))throw new Error("Invalid Notes block hierarchy.");parents.set(child,id); }
    const elementBox=block.get("prop:elements");
    if(flavour === "affine:surface") {
      if(!(elementBox instanceof Y.Map)||elementBox.size!==2||elementBox.get("type")!==NOTES_NATIVE_BOX_TYPE)throw new Error("Invalid Notes surface wrapper.");
      const elements=elementBox.get("value");
      if(!(elements instanceof Y.Map)||elements.size>100_000)throw new Error("Invalid Notes surface.");
      for(const [key,value] of elements) {
        if(!(value instanceof Y.Map)||value.get("id") !== key||!ELEMENTS.has(String(value.get("type"))))throw new Error("Unsupported Notes canvas element.");
        const type=String(value.get("type"));
        if(type !== "connector" && !bound(value.get("xywh")))throw new Error("Invalid Notes element geometry.");
        if(type === "shape" && !["rect","ellipse","diamond","triangle"].includes(String(value.get("shapeType"))))throw new Error("Unsupported Notes shape.");
        if(type === "brush" || type === "highlighter") {
          const points=plain(value.get("points")),width=value.get("lineWidth");
          if(!finite(width)||width<.5||width>64||!Array.isArray(points)||!points.length||points.length>100_000||!points.every(p=>Array.isArray(p)&&p.length>=2&&p.length<=3&&p.every(finite)&&(p[2]===undefined||p[2]>=0&&p[2]<=1)))throw new Error("Invalid Notes ink stroke.");
        }
        if(type === "shape" || type === "connector") { const width=value.get("strokeWidth");if(!finite(width)||width<.5||width>64)throw new Error("Invalid Notes stroke width."); }
        if(type === "connector" && (!endpoint(value.get("source"))||!endpoint(value.get("target"))||![0,1,2].includes(Number(value.get("mode")))))throw new Error("Invalid Notes connector.");
        if(type === "text" && !text(value.get("text")))throw new Error("Invalid Notes canvas text.");
      }
    } else if(elementBox !== undefined)throw new Error("Unexpected Notes surface data.");
    inspect(block);
  }
  if(!root || parents.has(root))throw new Error("Invalid Notes document root.");
  const reached=new Set<string>();
  const walk=(id:string,depth=0)=>{if(depth>32||reached.has(id))throw new Error("Invalid Notes block hierarchy.");reached.add(id);for(const child of (blocks.get(id)!.get("sys:children") as Y.Array<string>).toArray())walk(child,depth+1);};
  walk(root);if(reached.size!==blocks.size)throw new Error("Detached Notes blocks are unsupported.");
  const calloutLabels=new Set<string>();
  for(const block of blocks.values())if(block.get("sys:flavour") === "affine:surface") {
    const elements=(block.get("prop:elements") as Y.Map<unknown>).get("value") as Y.Map<Y.Map<unknown>>;
    for(const element of elements.values())calloutAssociation(element,blocks,calloutLabels);
  }
  // Bends are atomic tuples. A malformed superseded/deleted bend must not enter
  // the editor through retained Undo history either.
  let retainedInkNodes = 0;
  const inspectRetainedInk = (value: unknown, depth = 0) => {
    if (++retainedInkNodes > 400_000 || depth > 32) throw new Error("Notes document exceeds its structural limits.");
    if (Array.isArray(value)) for (const entry of value) inspectRetainedInk(entry, depth + 1);
    else if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) for (const [key, entry] of Object.entries(value)) {
      if (key.split(/[.:]/).at(-1) === "walkthruInk") ink(key, entry, value);
      inspectRetainedInk(entry, depth + 1);
    }
  };
  for (const structs of doc.store.clients.values()) for (const struct of structs) {
    if (!(struct instanceof Y.Item)) continue;
    if (struct.parentSub?.split(/[.:]/).at(-1) === "walkthruInk") for (const value of struct.content.getContent()) ink(struct.parentSub, value, struct.parent);
    if (struct.content instanceof Y.ContentAny || struct.content instanceof Y.ContentJSON) for (const value of struct.content.getContent()) inspectRetainedInk(value);
    if (struct.content instanceof Y.ContentFormat && struct.content.key.split(/[.:]/).at(-1) === "walkthruInk") throw new Error("Invalid Notes retained ink.");
    if(struct.parentSub?.split(/[.:]/).at(-1) === "sourceId")for(const value of struct.content.getContent())mediaSource(struct.parentSub,value,struct.parent);
    if(struct.content instanceof Y.ContentFormat && struct.content.key.split(/[.:]/).at(-1) === "sourceId")throw new Error("Invalid Notes media reference.");
    if (struct.parentSub?.split(/[.:]/).at(-1) === "walkthruCurve") {
      for (const value of struct.content.getContent()) connectorCurve(struct.parentSub, value, struct.parent);
    }
    if (struct.parentSub?.split(/[.:]/).at(-1) === "walkthruCalloutKnee") {
      for (const value of struct.content.getContent()) connectorCurve(struct.parentSub, value, struct.parent,"walkthruCalloutKnee");
    }
    if (struct.content instanceof Y.ContentFormat && struct.content.key.split(/[.:]/).at(-1) === "walkthruCurve") throw new Error("Invalid Notes connector curve.");
    if (struct.content instanceof Y.ContentFormat && struct.content.key.split(/[.:]/).at(-1) === "walkthruCalloutKnee") throw new Error("Invalid Notes callout knee.");
  }
}
