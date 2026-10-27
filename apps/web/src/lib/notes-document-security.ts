import {
  MAX_NOTES_MODEL_COUNT,
  NOTES_NATIVE_BOX_TYPE,
  notesBlockSnapshotSummary,
  parseNotesDocument,
  type NotesDocumentV1,
  isNotesMediaSourceId, notesMediaKindForType, NOTES_MEDIA_MAX_BYTES, NOTES_MEDIA_MAX_REFERENCES, validNotesMediaName,
  type NotesMediaAccessReference,
} from "@walkthrough/shared";
import * as Y from "yjs";
import {
  assertSafeTipTapContentJsonString,
  type TipTapContentSecurityResult,
} from "./tiptap-content-security";

// Published schema versions in the pinned BlockSuite 0.22.4 engine.
const SUPPORTED_BLOCKS: Readonly<Record<string, number>> = {
  "affine:page": 2, "affine:surface": 5, "affine:note": 1, "affine:paragraph": 1,
  "affine:list": 1, "affine:table": 1, "affine:edgeless-text": 1,
  "affine:image": 1, "affine:attachment": 1,
};
const SUPPORTED_ELEMENTS = new Set(["shape", "connector", "brush", "highlighter", "text"]);
const SUPPORTED_ALIGNMENTS = new Set(["left", "center", "right"]);
const MAX_STRUCTS = MAX_NOTES_MODEL_COUNT * 2;
const MAX_CLOCK_UNITS = 4_000_000;
const MAX_VALUE_NODES = MAX_NOTES_MODEL_COUNT * 4;
const MAX_DEPTH = 64;
const MAX_GEOMETRY = 10_000_000;
const SUPPORTED_STYLES: Readonly<Record<string, readonly unknown[]>> = {
  shapeType: ["rect", "ellipse", "diamond", "triangle"], shapeStyle: ["General", "Scribbled"],
  strokeStyle: ["solid", "dash", "none"], frontEndpointStyle: ["Arrow", "Circle", "Diamond", "None", "Triangle"],
  rearEndpointStyle: ["Arrow", "Circle", "Diamond", "None", "Triangle"], mode: [0, 1, 2],
};
const COLOR_FIELDS = new Set(["color", "stroke", "strokeColor", "fillColor", "background", "backgroundColor", "borderColor"]);
const SUPPORTED_CHILDREN: Readonly<Record<string, readonly string[]>> = {
  "affine:page": ["affine:surface", "affine:note"],
  "affine:surface": ["affine:edgeless-text", "affine:image", "affine:attachment"],
  "affine:image": [], "affine:attachment": [],
  "affine:note": ["affine:paragraph", "affine:list", "affine:table"],
  "affine:edgeless-text": ["affine:paragraph", "affine:list"],
  "affine:paragraph": ["affine:paragraph", "affine:list"],
  "affine:list": ["affine:paragraph", "affine:list"],
  "affine:table": [],
};
const UNSAFE_KEYS = /(?:^|[.:])(?:src|url|sourceId|blobId|attachment|dataUrl|reference|referenceInfo)(?:$|[.:])/i;

export type NotesContentSecurityResult = { ok: true; mediaReferences?: NotesMediaAccessReference[] } | { ok: false; reason: string };
function invalid(reason: string): NotesContentSecurityResult {
  return { ok: false, reason };
}

/** Validate snapshots before the existing authenticated note RPC stores them. */
export function assertSafeNotesDocumentJsonString(text: string): NotesContentSecurityResult {
  const parsed = parseNotesDocument(text);
  if (parsed.kind === "empty" || parsed.kind === "legacy") {
    // Existing app-routed TipTap image protection also applies to legacy imports.
    return inspectLegacy(text);
  }
  if (parsed.kind !== "canvas") return invalid(parsed.reason);
  if (parsed.document.legacyContent !== undefined) {
    const legacy = parseNotesDocument(parsed.document.legacyContent);
    if (legacy.kind !== "empty" && legacy.kind !== "legacy") {
      return invalid("The retained original note format is not supported.");
    }
    const retained = inspectLegacy(parsed.document.legacyContent);
    if (!retained.ok) return retained;
  }
  return inspectCanvasSnapshot(parsed.document);
}

function inspectLegacy(text: string): TipTapContentSecurityResult {
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { return assertSafeTipTapContentJsonString(text); }
  const pending = [{ value, depth: 0 }];
  let count = 0;
  while (pending.length) {
    const entry = pending.pop()!;
    if (++count > MAX_VALUE_NODES || entry.depth > MAX_DEPTH) {
      return invalid("Notes content exceeds its structural limits.");
    }
    if (entry.value && typeof entry.value === "object") {
      for (const child of Object.values(entry.value)) pending.push({ value: child, depth: entry.depth + 1 });
    }
  }
  return assertSafeTipTapContentJsonString(text);
}

function inspectCanvasSnapshot(document: NotesDocumentV1): NotesContentSecurityResult {
  const doc = new Y.Doc({ gc: false });
  // Root shared types have no constructor in a binary update; declare ours first.
  const blocks = doc.getMap<Y.Map<unknown>>("blocks");
  try {
    const bytes = Buffer.from(document.update, "base64");
    const decoded = Y.decodeUpdate(bytes);
    let clockUnits = 0;
    if (decoded.structs.length > MAX_STRUCTS) throw new Error("Notes snapshot exceeds its structural limits.");
    for (const struct of decoded.structs) {
      clockUnits += struct.length;
      if (!Number.isSafeInteger(struct.length) || struct.length < 1 || clockUnits > MAX_CLOCK_UNITS) {
        throw new Error("Notes snapshot exceeds its structural limits.");
      }
    }
    Y.applyUpdate(doc, bytes);
    if (doc.store.pendingStructs || doc.store.pendingDs) {
      throw new Error("Notes must contain a complete canvas snapshot.");
    }
    // Reject trailing data and alternative/non-complete encodings. Retries of the
    // same complete snapshot remain valid; authorization is the action's job.
    if (!Buffer.from(Y.encodeStateAsUpdate(doc)).equals(bytes)) {
      throw new Error("Notes must contain a canonical complete canvas snapshot.");
    }
    if (doc.share.size !== 1 || doc.subdocs.size || blocks._start !== null ||
        blocks.size === 0 || blocks.size > MAX_NOTES_MODEL_COUNT) {
      throw new Error("The canvas contains unsupported shared content.");
    }
    // Retained undo history is stored in the snapshot too. Inspect its scalar
    // properties and rich-text marks even when their current values were deleted.
    const colorMaps = new Set<Y.Map<unknown>>();
    const originArrays = new Set<Y.Array<unknown>>();
    for (const structs of doc.store.clients.values()) for (const struct of structs) {
      if (struct instanceof Y.Item && struct.parentSub !== null &&
          COLOR_FIELDS.has(struct.parentSub.split(/[.:]/).at(-1)!) &&
          struct.content instanceof Y.ContentType && struct.content.type instanceof Y.Map) {
        colorMaps.add(struct.content.type);
      }
      if (struct instanceof Y.Item && struct.parentSub === "prop:canvasOrigin" &&
          struct.content instanceof Y.ContentType && struct.content.type instanceof Y.Array) {
        originArrays.add(struct.content.type);
      }
    }
    for (const structs of doc.store.clients.values()) for (const struct of structs) {
      if (!(struct instanceof Y.Item)) continue;
      if (struct.parentSub !== null) {
        const values = struct.content.getContent();
        const colorProperty = COLOR_FIELDS.has(struct.parentSub.split(/[.:]/).at(-1)!);
        // Deleting a native color map also deletes its children, leaving an
        // empty current projection. Validate its retained scalar history below;
        // live empty color maps still fail the ordinary property check.
        // Garbage-collected curve entries retain a key but no value. Validate
        // actual retained tuples, without inventing an undefined curve value.
        for (const value of colorProperty || ["prop:sourceId", "prop:alignment", "prop:canvasOrigin", "walkthruCurve", "walkthruCalloutKnee", "walkthruInk"].includes(struct.parentSub) ? values : [values[0]]) {
          const deletedColorMap = struct.deleted && value instanceof Y.Map && value.size === 0 && colorMaps.has(value);
          assertSafeProperty(struct.parentSub, deletedColorMap ? undefined : value, false, struct.parent);
        }
        if (struct.parent instanceof Y.Map && colorMaps.has(struct.parent) &&
            ["normal", "dark", "light"].includes(struct.parentSub) && values.some(value => !safeColorString(value))) {
          throw new Error("The canvas contains a malformed or unsafe color.");
        }
      }
      const content = struct.content;
      if (content instanceof Y.ContentFormat) {
        assertSafeProperty(content.key, content.value, true);
        inspectValues(content.value);
      }
      if (content instanceof Y.ContentDoc || content instanceof Y.ContentBinary || content instanceof Y.ContentEmbed) {
        throw new Error("The canvas contains unsupported embedded content.");
      }
      if (content instanceof Y.ContentAny || content instanceof Y.ContentJSON) inspectValues(content.getContent());
      if (content instanceof Y.ContentType &&
          ![Y.Map, Y.Array, Y.Text].some((type) => content.type.constructor === type)) {
        throw new Error("The canvas contains unsupported embedded content.");
      }
    }
    for (const origin of originArrays) {
      if (!validCanvasOrigin(origin, true)) throw new Error("The canvas contains invalid canvas origin.");
    }
    inspectBlocks(blocks);
    inspectValues(blocks);
    const summary = notesBlockSnapshotSummary(blocks.toJSON());
    if (summary.text !== document.summary.text || summary.blockCount !== document.summary.blockCount ||
        summary.shapeCount !== document.summary.shapeCount) {
      throw new Error("Notes summary does not match its canvas content.");
    }
    const mediaReferences = collectNotesMediaReferences(doc);
    return mediaReferences.length ? { ok: true, mediaReferences } : { ok: true };
  } catch (error) {
    return invalid(error instanceof Error ? error.message : "The canvas snapshot could not be read.");
  } finally {
    doc.destroy();
  }
}

function retainedProperty(map: Y.Map<unknown>, key: string) {
  return map.get(key) ?? map._map.get(key)?.content.getContent()[0];
}
function mediaBlock(parent: unknown): parent is Y.Map<unknown> {
  return parent instanceof Y.Map && !!parent.doc && parent._item?.parent === parent.doc.getMap("blocks") &&
    ["affine:image", "affine:attachment"].includes(String(retainedProperty(parent, "sys:flavour")));
}
function collectNotesMediaReferences(doc: Y.Doc): NotesMediaAccessReference[] {
  const references = new Map<string, NotesMediaAccessReference>();
  const add = (block: Y.Map<unknown>, ref: unknown, retainedOnly: boolean) => {
    if (!isNotesMediaSourceId(ref)) throw new Error("The canvas contains an invalid media reference.");
    const kind = retainedProperty(block, "sys:flavour") === "affine:image" ? "photo" : notesMediaKindForType(retainedProperty(block, "prop:type"));
    if (!kind || kind === "photo" && retainedProperty(block, "sys:flavour") !== "affine:image") throw new Error("The canvas contains an invalid media type.");
    const previous = references.get(ref);
    if (previous && previous.kind !== kind) throw new Error("The canvas contains inconsistent media references.");
    if (!previous || !retainedOnly) references.set(ref, { ref, kind, ...(retainedOnly ? { retainedOnly: true } : {}) });
    if (references.size > NOTES_MEDIA_MAX_REFERENCES) throw new Error("Notes supports up to 100 media references.");
  };
  for (const block of doc.getMap<Y.Map<unknown>>("blocks").values()) if (mediaBlock(block)) add(block, block.get("prop:sourceId"), false);
  for (const structs of doc.store.clients.values()) for (const item of structs) if (item instanceof Y.Item && item.parentSub === "prop:sourceId" && mediaBlock(item.parent)) {
    for (const ref of item.content.getContent()) add(item.parent, ref, true);
  }
  return [...references.values()];
}

function inspectBlocks(blocks: Y.Map<Y.Map<unknown>>) {
  const childrenById = new Map<string, string[]>();
  let rootId: string | undefined;
  let surfaceCount = 0;
  let shapeCount = 0;
  const calloutLabels = new Set<string>();
  for (const [id, block] of blocks) {
    if (!id || id.length > 256 || !(block instanceof Y.Map) || block.get("sys:id") !== id ||
        !Object.hasOwn(SUPPORTED_BLOCKS, String(block.get("sys:flavour"))) ||
        block.get("sys:version") !== SUPPORTED_BLOCKS[String(block.get("sys:flavour"))]) {
      throw new Error("The canvas contains an unsupported or malformed block.");
    }
    const children = block.get("sys:children");
    if (!(children instanceof Y.Array) || children.length > MAX_NOTES_MODEL_COUNT) {
      throw new Error("The canvas block hierarchy is malformed.");
    }
    const ids: unknown[] = children.toArray();
    if (ids.some((child) => typeof child !== "string" || !blocks.has(child))) {
      throw new Error("The canvas block hierarchy is incomplete.");
    }
    childrenById.set(id, ids as string[]);
    const flavour = block.get("sys:flavour");
    if (ids.some((child) => !SUPPORTED_CHILDREN[String(flavour)].includes(String(blocks.get(child as string)!.get("sys:flavour"))))) {
      throw new Error("The canvas contains an unsupported block hierarchy.");
    }
    inspectBlockProperties(block, String(flavour));
    if (flavour === "affine:page") {
      if (rootId !== undefined) throw new Error("The canvas must contain one page.");
      rootId = id;
    }
    for (const key of block.keys()) {
      if (!["sys:id", "sys:flavour", "sys:version", "sys:children"].includes(key) && !key.startsWith("prop:")) {
        throw new Error("The canvas block properties are malformed.");
      }
    }
    const container = block.get("prop:elements");
    if (flavour === "affine:surface") {
      if (++surfaceCount > 1 || !(container instanceof Y.Map) || container.size !== 2 ||
          container.get("type") !== NOTES_NATIVE_BOX_TYPE || !(container.get("value") instanceof Y.Map)) {
        throw new Error("The canvas surface is malformed.");
      }
      const elements = container.get("value") as Y.Map<unknown>;
      for (const [elementId, element] of elements) {
        if (!elementId || elementId.length > 256 || !(element instanceof Y.Map) ||
            !SUPPORTED_ELEMENTS.has(String(element.get("type")))) {
          throw new Error("The canvas contains an unsupported drawing or media element.");
        }
        inspectElementProperties(element);
        if (element.has("walkthruCalloutKnee")) {
          const source = element.get("source") as Record<string, unknown> | undefined;
          const target = element.get("target") as Record<string, unknown> | undefined;
          const labelId = typeof source?.id === "string" ? source.id : undefined;
          const note = labelId ? blocks.get(labelId) : undefined;
          if (element.get("type") !== "connector" || element.get("mode") !== 0 || element.has("walkthruCurve") ||
              !labelId || !note || note.get("sys:flavour") !== "affine:note" || note.get("prop:displayMode") !== "edgeless" || calloutLabels.has(labelId) ||
              !target || target.id !== undefined || !Array.isArray(target.position) || target.position.length !== 2 ||
              !target.position.every(value => boundedNumber(value, -MAX_GEOMETRY, MAX_GEOMETRY))) {
            throw new Error("The canvas contains invalid callout attachment.");
          }
          calloutLabels.add(labelId);
        }
        if (++shapeCount > MAX_NOTES_MODEL_COUNT) throw new Error("Notes contains too many drawings.");
      }
    } else if (container !== undefined) {
      throw new Error("Drawing elements must belong to the canvas surface.");
    }
  }
  if (rootId === undefined) throw new Error("The canvas must contain one page.");
  const pending: Array<{ id: string; depth: number }> = [{ id: rootId, depth: 0 }];
  const seen = new Set<string>();
  while (pending.length) {
    const { id, depth } = pending.pop()!;
    if (seen.has(id) || depth > MAX_DEPTH) throw new Error("The canvas block hierarchy is invalid.");
    seen.add(id);
    for (const child of childrenById.get(id)!) pending.push({ id: child, depth: depth + 1 });
  }
  if (seen.size !== blocks.size) throw new Error("The canvas contains disconnected blocks.");
}

function boundedNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function validGeometry(value: unknown, serialized = true): boolean {
  if (serialized) {
    if (typeof value !== "string" || value.length > 256) return false;
    try { value = JSON.parse(value); } catch { return false; }
  }
  return Array.isArray(value) && value.length === 4 &&
    value.every((entry, index) => boundedNumber(entry, index < 2 ? -MAX_GEOMETRY : 0, MAX_GEOMETRY));
}

function validCanvasOrigin(value: unknown, retained = false): boolean {
  if (!(value instanceof Y.Array)) return false;
  const coordinates: unknown[] = [];
  if (retained) {
    // Origin is written as one immutable tuple. Replacing or undoing that
    // property deletes its native array; inspect those retained coordinates too.
    for (let item = value._start; item; item = item.right) {
      const entries = item.content.getContent();
      if (coordinates.length + entries.length > 2) return false;
      coordinates.push(...entries);
    }
  } else {
    if (value.length !== 2) return false;
    coordinates.push(...value.toArray());
  }
  return coordinates.length === 2 && coordinates.every(coordinate => boundedNumber(coordinate, -MAX_GEOMETRY, 0));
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
        if (!Array.isArray(point) || point.length !== 2 || !point.every(coordinate => boundedNumber(coordinate, -MAX_GEOMETRY, MAX_GEOMETRY))) return false;
        if (index) area += (ring[index - 1][0] - ring[0][0]) * (point[1] - ring[0][1]) - (point[0] - ring[0][0]) * (ring[index - 1][1] - ring[0][1]);
      }
      if (!area || ring[0][0] !== ring.at(-1)![0] || ring[0][1] !== ring.at(-1)![1]) return false;
    }
  }
  return true;
}

function inspectBlockProperties(block: Y.Map<unknown>, flavour: string) {
  if (["affine:image", "affine:attachment"].includes(flavour)) {
    const size=block.get("prop:size");
    if (!isNotesMediaSourceId(block.get("prop:sourceId")) || !validGeometry(block.get("prop:xywh")) ||
        typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0 || size > NOTES_MEDIA_MAX_BYTES) throw new Error("The canvas contains invalid media.");
    for (const field of ["prop:width", "prop:height"]) if (block.has(field) && !boundedNumber(block.get(field), 1, 100_000)) throw new Error("The canvas contains invalid media dimensions.");
    const caption=block.get("prop:caption");
    if (caption !== undefined && (typeof caption !== "string" || caption.length > 8192)) throw new Error("The canvas contains invalid media caption.");
    if (flavour === "affine:attachment" && (!validNotesMediaName(block.get("prop:name")) ||
        !["audio", "video"].includes(String(notesMediaKindForType(block.get("prop:type")))) || typeof block.get("prop:embed") !== "boolean" ||
        (typeof block.get("prop:style") !== "string" || !["cubeThick", "horizontalThin", "pdf", "citation", "video"].includes(block.get("prop:style") as string)) || block.get("prop:footnoteIdentifier") != null)) throw new Error("The canvas contains invalid attachment settings.");
  }
  if (["affine:paragraph", "affine:list"].includes(flavour) && !(block.get("prop:text") instanceof Y.Text)) {
    throw new Error("The canvas contains invalid rich text.");
  }
  if (flavour === "affine:paragraph" && block.has("prop:type") &&
      !["text", "quote", "h1", "h2", "h3", "h4", "h5", "h6"].includes(String(block.get("prop:type")))) {
    throw new Error("The canvas contains an unsupported paragraph type.");
  }
  if (flavour === "affine:list" && block.has("prop:type") &&
      !["bulleted", "numbered", "todo", "toggle"].includes(String(block.get("prop:type")))) {
    throw new Error("The canvas contains an unsupported list type.");
  }
  if (flavour !== "affine:table") return;
  const rows = new Set<string>(), columns = new Set<string>(), cells: string[] = [];
  for (const [key, value] of block) {
    const row = /^prop:rows\.([^.]+)\.rowId$/.exec(key);
    const column = /^prop:columns\.([^.]+)\.columnId$/.exec(key);
    const cell = /^prop:cells\.([^:]+):([^.]+)\.text$/.exec(key);
    if (row) { if (value !== row[1]) throw new Error("The table row is malformed."); rows.add(row[1]); }
    if (column) { if (value !== column[1]) throw new Error("The table column is malformed."); columns.add(column[1]); }
    if (cell) {
      if (!(value instanceof Y.Text)) throw new Error("The table cell text is malformed.");
      cells.push(key);
    } else if (key.startsWith("prop:cells.")) throw new Error("The table cell is malformed.");
  }
  for (const key of cells) {
    const match = /^prop:cells\.([^:]+):([^.]+)\.text$/.exec(key)!;
    if (!rows.has(match[1]) || !columns.has(match[2])) throw new Error("The table cell references a missing row or column.");
  }
  for (const [kind, ids] of [["rows", rows], ["columns", columns]] as const) for (const id of ids) {
    const order = block.get(`prop:${kind}.${id}.order`);
    if (typeof order !== "string" || !order || order.length > 1024) throw new Error("The table order is malformed.");
  }
}

function inspectElementProperties(element: Y.Map<unknown>) {
  if (element.has("id") && (typeof element.get("id") !== "string" || String(element.get("id")).length > 256)) {
    throw new Error("The drawing ID is malformed.");
  }
  for (const name of ["source", "target"]) {
    const connection = element.get(name);
    if (connection === undefined) continue;
    if (!connection || typeof connection !== "object" || Array.isArray(connection) || connection instanceof Y.AbstractType) {
      throw new Error("The connector endpoint is malformed.");
    }
    const endpoint = connection as Record<string, unknown>;
    if (endpoint.position !== undefined && (!Array.isArray(endpoint.position) || endpoint.position.length !== 2 ||
        !endpoint.position.every((value) => boundedNumber(value, -MAX_GEOMETRY, MAX_GEOMETRY)))) {
      throw new Error("The connector endpoint position is malformed.");
    }
    if (endpoint.id !== undefined && (typeof endpoint.id !== "string" || endpoint.id.length > 256)) {
      throw new Error("The connector endpoint ID is malformed.");
    }
  }
  if (["brush", "highlighter"].includes(String(element.get("type"))) && element.has("points")) {
    const points = element.get("points");
    if (!Array.isArray(points) || points.length > MAX_NOTES_MODEL_COUNT || points.some((point) =>
      !Array.isArray(point) || ![2, 3].includes(point.length) ||
      !point.every((value, index) => boundedNumber(value, index === 2 ? 0 : -MAX_GEOMETRY, index === 2 ? 1 : MAX_GEOMETRY)))) {
      throw new Error("The drawing points are malformed.");
    }
  }
}

function safeLink(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 2048 || /[\u0000-\u0020]/.test(value)) return false;
  if (value.startsWith("#") || /^\/(?!\/)/.test(value)) return true;
  return /^(?:https?:|mailto:|tel:)/i.test(value) &&
    !/\/storage\/v1\/object\/sign\/|\/object\/sign\//i.test(value);
}

function safeColorString(color: unknown): color is string {
  return typeof color === "string" && color.length > 0 && color.length <= 2048 &&
    !/url\s*\(|[<>]|(?:javascript|data|blob):/i.test(color);
}

function safeColor(value: unknown): boolean {
  if (value instanceof Y.Map) value = value.toJSON();
  if (typeof value === "string") return safeColorString(value);
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const color = value as Record<string, unknown>;
  return Object.hasOwn(color, "normal") ? safeColorString(color.normal) : safeColorString(color.dark) && safeColorString(color.light);
}

function assertSafeProperty(key: string, value: unknown, formatReset = false, parent?: unknown) {
  if (key === "prop:sourceId" && !formatReset && mediaBlock(parent)) {
    if (!isNotesMediaSourceId(value)) throw new Error("The canvas contains an invalid media reference.");
    return;
  }
  if (key.length > 1024 || ["__proto__", "constructor", "prototype"].includes(key) || UNSAFE_KEYS.test(key)) {
    throw new Error("Canvas media, attachments and external references are not supported.");
  }
  if (["link", "href"].includes(key.split(/[.:]/).at(-1)!) && value != null && !safeLink(value)) {
    throw new Error("The canvas contains an unsafe link.");
  }
  const connectorProperty = key.split(/[.:]/).at(-1);
  if (connectorProperty === "walkthruInk") {
    const elements = parent instanceof Y.Map ? parent._item?.parent : undefined;
    const wrapper = elements instanceof Y.Map ? elements._item?.parent : undefined;
    const surface = wrapper instanceof Y.Map ? wrapper._item?.parent : undefined;
    if (formatReset || key !== "walkthruInk" || !(parent instanceof Y.Map) || !parent.doc ||
        !["brush", "highlighter"].includes(String(retainedProperty(parent, "type"))) || !(elements instanceof Y.Map) || parent._item?.parentSub === null ||
        !(wrapper instanceof Y.Map) || elements._item?.parentSub !== "value" || retainedProperty(wrapper, "type") !== NOTES_NATIVE_BOX_TYPE ||
        !(surface instanceof Y.Map) || wrapper._item?.parentSub !== "prop:elements" || retainedProperty(surface, "sys:flavour") !== "affine:surface" ||
        surface._item?.parent !== parent.doc.getMap("blocks") || !validInk(value)) throw new Error("The canvas contains invalid retained ink.");
  }
  if (connectorProperty === "walkthruCurve" || connectorProperty === "walkthruCalloutKnee") {
    const retained = (map: Y.Map<unknown>, property: string) => map.get(property) ?? map._map.get(property)?.content.getContent()[0];
    const elements = parent instanceof Y.Map ? parent._item?.parent : undefined;
    const wrapper = elements instanceof Y.Map ? elements._item?.parent : undefined;
    const surface = wrapper instanceof Y.Map ? wrapper._item?.parent : undefined;
    if (formatReset || key !== connectorProperty || !(parent instanceof Y.Map) || !parent.doc ||
        retained(parent, "type") !== "connector" || !(elements instanceof Y.Map) || parent._item?.parentSub === null ||
        !(wrapper instanceof Y.Map) || elements._item?.parentSub !== "value" || retained(wrapper, "type") !== NOTES_NATIVE_BOX_TYPE ||
        !(surface instanceof Y.Map) || wrapper._item?.parentSub !== "prop:elements" || retained(surface, "sys:flavour") !== "affine:surface" ||
        surface._item?.parent !== parent.doc.getMap("blocks") || !Array.isArray(value) || value.length !== 2 ||
        !value.every(coordinate => boundedNumber(coordinate, -MAX_GEOMETRY, MAX_GEOMETRY))) {
      throw new Error(connectorProperty === "walkthruCurve" ? "The canvas contains invalid connector curvature." : "The canvas contains invalid callout knee.");
    }
  }
  if (key === "prop:alignment") {
    // Deleted native blocks keep their properties in undo history even though
    // Y.Map#get no longer exposes them. Their retained flavour still identifies
    // the only two models that support this optional app-owned property.
    const flavour = parent instanceof Y.Map ? parent.get("sys:flavour") ??
      parent._map.get("sys:flavour")?.content.getContent()[0] : undefined;
    if (formatReset || !(parent instanceof Y.Map) || !parent.doc || parent._item?.parent !== parent.doc.getMap("blocks") ||
        !["affine:paragraph", "affine:list"].includes(String(flavour)) ||
        typeof value !== "string" || !SUPPORTED_ALIGNMENTS.has(value)) {
      throw new Error("The canvas contains invalid text alignment.");
    }
  } else if (formatReset && key === "alignment") {
    throw new Error("The canvas contains invalid text alignment.");
  }
  if (key === "prop:canvasOrigin") {
    const flavour = parent instanceof Y.Map ? parent.get("sys:flavour") ??
      parent._map.get("sys:flavour")?.content.getContent()[0] : undefined;
    if (formatReset || !(parent instanceof Y.Map) || !parent.doc || parent._item?.parent !== parent.doc.getMap("blocks") ||
        flavour !== "affine:page" || !validCanvasOrigin(value, value instanceof Y.Array && value._item?.deleted === true)) {
      throw new Error("The canvas contains invalid canvas origin.");
    }
  } else if (formatReset && key === "canvasOrigin") {
    throw new Error("The canvas contains invalid canvas origin.");
  }
  if (value === undefined || formatReset && value === null) return;
  const leaf = key.split(/[.:]/).at(-1)!;
  if (leaf === "xywh" && !validGeometry(value) || leaf === "labelXYWH" && value != null && !validGeometry(value, false)) {
    throw new Error("The canvas contains malformed or excessive geometry.");
  }
  if (["text", "title"].includes(leaf) && !(value instanceof Y.Text)) {
    throw new Error("The canvas contains invalid rich text.");
  }
  if (Object.hasOwn(SUPPORTED_STYLES, leaf) && !SUPPORTED_STYLES[leaf].includes(value)) throw new Error("The canvas contains an unsupported drawing style.");
  if (COLOR_FIELDS.has(leaf) && !safeColor(value)) throw new Error("The canvas contains a malformed or unsafe color.");
  if (["strokeWidth", "lineWidth", "fontSize"].includes(leaf) && !boundedNumber(value, 0, 1024) ||
      /^prop:columns\.[^.]+\.width$/.test(key) && !boundedNumber(value, 1, 10_000)) {
    throw new Error("The canvas contains an invalid width or size.");
  }
}

function inspectValues(root: unknown) {
  const pending: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 0 }];
  let count = 0;
  function enqueue(key: string, value: unknown, depth: number, parent: unknown) {
    assertSafeProperty(key, value, false, parent);
    pending.push({ value, depth });
  }
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (++count > MAX_VALUE_NODES || depth > MAX_DEPTH) throw new Error("Notes snapshot exceeds its structural limits.");
    if (value == null || typeof value === "boolean" || typeof value === "string") continue;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw new Error("The canvas contains invalid numeric properties.");
      continue;
    }
    if (value instanceof Y.XmlText || value instanceof Y.XmlElement || value instanceof Y.XmlFragment || value instanceof Y.XmlHook ||
        value instanceof Y.Doc || value instanceof Uint8Array) {
      throw new Error("The canvas contains unsupported embedded content.");
    }
    if (value instanceof Y.Text) {
      for (const delta of value.toDelta()) {
        if (typeof delta.insert !== "string") throw new Error("Canvas text cannot contain embedded media.");
        if (delta.attributes) for (const [key, attribute] of Object.entries(delta.attributes)) {
          assertSafeProperty(key, attribute, true);
          pending.push({ value: attribute, depth: depth + 1 });
        }
      }
    } else if (value instanceof Y.Map) {
      if (value._start !== null) throw new Error("The canvas contains an invalid map.");
      for (const [key, entry] of value) enqueue(key, entry, depth + 1, value);
    } else if (value instanceof Y.Array || Array.isArray(value)) {
      for (const entry of value instanceof Y.Array ? value.toArray() : value) pending.push({ value: entry, depth: depth + 1 });
    } else if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      for (const [key, entry] of Object.entries(value)) enqueue(key, entry, depth + 1, value);
    } else {
      throw new Error("The canvas contains unsupported embedded content.");
    }
  }
}
