import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObjectCopier,
  PDFPage,
  PDFRef,
  PDFString,
  type PDFObject,
  type PDFPageLeaf,
} from "pdf-lib";
import { WALK_PAGE_LINK } from "./adapters";
import { pageBoxSize, pageRotation } from "./bake-annotations";
import { pctPointToPdfPoint } from "./coordinate-space";
import { throwIfPdfExportAborted } from "./errors";
import { readPageNames, writePageNames, type PageName } from "./page-names";
import { shareEqualStreams } from "./share-equal-streams";

/** One plan of the walk, already made into its own PDF. */
export type PlanPart = {
  bytes: Uint8Array;
  /** The plan's name, over its own bookmarks. */
  name: string;
  /** Where each of its plan pages goes in the walk. Any page after these is a notes page. */
  positions: readonly number[];
};

const N = PDFName.of.bind(PDFName);

const isText = (value: unknown): value is PDFString | PDFHexString =>
  value instanceof PDFString || value instanceof PDFHexString;

function dictAt(doc: PDFDocument, owner: PDFDict | undefined, key: string): PDFDict | undefined {
  const value = doc.context.lookup(owner?.get(N(key)));
  return value instanceof PDFDict ? value : undefined;
}

function arrayAt(doc: PDFDocument, owner: PDFDict | undefined, key: string): PDFArray | undefined {
  const value = doc.context.lookup(owner?.get(N(key)));
  return value instanceof PDFArray ? value : undefined;
}

/** Named places in the file ("Section 4"), which a joined file has no list of. */
function namedPlaces(doc: PDFDocument): Map<string, PDFObject> {
  const places = new Map<string, PDFObject>();
  for (const [key, value] of dictAt(doc, doc.catalog, "Dests")?.entries() ?? []) places.set(key.decodeText(), value);
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict | undefined) => {
    if (!node || seen.has(node)) return;
    seen.add(node);
    const pairs = arrayAt(doc, node, "Names");
    for (let index = 0; pairs && index + 1 < pairs.size(); index += 2) {
      const key = doc.context.lookup(pairs.get(index));
      if (isText(key)) places.set(key.decodeText(), pairs.get(index + 1));
    }
    const kids = arrayAt(doc, node, "Kids");
    for (let index = 0; kids && index < kids.size(); index += 1) {
      const kid = doc.context.lookup(kids.get(index));
      if (kid instanceof PDFDict) walk(kid);
    }
  };
  walk(dictAt(doc, dictAt(doc, doc.catalog, "Names"), "Dests"));
  return places;
}

/** Points links and bookmarks that name a place straight at its page. */
function openNamedPlaces(doc: PDFDocument) {
  const places = namedPlaces(doc);
  if (!places.size) return;
  const placeOf = (value: unknown): PDFArray | undefined => {
    const name = doc.context.lookup(value as PDFObject);
    const key = name instanceof PDFName ? name.decodeText() : isText(name) ? name.decodeText() : null;
    const found = key === null ? undefined : doc.context.lookup(places.get(key));
    const place = found instanceof PDFDict ? doc.context.lookup(found.get(N("D"))) : found;
    return place instanceof PDFArray ? place : undefined;
  };
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    const direct = placeOf(object.get(N("Dest")));
    if (direct) object.set(N("Dest"), direct);
    for (const action of [dictAt(doc, object, "A"), object]) {
      if (action?.get(N("S")) !== N("GoTo")) continue;
      const place = placeOf(action.get(N("D")));
      if (place) action.set(N("D"), place);
    }
  }
}

/** The form fields of every plan in one form. Two plans may use one field name for different things. */
function joinForms(out: PDFDocument, src: PDFDocument, copier: PDFObjectCopier, taken: Set<string>) {
  const form = dictAt(src, src.catalog, "AcroForm");
  const fields = arrayAt(src, form, "Fields");
  if (!form || !fields?.size()) return;
  const outForm = out.catalog.getOrCreateAcroForm().dict;
  const outFields = (arrayAt(out, outForm, "Fields") ?? out.context.obj([])) as PDFArray;
  outForm.set(N("Fields"), outFields);
  for (const field of (copier.copy(fields) as PDFArray).asArray()) {
    const dict = out.context.lookup(field);
    const name = dict instanceof PDFDict ? out.context.lookup(dict.get(N("T"))) : undefined;
    if (dict instanceof PDFDict && isText(name)) {
      const base = name.decodeText();
      let free = base;
      for (let n = 2; taken.has(free); n += 1) free = `${base} ${n}`;
      taken.add(free);
      if (free !== base) dict.set(N("T"), PDFHexString.fromText(free));
    }
    outFields.push(field);
  }
  const looks = form.get(N("DA"));
  if (looks && !outForm.has(N("DA"))) outForm.set(N("DA"), copier.copy(looks));
  if (form.lookup(N("NeedAppearances")) === PDFBool.True) outForm.set(N("NeedAppearances"), PDFBool.True);
  // The fonts the fields are typed in, by name.
  const resources = dictAt(src, form, "DR");
  if (!resources) return;
  const outResources = dictAt(out, outForm, "DR") ?? out.context.obj({});
  outForm.set(N("DR"), outResources);
  for (const [kind] of resources.entries()) {
    const from = dictAt(src, resources, kind.decodeText());
    if (!from) continue;
    const into = dictAt(out, outResources, kind.decodeText()) ?? out.context.obj({});
    outResources.set(kind, into);
    for (const [name, value] of from.entries()) if (!into.has(name)) into.set(name, copier.copy(value));
  }
}

/** The PDF's own layers: without this list, a layer a drawing keeps switched off would show. */
function joinPdfLayers(out: PDFDocument, src: PDFDocument, copier: PDFObjectCopier) {
  const layers = dictAt(src, src.catalog, "OCProperties");
  const groups = arrayAt(src, layers, "OCGs");
  if (!layers || !groups?.size()) return;
  const view = dictAt(src, layers, "D");
  const on = new Set((arrayAt(src, view, "ON")?.asArray() ?? []).map(String));
  const off = view?.get(N("BaseState")) === N("OFF")
    ? groups.asArray().filter((group) => !on.has(String(group)))
    : arrayAt(src, view, "OFF")?.asArray() ?? [];
  const outLayers = dictAt(out, out.catalog, "OCProperties") ?? out.context.obj({ OCGs: [], D: { ON: [], OFF: [], Order: [], AS: [], Locked: [] } });
  out.catalog.set(N("OCProperties"), outLayers);
  const outView = dictAt(out, outLayers, "D")!;
  const add = (owner: PDFDict, key: string, values: readonly PDFObject[] | undefined) => {
    for (const value of values ?? []) arrayAt(out, owner, key)!.push(copier.copy(value));
  };
  add(outLayers, "OCGs", groups.asArray());
  add(outView, "OFF", off);
  add(outView, "Locked", arrayAt(src, view, "Locked")?.asArray());
  add(outView, "Order", (arrayAt(src, view, "Order") ?? groups).asArray());
  add(outView, "AS", arrayAt(src, view, "AS")?.asArray());
}

/** A plan's own bookmarks, folded under the plan's name. */
function copyBookmarks(out: PDFDocument, src: PDFDocument, copier: PDFObjectCopier, name: string): PDFRef | null {
  const root = src.catalog.get(N("Outlines"));
  const list = dictAt(src, src.catalog, "Outlines");
  if (!(root instanceof PDFRef) || !list?.get(N("First"))) return null;
  const ref = copier.copy(root);
  const item = out.context.lookup(ref, PDFDict);
  item.delete(N("Type"));
  item.set(N("Title"), PDFHexString.fromText(name));
  const count = item.lookup(N("Count"));
  item.set(N("Count"), PDFNumber.of(-Math.max(1, Math.abs(count instanceof PDFNumber ? count.asNumber() : 1))));
  return ref;
}

/** Links from one plan to a page of another, which carried that page's number until now. */
function openWalkPages(out: PDFDocument) {
  const pages = out.getPages();
  for (const page of pages) {
    const annots = page.node.Annots();
    for (let index = 0; annots && index < annots.size(); index += 1) {
      const annot = out.context.lookup(annots.get(index));
      const action = annot instanceof PDFDict ? dictAt(out, annot, "A") : undefined;
      const place = arrayAt(out, action, "D");
      if (!action || place?.get(1) !== N(WALK_PAGE_LINK)) continue;
      const [number, , x, y, width, height] = place.asArray().map((value) => (value instanceof PDFNumber ? value.asNumber() : 0));
      const target = pages[number! - 1];
      if (!target) {
        (annot as PDFDict).delete(N("A"));
        continue;
      }
      const corners = [{ xPct: x!, yPct: y! }, { xPct: x! + width!, yPct: y! + height! }].map((point) =>
        pctPointToPdfPoint(point, pageBoxSize(target), pageRotation(target)),
      );
      const [a, b] = corners;
      action.set(N("D"), out.context.obj(width
        ? [target.ref, "FitR", Math.min(a!.x, b!.x), Math.min(a!.y, b!.y), Math.max(a!.x, b!.x), Math.max(a!.y, b!.y)]
        : [target.ref, "Fit"]));
    }
  }
}

/**
 * One PDF of a whole walk from its plans' own PDFs: the plan pages in the
 * order the walk shows them, then every plan's notes pages. Links between
 * pages, form fields, bookmarks and the PDFs' own layers stay as they were;
 * pdf-lib's own copyPages loses all four.
 */
export async function joinPlanPdfs(parts: readonly PlanPart[], signal?: AbortSignal): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const pages: { page: PDFPage; position: number; name: PageName }[] = [];
  const bookmarks: PDFRef[] = [];
  const fieldNames = new Set<string>();
  for (const part of parts) {
    throwIfPdfExportAborted(signal);
    const src = await PDFDocument.load(part.bytes, { updateMetadata: false });
    openNamedPlaces(src);
    const copier = PDFObjectCopier.for(src.context, out.context);
    // A link names its page. Every page gets its new number before anything is
    // copied, so links land on the pages themselves and not on spare copies.
    const newRefs = (copier as unknown as { traversedObjects: Map<PDFObject, PDFObject> }).traversedObjects;
    const sources = src.getPages();
    const names = readPageNames(src);
    for (const page of sources) newRefs.set(page.ref, out.context.nextRef());
    sources.forEach((source, index) => {
      const ref = newRefs.get(source.ref) as PDFRef;
      const node = copier.copy(source.node) as PDFPageLeaf;
      out.context.assign(ref, node);
      pages.push({ page: PDFPage.of(node, ref, out), position: part.positions[index] ?? Infinity, name: names?.[index] ?? null });
    });
    joinForms(out, src, copier, fieldNames);
    joinPdfLayers(out, src, copier);
    const list = copyBookmarks(out, src, copier, part.name);
    if (list) bookmarks.push(list);
  }
  const ordered = pages
    .map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => (a.position === b.position ? a.index - b.index : a.position - b.position));
  for (const { page } of ordered) out.addPage(page);
  writePageNames(out, ordered.map(({ name }) => name));
  openWalkPages(out);
  if (bookmarks.length) {
    const root = out.context.register(out.context.obj({ Type: "Outlines", First: bookmarks[0], Last: bookmarks.at(-1)!, Count: bookmarks.length }));
    bookmarks.forEach((ref, index) => {
      const item = out.context.lookup(ref, PDFDict);
      item.set(N("Parent"), root);
      if (index > 0) item.set(N("Prev"), bookmarks[index - 1]);
      if (index + 1 < bookmarks.length) item.set(N("Next"), bookmarks[index + 1]);
    });
    out.catalog.set(N("Outlines"), root);
  }
  shareEqualStreams(out.context);
  throwIfPdfExportAborted(signal);
  return out.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
}
