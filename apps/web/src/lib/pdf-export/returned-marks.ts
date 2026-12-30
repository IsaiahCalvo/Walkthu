import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFString, degrees, type PDFDocument, type PDFPage } from "pdf-lib";
import type { AnnotationPoint, CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { isAddedPageIndex } from "@/lib/page-order";
import { normalizePageRotation, pctPointToPdfPoint } from "./coordinate-space";
import { shownPageBox } from "./upright-boxes";

/**
 * A plan sent out as a PDF, changed in Acrobat or Bluebeam, and brought back as
 * a new version of its drawing. The walk still holds its own marks, so the
 * file's copies of them would show a second time, and a change made to a copy
 * would be lost at the next export. The export writes down what it wrote; this
 * reads that note, as Survey does (pdfOutsideEdits.js):
 *   - a copy nobody touched leaves the file: the walk's own mark stands for it;
 *   - moved, reworded or recoloured there: the walk's own mark takes the change;
 *   - changed any other way: the walk's mark goes and the file's stays;
 *   - deleted there: the walk's mark goes.
 * A mark that was changed in the walk since the export keeps the walk's version.
 */
const NOTE = PDFName.of("KVSentMarks");

/** What another app can change on a mark, as the file says it. */
type Look = {
  rect: number[];
  text: string;
  color: number[];
  inside: number[];
  width: number | null;
  opacity: number | null;
  /** How many points it has, their middle, and how far they spread. */
  shape: number[];
  /** Counts only when the mark's own change date moved too. */
  font: string;
  at: string;
};
type SentMark = { id: string; rev?: number; look: Look };
type SentNote = {
  v: 1;
  floorId: string;
  /** The page of the plan each page of the file shows; -1 is a page added in the walk. */
  pages: number[];
  /** Turns the export added, by page of the file. */
  turns: number[];
  /** Marks on each page that are not the walk's own. */
  others: number[];
  /** Pages of Node notes after the plan's own. */
  extra: number;
  marks: SentMark[];
};

/** A mark of the walk's own on this drawing. */
export type OwnMark = { id: string; revision: number; stroke: CanonicalAnnotationStroke };
export type ReturnedMarks = {
  /** The file without the copies, or null when it can go up as it is. */
  bytes: Uint8Array | null;
  updates: { id: string; revision: number; stroke: CanonicalAnnotationStroke }[];
  deletes: { id: string; revision: number }[];
};

const numbers = (value: unknown): number[] =>
  value instanceof PDFArray
    ? value.asArray().flatMap((_, index) => numbers(value.lookup(index)))
    : value instanceof PDFNumber
      ? [value.asNumber()]
      : [];
const round = (value: number) => Math.round(value * 100) / 100;

function textOf(dict: PDFDict, key: string): string {
  const value = dict.lookup(PDFName.of(key));
  if (!(value instanceof PDFString || value instanceof PDFHexString)) return "";
  try {
    return value.decodeText().replace(/\r\n?/g, "\n").trim();
  } catch {
    return "";
  }
}

function lookOf(dict: PDFDict): Look {
  const list = (key: string) => numbers(dict.lookup(PDFName.of(key)));
  const [a = 0, b = 0, c = 0, d = 0] = list("Rect");
  const points = ["Vertices", "L", "InkList", "QuadPoints", "CL"].flatMap(list);
  const xs = points.filter((_, index) => index % 2 === 0);
  const ys = points.filter((_, index) => index % 2 === 1);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
  const spread = (values: number[], middle: number) => mean(values.map((value) => Math.abs(value - middle)));
  const [mx, my] = [mean(xs), mean(ys)];
  const style = dict.lookup(PDFName.of("BS"));
  const width = style instanceof PDFDict ? style.lookup(PDFName.of("W")) : numbers(dict.lookup(PDFName.of("Border")))[2];
  const opacity = dict.lookup(PDFName.of("CA"));
  return {
    rect: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)].map(round),
    text: textOf(dict, "Contents"),
    color: list("C").map(round),
    inside: list("IC").map(round),
    width: width instanceof PDFNumber ? round(width.asNumber()) : typeof width === "number" ? round(width) : null,
    opacity: opacity instanceof PDFNumber ? round(opacity.asNumber()) : null,
    shape: points.length ? [xs.length, mx, my, spread(xs, mx), spread(ys, my)].map(round) : [],
    font: textOf(dict, "DA").replace(/\s+/g, " "),
    at: textOf(dict, "M"),
  };
}

function marksOn(page: PDFPage): number {
  const annots = page.node.lookup(PDFName.of("Annots"));
  return annots instanceof PDFArray ? annots.size() : 0;
}

type FileMark = { name: string; dict: PDFDict; page: PDFPage; index: number };

function fileMarks(pdfDoc: PDFDocument): FileMark[] {
  return pdfDoc.getPages().flatMap((page) => {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) return [];
    return annots.asArray().flatMap((ref, index) => {
      const dict = pdfDoc.context.lookup(ref);
      if (!(dict instanceof PDFDict)) return [];
      const name = textOf(dict, "NM");
      return name ? [{ name, dict, page, index }] : [];
    });
  });
}

/** A mark can be several objects in the file: its hatch, its label. */
const mainId = (name: string) => name.split(":")[0]!;
const NODE_PART = /^node-(?:pin|label)-/;

/** Writes down what this export put in the file, for the day it comes back. */
export function noteSentMarks(
  pdfDoc: PDFDocument,
  input: { floorId: string; revisions: ReadonlyMap<string, number>; pages: readonly number[]; turns: readonly number[] },
): void {
  // The plan can be a file that went out and came back before.
  pdfDoc.catalog.delete(NOTE);
  const own = fileMarks(pdfDoc).filter(({ name }) => input.revisions.has(mainId(name)) || NODE_PART.test(name));
  const marks = own.map(({ name, dict }): SentMark => {
    const rev = input.revisions.get(mainId(name));
    return { id: name, ...(rev === undefined ? {} : { rev }), look: lookOf(dict) };
  });
  if (!marks.length) return;
  const note: SentNote = {
    v: 1,
    floorId: input.floorId,
    pages: input.pages.map((page) => (isAddedPageIndex(page) ? -1 : page)),
    turns: [...input.turns],
    others: pdfDoc.getPages().slice(0, input.pages.length).map((page) => marksOn(page) - own.filter((mark) => mark.page === page).length),
    extra: pdfDoc.getPageCount() - input.pages.length,
    marks,
  };
  const stream = pdfDoc.context.flateStream(new TextEncoder().encode(JSON.stringify(note)));
  pdfDoc.catalog.set(NOTE, pdfDoc.context.register(stream));
}

async function readNote(pdfDoc: PDFDocument): Promise<SentNote | null> {
  const { PDFRawStream, decodePDFRawStream } = await import("pdf-lib");
  try {
    const stream = pdfDoc.catalog.lookup(NOTE);
    if (!(stream instanceof PDFRawStream)) return null;
    const note = JSON.parse(new TextDecoder().decode(decodePDFRawStream(stream).decode())) as SentNote;
    return note?.v === 1 && typeof note.floorId === "string" && Array.isArray(note.marks) && Array.isArray(note.pages) && Array.isArray(note.turns) && Array.isArray(note.others)
      ? note
      : null;
  } catch {
    return null;
  }
}

const near = (a: readonly number[], b: readonly number[], by: number) =>
  a.length === b.length && a.every((value, index) => Math.abs(value - b[index]!) <= by);

type Change = { dx: number; dy: number; text: boolean; color: boolean; other: boolean };

function changeOf(sent: Look, now: Look): Change | null {
  const dx = now.rect[0]! - sent.rect[0]!;
  const dy = now.rect[1]! - sent.rect[1]!;
  const slid = near(now.rect, [sent.rect[0]! + dx, sent.rect[1]! + dy, sent.rect[2]! + dx, sent.rect[3]! + dy], 1.01);
  const moved = Math.abs(dx) > 1.01 || Math.abs(dy) > 1.01;
  const [count = 0, x = 0, y = 0, wide = 0, high = 0] = sent.shape;
  const points = sent.shape.length ? [count, x + (moved ? dx : 0), y + (moved ? dy : 0), wide, high] : [];
  const change = {
    dx: moved ? dx : 0,
    dy: moved ? dy : 0,
    text: now.text !== sent.text,
    color: !near(now.color, sent.color, 0.011),
    other:
      !slid ||
      !near(now.shape, points, 1.01) ||
      !near(now.inside, sent.inside, 0.011) ||
      Math.abs((now.width ?? 0) - (sent.width ?? 0)) > 0.05 ||
      Math.abs((now.opacity ?? 1) - (sent.opacity ?? 1)) > 0.011 ||
      (now.at !== sent.at && now.font !== sent.font),
  };
  return moved || change.text || change.color || change.other ? change : null;
}

const hexOf = (color: readonly number[]) =>
  color.length === 3 ? `#${color.map((part) => Math.round(part * 255).toString(16).padStart(2, "0")).join("")}` : null;

function sameColor(css: string, color: readonly number[]): boolean {
  const hex = /^#([0-9a-f]{6})$/i.exec(css)?.[1] ?? /^#([0-9a-f]{3})$/i.exec(css)?.[1]?.replace(/./g, "$&$&");
  return hex !== undefined && color.length === 3 && color.every((part, index) => Math.abs(part * 255 - Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)) <= 3);
}

/** Every point of a mark moved together, kept whole on its page. */
function slide(stroke: CanonicalAnnotationStroke, dx: number, dy: number): CanonicalAnnotationStroke {
  const { geometry } = stroke;
  const all = geometry.type === "centerline" ? geometry.segments.flat() : geometry.polygons.flat(2);
  const within = (by: number, values: number[]) => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    return high - low >= 1 ? by : Math.max(Math.min(0, -low), Math.min(Math.max(0, 1 - high), by));
  };
  const sx = within(dx, all.map((point) => point.xPct));
  const sy = within(dy, all.map((point) => point.yPct));
  const fine = (value: number) => Math.round(value * 1e6) / 1e6;
  const move = (point: AnnotationPoint): AnnotationPoint => ({ ...point, xPct: fine(point.xPct + sx), yPct: fine(point.yPct + sy) });
  return {
    ...stroke,
    ...(stroke.shape?.midpoint ? { shape: { ...stroke.shape, midpoint: move(stroke.shape.midpoint) } } : {}),
    points: stroke.points.map(move),
    geometry:
      geometry.type === "centerline"
        ? { type: "centerline", segments: geometry.segments.map((segment) => segment.map(move)) }
        : { type: "outline", polygons: geometry.polygons.map((polygon) => polygon.map((ring) => ring.map(move))) },
  };
}

/** The walk's own mark with the other app's change on it, or null when it can't hold that change. */
function takeChange(stroke: CanonicalAnnotationStroke, change: Change, sent: Look, now: Look, page: PDFPage, turn: number): CanonicalAnnotationStroke | null {
  // A text highlight belongs to the words under it, so it can't be moved here.
  if (change.other || (stroke.textMarkup && (change.dx || change.dy))) return null;
  let next = stroke;
  if (change.text) {
    if (stroke.text && stroke.text.kind !== "stamp" && now.text) next = { ...next, text: { ...stroke.text, value: now.text } };
    // On a drawn mark the words are its Note.
    else if (!stroke.text && !stroke.measure && !stroke.link && !stroke.counter && sent.text === (stroke.note ?? "").trim()) {
      const { note: _old, ...rest } = next;
      next = now.text ? { ...rest, note: now.text } : rest;
    } else return null;
  }
  if (change.color) {
    const color = hexOf(now.color);
    if (!color || stroke.text || stroke.counter || !sameColor(stroke.color, sent.color)) return null;
    next = { ...next, color };
  }
  if (change.dx || change.dy) {
    const media = shownPageBox(page);
    // Marks lie on the page before the walk's own turn of it.
    const rotation = normalizePageRotation(page.getRotation().angle - turn);
    const at = (xPct: number, yPct: number) => pctPointToPdfPoint({ xPct, yPct } as AnnotationPoint, media, rotation);
    const [origin, across, down] = [at(0, 0), at(1, 0), at(0, 1)];
    const [ax, ay, bx, by] = [across.x - origin.x, across.y - origin.y, down.x - origin.x, down.y - origin.y];
    const area = ax * by - bx * ay;
    if (!area) return null;
    return slide(next, (change.dx * by - bx * change.dy) / area, (ax * change.dy - change.dx * ay) / area);
  }
  return next;
}

/** Puts the file's pages back in the plan's own order, so the walk's order, turns and added pages are not laid on twice. */
function planPages(pdfDoc: PDFDocument, note: SentNote): boolean {
  const total = note.pages.length;
  if (pdfDoc.getPageCount() !== total + note.extra) return false;
  let changed = false;
  for (let index = pdfDoc.getPageCount() - 1; index >= total; index -= 1) {
    pdfDoc.removePage(index);
    changed = true;
  }
  const kept = note.pages.filter((page) => page >= 0);
  const whole = kept.length > 0 && new Set(kept).size === kept.length && Math.max(...kept) === kept.length - 1;
  // Something new on a page the walk added has nowhere else to live.
  const newOnAdded = note.pages.some((page, index) => page < 0 && marksOn(pdfDoc.getPage(index)) !== note.others[index]);
  if (!whole || newOnAdded) return changed;
  note.turns.forEach((turn, index) => {
    if (!turn) return;
    const page = pdfDoc.getPage(index);
    page.setRotation(degrees((((page.getRotation().angle - turn) % 360) + 360) % 360));
    changed = true;
  });
  if (note.pages.every((page, index) => page === index)) return changed;
  const pages = pdfDoc.getPages();
  const inOrder = kept.map((_, source) => pages[note.pages.indexOf(source)]!);
  for (let index = pages.length - 1; index >= 0; index -= 1) pdfDoc.removePage(index);
  inOrder.forEach((page, index) => pdfDoc.insertPage(index, page));
  return true;
}

export async function takeReturnedMarks(
  source: Uint8Array,
  floorId: string,
  own: readonly OwnMark[],
): Promise<ReturnedMarks> {
  const nothing: ReturnedMarks = { bytes: null, updates: [], deletes: [] };
  const { PDFDocument } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.load(source, { updateMetadata: false });
  const note = await readNote(pdfDoc);
  // Sent out from another drawing: its marks are news here.
  if (note && note.floorId !== floorId) return nothing;
  const marks = fileMarks(pdfDoc);
  const byId = new Map(own.map((mark) => [mark.id, mark]));
  const sent = new Map(note?.marks.map((mark) => [mark.id, mark]));
  const updates: ReturnedMarks["updates"] = [];
  const deletes: ReturnedMarks["deletes"] = [];
  const stays = new Set<string>();
  const drop: FileMark[] = [];
  const pageAt = new Map(pdfDoc.getPages().map((page, index) => [page, index]));

  for (const mark of marks) {
    const { name } = mark;
    if (name.includes(":")) continue;
    const was = sent.get(name);
    const mine = byId.get(name);
    if (!was) {
      // A file from before the note: the walk's mark stands, as at an export.
      if (mine) drop.push(mark);
      continue;
    }
    if (was.rev === undefined) {
      drop.push(mark); // A Node keeps its place in the walk.
      continue;
    }
    const now = lookOf(mark.dict);
    const change = changeOf(was.look, now);
    if (!mine) {
      // Deleted in the walk since. It stays gone, unless somebody worked on it there.
      if (change) stays.add(name);
      else drop.push(mark);
      continue;
    }
    if (change && mine.revision === was.rev && !mine.stroke.locked) {
      const stroke = takeChange(mine.stroke, change, was.look, now, mark.page, note?.turns[pageAt.get(mark.page) ?? -1] ?? 0);
      if (stroke) updates.push({ id: mine.id, revision: mine.revision, stroke });
      else {
        deletes.push({ id: mine.id, revision: mine.revision });
        stays.add(name);
        continue;
      }
    }
    drop.push(mark);
  }

  // Gone from the file while its page is still there: deleted in the other app.
  // With every mark gone the file was flattened or printed, and nothing is.
  const here = new Set(marks.map((mark) => mark.name));
  const whole = note !== null && pdfDoc.getPageCount() === note.pages.length + note.extra;
  if (whole && [...sent.keys()].some((id) => here.has(id))) {
    for (const [id, was] of sent) {
      const mine = byId.get(id);
      if (!mine || here.has(id) || mine.revision !== was.rev || mine.stroke.locked) continue;
      deletes.push({ id: mine.id, revision: mine.revision });
    }
  }

  const gone = new Set(drop.map((mark) => mark.name));
  const taken = marks.filter(({ name }) => gone.has(name) || (name.includes(":") && !stays.has(mainId(name)) && (sent.has(name) || byId.has(mainId(name)))));
  for (const page of new Set(taken.map((mark) => mark.page))) {
    const annots = page.node.lookup(PDFName.of("Annots"), PDFArray);
    taken
      .filter((mark) => mark.page === page)
      .sort((a, b) => b.index - a.index)
      .forEach((mark) => annots.remove(mark.index));
  }
  const pagesChanged = note ? planPages(pdfDoc, note) : false;
  if (note) pdfDoc.catalog.delete(NOTE);
  if (!taken.length && !pagesChanged) return { bytes: null, updates, deletes };
  const { dropUnreachableObjects } = await import("@/vendor/survey-viewer/src/utils/pdfCutPages.js");
  dropUnreachableObjects(pdfDoc);
  return {
    bytes: await pdfDoc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false }),
    updates,
    deletes,
  };
}
