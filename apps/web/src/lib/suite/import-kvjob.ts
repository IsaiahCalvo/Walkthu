import { BadJobFile, DAMAGED_JOB_FILE, NEWER_JOB_FILE } from "./bad-job-file";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { NODE_LOCATION_MAX, PAGE_LOCATION_FIELD_MAX, MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import { isValidMeasureScale, scaleFromPaperInches, type MeasureScale } from "@/lib/measure/measure-scale";
import { shownPageBox, uprightPageBoxes } from "@/lib/pdf-export/upright-boxes";
import { uprightSpot } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";
import { pageCameFrom, type CameFrom } from "./brought-media";
import { openBroughtPdf } from "./brought-pdf";
import { copyPageAlone } from "./copy-page-alone";
import { importMarkup, strokeFromMarkup } from "./import-marks";
import { isWalkMarkup, strokeFromWalkMarkup, walkMarkId, type ImportMark, type WalkMarkup } from "./import-walk-marks";
import { SUITE_UUID } from "./suite-transfer";

const MB = 1024 * 1024;
/** The largest file Walkthru's storage takes. */
export const MAX_IMPORT_FILE_BYTES = MAX_UPLOAD_BYTES;
const position = z.object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) });
/** Words that are nice to have: a wrong kind is dropped, never the whole job. */
const words = z.string().max(100_000).nullish().catch(undefined);
const pin = z.object({
  pageId: z.string().min(1),
  tag: z.string().max(250),
  position,
  suiteId: z.string().nullish(),
  library: z.object({ categoryName: z.string().max(200) }).nullish(),
  location: z.string().max(250).nullish(),
  building: words,
  wing: words,
  floor: words,
  // Plot and Survey write one string, Walkthru a list.
  notes: z.union([z.string().max(100_000), z.array(z.string().max(100_000)).max(1000)]).nullish().catch(undefined),
  description: words,
  checklist: z.union([z.string().max(100_000), z.object({ summary: z.string().max(100_000) })]).nullish().catch(undefined),
  mediaIds: z.array(z.string()).max(10_000).nullish().catch(undefined),
});
const mediaFile = z.string().regex(/^media\/[A-Za-z0-9][A-Za-z0-9._-]*$/).refine((path) => !path.includes(".."));
const mediaKind = z.enum(["photo", "video", "audio"]);
/** A Node with no Category, in a walk's own saved copy. */
const plainNode = pin.extend({
  media: z.array(z.object({ mediaId: z.string().min(1), kind: mediaKind, file: mediaFile })).max(10_000).nullish().catch(undefined),
});
const page = z.object({
  pageId: z.string().min(1),
  file: z.string().regex(/\.[a-z0-9]+$/i),
  title: z.string().max(200),
  pageIndex: z.number().int().nonnegative().optional(),
  widthPt: z.number().positive().optional().catch(undefined),
  heightPt: z.number().positive().optional().catch(undefined),
  building: words,
  wing: words,
  floor: words,
  scale: z.unknown().optional(),
  inPerRealIn: z.number().positive().optional().catch(undefined),
  /** Plot says its scale here. */
  plan: z.object({ inPerRealIn: z.number().positive().optional().catch(undefined) }).optional().catch(undefined),
  source: z.object({ app: words, nativeId: words }).optional().catch(undefined),
});
const hex = z.string().regex(/^#[0-9a-f]{6}$/i).optional().catch(undefined);
const categoryLook = z.object({
  color: hex,
  fillColor: hex,
  textColor: hex,
  glyph: z.string().trim().min(1).max(8).optional().catch(undefined),
});
const mediaEntry = z.object({
  mediaId: z.string().min(1),
  kind: mediaKind,
  file: mediaFile,
  suiteId: z.string().nullish(),
});
const manifest = z.object({
  format: z.literal("kalvoe.job"),
  version: z.literal(1),
  sourceApp: z.enum(["plot", "survey", "walkthru"]),
  job: z.object({ name: z.string().trim().min(1).max(200), note: words, suiteJobId: words }),
  pages: z.array(page).min(1).max(500),
  items: z.array(pin).max(50_000).default([]),
  plainNodes: z.array(plainNode).max(50_000).nullish(),
  annotations: z.array(z.unknown()).max(50_000).default([]),
  media: z.array(z.unknown()).max(50_000).catch([]).default([]),
});

export type ImportPlace = { building?: string; wing?: string; floor?: string };
/** mediaId: its id in the job file, kept so the app that sent it knows it again. */
export type ImportMedia = { kind: "photo" | "video" | "audio"; file: File; mediaId?: string };
export type ImportPin = ImportPlace & {
  tag: string;
  position: { x: number; y: number };
  suiteId?: string;
  categoryName?: string;
  location?: string;
  note?: string;
  media: ImportMedia[];
};
export type ImportPage = {
  title: string;
  file: File;
  place: ImportPlace;
  pins: ImportPin[];
  /** In draw order, bottom first. */
  marks: ImportMark[];
  /** Stands for this page in the links that go to it, until the page has an id of its own. */
  id?: string;
  scale?: MeasureScale;
  /** The page of the job it is, for the way back. */
  cameFrom?: CameFrom;
};
/** What a job brings that Walkthru can't keep, counted. */
export type ImportLeftOut = { pages: number; media: number; marks: number };
export type ImportCategoryLook = z.infer<typeof categoryLook>;
/** looks: how the file says a Category's Nodes are drawn, by its name. */
export type ImportJob = { title: string; note?: string; pages: ImportPage[]; leftOut: ImportLeftOut; looks?: ReadonlyMap<string, ImportCategoryLook> };

export const clean = (value: unknown, max = 100_000): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

function scaleOf(sheet: z.infer<typeof page>): MeasureScale | undefined {
  if (isValidMeasureScale(sheet.scale)) return sheet.scale;
  const inches = sheet.inPerRealIn ?? sheet.plan?.inPerRealIn;
  return (inches && scaleFromPaperInches(inches)) || undefined;
}

export const placeOf = (from: { building?: string | null; wing?: string | null; floor?: string | null }): ImportPlace => ({
  building: clean(from.building, PAGE_LOCATION_FIELD_MAX),
  wing: clean(from.wing, PAGE_LOCATION_FIELD_MAX),
  floor: clean(from.floor, PAGE_LOCATION_FIELD_MAX),
});

/** An item's words as one note, in the order Plot shows them: description, notes, checklist. */
function noteOf(item: z.infer<typeof pin>): string | undefined {
  const checklist = clean(typeof item.checklist === "string" ? item.checklist : item.checklist?.summary);
  const parts = [item.description, ...(Array.isArray(item.notes) ? item.notes : [item.notes])].flatMap((part) => clean(part) ?? []);
  if (checklist && !parts.some((part) => part.includes(checklist))) parts.push(`Checklist: ${checklist}`);
  return parts.filter((part, index) => parts.indexOf(part) === index).join("\n\n") || undefined;
}

class FileTooLarge extends BadJobFile {
  constructor(name = "A file in this job file") {
    super(`${name} is over 50 MB, the most Walkthru can take.`);
  }
}

function boundedBytes(entry: JSZip.JSZipObject, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  // JSZip exposes this in browsers, but its types only cover nodeStream.
  type Stream = {
    on(event: "data", listener: (chunk: Uint8Array) => void): void;
    on(event: "error", listener: (error: Error) => void): void;
    on(event: "end", listener: () => void): void;
    pause(): void;
    resume(): void;
  };
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    const stream = (entry as JSZip.JSZipObject & { internalStream(type: "uint8array"): Stream }).internalStream("uint8array");
    stream.on("data", (chunk) => {
      total += chunk.byteLength;
      if (total > limit) {
        stream.pause();
        reject(new FileTooLarge());
        return;
      }
      chunks.push(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => {
      const data = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(data);
    });
    stream.resume();
  });
}

/**
 * Which page of its file each sheet is. An older package counts `pageIndex`
 * across the whole job, past the end of the file: then the sheets that share a
 * file take its pages in order, as Survey reads them (jobPackage.js).
 */
function pageInFile(sheets: z.infer<typeof page>[], sheet: z.infer<typeof page>, pageCount: number): number {
  const sharing = sheets.filter(({ file }) => file === sheet.file);
  const numbered = sharing.every(({ pageIndex }) => pageIndex !== undefined);
  if (numbered && sharing.every(({ pageIndex }) => pageIndex! < pageCount)) return sheet.pageIndex!;
  // Several sheets with no number on a one-page file all show that page.
  if (!numbered && pageCount === 1) return sheet.pageIndex ?? 0;
  const order = numbered ? [...sharing].sort((a, b) => a.pageIndex! - b.pageIndex!) : sharing;
  return order.indexOf(sheet);
}

const PICTURE = /\.(png|jpe?g|heic)$/i;
const PICTURE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", heic: "image/heic" };

export async function parseImportKvjob(blob: Blob): Promise<ImportJob> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer()).catch(() => { throw new BadJobFile(DAMAGED_JOB_FILE); });
  const entry = zip.file("manifest.json") ?? zip.file("package.json");
  if (!entry) throw new BadJobFile(DAMAGED_JOB_FILE);
  const json = JSON.parse(new TextDecoder().decode(await boundedBytes(entry, 12 * MB)));
  if (json?.format === "kalvoe.job" && json.version > 1) throw new BadJobFile(NEWER_JOB_FILE);
  const data = manifest.parse(json);
  const pages = new Map<string, ImportPage>();
  const sizes = new Map<string, { width: number; height: number }>();
  // A job file counts from the page with no turn, as Walkthru saves a Node. A
  // drawn mark is saved from the page as it shows, so on a sheet saved sideways
  // each of its points is turned with the page.
  const turns = new Map<string, number>();
  const shown = (pageId: string, spot: { x: number; y: number }) => uprightSpot(spot, 360 - (turns.get(pageId) ?? 0));
  const skipped = new Set<string>();
  const leftOut: ImportLeftOut = { pages: 0, media: 0, marks: 0 };
  let remaining = 200 * MB;
  const readEntry = (path: string) => {
    const entry = zip.file(path);
    return entry && (!entry.unsafeOriginalName || entry.unsafeOriginalName === path) ? entry : null;
  };
  const cameFrom = (sheet: z.infer<typeof page>) =>
    pageCameFrom({ app: sheet.source?.app ?? data.sourceApp, jobId: data.job.suiteJobId, nativeId: sheet.source?.nativeId });
  const pdfs = new Map<string, { bytes: Uint8Array<ArrayBuffer>; document: PDFDocument }>();
  for (const sheet of data.pages) {
    const path = sheet.file.split("/");
    if (pages.has(sheet.pageId) || skipped.has(sheet.pageId) || path[0] !== "pages" ||
        path.some((part) => !part || part === "." || part === "..") ||
        sheet.file.includes("\\")) throw new BadJobFile(DAMAGED_JOB_FILE);
    const sheetName = sheet.title || sheet.pageId;
    let title = sheet.title.trim() || `Sheet ${pages.size + 1}`;
    const isPdf = /\.pdf$/i.test(sheet.file);
    if (!isPdf && !PICTURE.test(sheet.file)) {
      // A walk can hold a picture kind (WebP) that can't be uploaded again.
      skipped.add(sheet.pageId);
      leftOut.pages += 1;
      continue;
    }
    let pdf = pdfs.get(sheet.file);
    if (!pdf) {
      const entry = readEntry(sheet.file);
      if (!entry) throw new BadJobFile(`The page ${sheetName} is missing from this job file. Ask for it to be sent again.`);
      const bytes = await boundedBytes(entry, Math.min(remaining, MAX_IMPORT_FILE_BYTES)).catch((error: unknown) => {
        if (!(error instanceof FileTooLarge)) throw error;
        throw remaining < MAX_IMPORT_FILE_BYTES
          ? new BadJobFile("This job file holds more than 200 MB of pages, the most Walkthru can take.")
          : new FileTooLarge(sheetName);
      });
      remaining -= bytes.length;
      if (!isPdf) {
        const extension = sheet.file.split(".").pop()!.toLowerCase();
        sizes.set(sheet.pageId, { width: sheet.widthPt ?? 612, height: sheet.heightPt ?? 792 });
        pages.set(sheet.pageId, {
          id: crypto.randomUUID(), title, place: placeOf(sheet), scale: scaleOf(sheet), cameFrom: cameFrom(sheet), pins: [], marks: [],
          file: new File([bytes], `${title.replace(/[\\/]/g, "_")}.${extension}`, { type: PICTURE_TYPES[extension] }),
        });
        continue;
      }
      const opened = await openBroughtPdf(bytes).catch(() => {
        throw new BadJobFile(`The page ${sheetName} in this job file can’t be read. Ask for it to be sent again.`);
      });
      pdf = { bytes: new Uint8Array(opened.bytes), document: uprightPageBoxes(opened.doc) };
      pdfs.set(sheet.file, pdf);
    }
    const pageCount = pdf.document.getPageCount();
    const pageIndex = pageInFile(data.pages, sheet, pageCount);
    if (pageIndex >= pageCount) throw new BadJobFile(DAMAGED_JOB_FILE);
    let bytes: Uint8Array<ArrayBuffer> = pdf.bytes;
    if (pageCount > 1) {
      // A Survey document can be referenced by several sheets in the manifest.
      const single = await PDFDocument.create();
      await copyPageAlone(pdf.document, single, pageIndex);
      bytes = new Uint8Array(await single.save());
      title = `${title.slice(0, 184)} · Page ${pageIndex + 1}`;
    }
    const sheetPage = pdf.document.getPage(pageIndex);
    const { widthPt: width, heightPt: height } = shownPageBox(sheetPage);
    const turn = ((sheetPage.getRotation().angle % 360) + 360) % 360;
    turns.set(sheet.pageId, turn);
    sizes.set(sheet.pageId, turn % 180 ? { width: height, height: width } : { width, height });
    pages.set(sheet.pageId, {
      id: crypto.randomUUID(), title, place: placeOf(sheet), scale: scaleOf(sheet), cameFrom: cameFrom(sheet), pins: [], marks: [],
      file: new File([bytes], `${title.replace(/[\\/]/g, "_")}.pdf`, { type: "application/pdf" }),
    });
  }
  if (!pages.size) throw new BadJobFile("None of the pages in this job file can be opened in Walkthru.");

  // The pieces of a mark the eraser cut go back together, where the first one is.
  const pieces = new Map<string, WalkMarkup[]>();
  for (const each of data.annotations) {
    if (isWalkMarkup(each)) pieces.set(walkMarkId(each), [...(pieces.get(walkMarkId(each)) ?? []), each]);
  }
  const whole = {
    turnOf: (pageId: string) => turns.get(pageId) ?? 0, floorOf: (pageId: string) => pages.get(pageId)?.id,
    sizeOf: (pageId: string) => sizes.get(pageId), sourceApp: data.sourceApp,
  };

  const plain: z.infer<typeof pin>[] = [...(data.plainNodes ?? [])];
  for (const annotation of data.annotations) {
    if (isWalkMarkup(annotation)) {
      const parts = pieces.get(walkMarkId(annotation))!;
      const sheet = pages.get(annotation.pageId);
      const mark = sheet && strokeFromWalkMarkup(parts, whole);
      if (mark && parts[0] === annotation) sheet.marks.push({ ...mark, id: walkMarkId(annotation) });
      if (mark) continue;
    }
    const mark = importMarkup.safeParse(annotation).data;
    if (mark) {
      const sheet = pages.get(mark.pageId);
      const stroke = sheet && strokeFromMarkup(
        { ...mark, points: mark.points.map((spot) => shown(mark.pageId, spot)) }, sizes.get(mark.pageId)!, data.sourceApp,
      );
      if (stroke) sheet.marks.push({ ...(mark.id ? { id: mark.id } : {}), kind: "pen", stroke });
      else leftOut.marks += 1;
      continue;
    }
    // A Plot device with no Category comes as a plain annotation.
    const candidate = pin.safeParse(annotation);
    if (candidate.success) plain.push(candidate.data);
    else leftOut.marks += 1;
  }

  const media = await readMedia();
  for (const item of [...data.items, ...plain]) {
    if (skipped.has(item.pageId)) continue;
    const sheet = pages.get(item.pageId);
    if (!sheet) throw new BadJobFile(DAMAGED_JOB_FILE);
    sheet.pins.push({
      ...placeOf(item),
      tag: item.tag,
      position: item.position,
      suiteId: item.suiteId && SUITE_UUID.test(item.suiteId) ? item.suiteId : undefined,
      categoryName: clean(item.library?.categoryName),
      location: clean(item.location, NODE_LOCATION_MAX),
      note: noteOf(item),
      media: media.get(item) ?? [],
    });
  }
  return { title: data.job.name, note: clean(data.job.note), pages: Array.from(pages.values()), leftOut, looks: await readLooks() };

  /** The looks are extra: a library that can't be read leaves the Categories their first colors. */
  async function readLooks() {
    const entry = readEntry("library.json");
    if (!entry) return undefined;
    try {
      const entries = z.array(z.object({ name: z.string(), look: categoryLook.optional().catch(undefined) }))
        .parse(JSON.parse(new TextDecoder().decode(await boundedBytes(entry, 4 * MB))));
      return new Map(entries.flatMap(({ name, look }) => (look ? [[name.trim(), look] as const] : [])));
    } catch {
      return undefined;
    }
  }

  /** Each item's own files, by the item's `mediaIds` or the file's `suiteId`. */
  async function readMedia() {
    const owners = new Map<string, z.infer<typeof pin>>();
    const bySuiteId = new Map<string, z.infer<typeof pin>>();
    for (const item of data.items) {
      if (skipped.has(item.pageId)) continue;
      if (item.suiteId && !bySuiteId.has(item.suiteId)) bySuiteId.set(item.suiteId, item);
      for (const id of item.mediaIds ?? []) if (!owners.has(id)) owners.set(id, item);
    }
    const found = new Map<z.infer<typeof pin>, ImportMedia[]>();
    const seen = new Set<string>();
    const own = (data.plainNodes ?? []).filter((node) => !skipped.has(node.pageId)).flatMap((node) => (node.media ?? []).map((entry) => ({ entry, node })));
    const all: { raw: unknown; node?: z.infer<typeof pin> }[] = [...data.media.map((raw) => ({ raw })), ...own.map(({ entry, node }) => ({ raw: entry, node }))];
    for (const { raw, node } of all) {
      const entry = mediaEntry.safeParse(raw).data;
      const owner = entry && (node ?? owners.get(entry.mediaId) ?? (entry.suiteId ? bySuiteId.get(entry.suiteId) : undefined));
      const file = entry && readEntry(entry.file);
      if (!entry || !owner || !file) {
        leftOut.media += 1;
        continue;
      }
      if (seen.has(entry.mediaId)) continue;
      seen.add(entry.mediaId);
      const bytes = await boundedBytes(file, Math.min(remaining, MAX_IMPORT_FILE_BYTES)).catch((error: unknown) => {
        if (error instanceof FileTooLarge) return null;
        throw error;
      });
      if (!bytes?.length) {
        leftOut.media += 1;
        continue;
      }
      remaining -= bytes.length;
      const name = entry.file.slice("media/".length);
      const list = found.get(owner) ?? [];
      found.set(owner, list);
      list.push({ mediaId: entry.mediaId, kind: entry.kind, file: new File([bytes], name, { type: mediaType(name, entry.kind) }) });
    }
    return found;
  }
}

const MEDIA_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif", webp: "image/webp", gif: "image/gif", avif: "image/avif",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", m4v: "video/x-m4v",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
};

/** The file's type from its name. An .mp4 or .webm can be a video or a recording. */
export function mediaType(name: string, kind: ImportMedia["kind"]): string {
  const type = MEDIA_TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "";
  return kind === "audio" ? type.replace(/^video\//, "audio/") : type;
}
