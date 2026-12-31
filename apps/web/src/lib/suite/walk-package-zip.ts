import JSZip from "jszip";
import { addPicturePage } from "@/lib/picture-page";
import { PDFDocument, degrees } from "pdf-lib";
import {
  addedPages,
  blankPageSizePt,
  orderPages,
  pageRotations,
  type PageOrderReference,
} from "@/lib/page-order";
import type { FormValueRow } from "@/lib/form-values";
import { writeFormValues } from "@/lib/pdf-export/form-values-export";
import { drawPagePaper } from "@/lib/pdf-export/page-layout-export";
import { shownPageBox, uprightPageBoxes } from "@/lib/pdf-export/upright-boxes";
import { broughtMediaId, broughtPage, type CameFrom } from "./brought-media";
import { openBroughtPdf } from "./brought-pdf";
import { copyPageAlone } from "./copy-page-alone";
import {
  buildWalkPackage,
  walkPageId,
  type KvjobPackage,
  type WalkPackageCategoryInput,
  type WalkPackageMediaInput,
  type WalkPackageMark,
  type WalkPackageGoneNode,
  type WalkPackageNodeInput,
  type WalkPackagePageInput,
  type WalkPackagePageLocation,
} from "./walk-package";
import { hiddenLayerIds, isOnHiddenLayer, type AnnotationLayerState } from "@/lib/annotation-layers";
import { isRedactionStroke } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";
import { planDisplayName } from "@/lib/plan-display-name";

/**
 * Writes a walk's `.kvjob` file (KAL-616): `package.json`, `library.json` and
 * each page shown in the walk as its own one-page PDF, in display order. The
 * drawing goes as uploaded, with what was typed into its form fields (the
 * walk's marks are not drawn on it); the nodes
 * travel as items. A PNG or JPEG plan becomes a one-page PDF the size of the
 * picture; any other picture (HEIC, WebP) goes as it is. Either way the file
 * says so in `notes`. The photos, videos and recordings of the nodes that travel
 * go in `media/` (#585, #742).
 *
 * A page with redactions never goes out as it is (KAL-1000). The server can't
 * cut a PDF, so the app asks for the file with the boxes to cut listed in
 * `package.json` (`redactions`) and cuts them before it sends or saves it
 * (job-file.ts). Everyone else gets a blank page and a note that says why.
 */

/** A saved photo, video or recording on a node. */
export type WalkPackageZipMedia = {
  id: string;
  nodeId: string;
  kind: "photo" | "video" | "audio";
  capturedAtMs: number;
  storagePath: string;
  clientId?: string | null;
};

export type WalkPackageFloorAsset = {
  id: string;
  format: string;
  storage_path: string;
  original_filename?: string | null;
  width: number | null;
  height: number | null;
  deleted_at?: string | null;
};

export type WalkPackageFloor = {
  id: string;
  name: string;
  level_index: number;
  active_asset_id: string | null;
  client_id?: string | null;
  copied_from?: string | null;
  floor_assets: readonly WalkPackageFloorAsset[];
};

export type WalkPackageZipInput = {
  walk: { id: string; name: string; address?: string | null; note?: string | null; copiedFrom?: string | null };
  floors: readonly WalkPackageFloor[];
  pageOrder: readonly PageOrderReference[] | null;
  nodes: readonly WalkPackageNodeInput[];
  goneNodes?: readonly WalkPackageGoneNode[];
  marks?: readonly WalkPackageMark[];
  /** How many comments the walk has. The file goes without them. */
  comments?: number;
  /** What people typed into the PDFs' own form fields. */
  formValues?: readonly FormValueRow[];
  categories: readonly WalkPackageCategoryInput[];
  pageLocations: readonly WalkPackagePageLocation[];
  /** Node photos, videos and recordings, oldest first. */
  media?: readonly WalkPackageZipMedia[];
  /** The list of photos, videos and recordings itself could not be read; the file says so. */
  mediaUnreadable?: boolean;
  /** The walk as one device keeps it: a photo added on another may not be in it, so the file can't say which ones are gone. */
  mediaMayMiss?: boolean;
  /** A floor or media file's bytes by its storage path, or null when it can't be read. */
  download: (storagePath: string) => Promise<Uint8Array | null>;
  exportedAt?: string;
  /** The walk's layers: marks on a hidden one are left out. */
  layers?: AnnotationLayerState;
  /** Lists the boxes to cut in the file, for the app that cuts them. */
  listRedactions?: boolean;
  /** A copy to open again in Walkthru: Nodes with no Category go along. */
  wholeCopy?: boolean;
};

/** One floor's file, ready to cut into pages. */
type Source =
  | { kind: "pdf"; doc: PDFDocument; note?: string }
  | { kind: "raw"; bytes: Uint8Array; extension: string; widthPt: number; heightPt: number };

const PICTURE_NAMES: Record<string, string> = {
  png: "PNG",
  jpg: "JPEG",
  jpeg: "JPEG",
  heic: "HEIC",
  webp: "WebP",
};

export function activeAsset(floor: WalkPackageFloor): WalkPackageFloorAsset | null {
  if (!floor.active_asset_id) return null;
  return (
    floor.floor_assets.find((asset) => asset.id === floor.active_asset_id && asset.deleted_at == null) ??
    null
  );
}

async function loadSource(asset: WalkPackageFloorAsset, bytes: Uint8Array): Promise<Source | null> {
  const format = asset.format.toLowerCase();
  if (format === "pdf") {
    try {
      return { kind: "pdf", doc: uprightPageBoxes((await openBroughtPdf(bytes)).doc) };
    } catch {
      return null;
    }
  }
  if (format === "png" || format === "jpg" || format === "jpeg") {
    try {
      const doc = await PDFDocument.create();
      await addPicturePage(doc, bytes, format === "png" ? "png" : "jpeg");
      return { kind: "pdf", doc, note: `is a ${PICTURE_NAMES[format]} picture, not a PDF. It is saved here as a one-page PDF the size of the picture (three quarters of a point to a pixel, as Walkthru shows it).` };
    } catch {
      return null;
    }
  }
  const extension = format.replace(/[^a-z0-9]/g, "") || "bin";
  return {
    kind: "raw",
    bytes,
    extension,
    widthPt: asset.width ?? 0,
    heightPt: asset.height ?? 0,
  };
}

/** The page's size as drawn, before any turn: as pdf.js shows it. */
function pageSize(doc: PDFDocument, index: number): { widthPt: number; heightPt: number } | null {
  const page = doc.getPages()[index];
  if (!page) return null;
  const { widthPt, heightPt } = shownPageBox(page);
  return { widthPt, heightPt };
}

/** The turn saved in the page's own PDF. A blank page has none. */
function ownTurn(page: PlannedPage): number {
  return page.blank ? 0 : turnOf(page);
}

/** The turn saved in the file page it shows, or takes its size from. */
function turnOf(page: PlannedPage): number {
  if (page.source.kind !== "pdf") return 0;
  return ((((page.source.doc.getPages()[page.sourceIndex]?.getRotation().angle ?? 0) % 360) + 360) % 360);
}

type PlannedPage = {
  floorId: string;
  assetId: string;
  pageIndex: number;
  floorName: string;
  source: Source;
  /** The file page it shows: itself, or the page a copy or blank page came from. */
  sourceIndex: number;
  blank: boolean;
  cameFrom?: CameFrom;
  copiedFromFloor?: string | null;
  blankSize?: { widthPt: number; heightPt: number };
  paper?: string;
};

/** Every page the walk shows, in display order, with the file it comes from. */
async function planPages(input: WalkPackageZipInput, notes: string[]): Promise<{ planned: PlannedPage[]; plansLeftOut: number }> {
  const order = input.pageOrder ?? [];
  const floors = [...input.floors].sort((a, b) => a.level_index - b.level_index);
  const all: PlannedPage[] = [];
  let plansLeftOut = 0;
  for (const floor of floors) {
    const asset = activeAsset(floor);
    if (!asset) continue;
    const bytes = await input.download(asset.storage_path);
    const source = bytes ? await loadSource(asset, bytes) : null;
    if (!source) {
      plansLeftOut += 1;
      notes.push(`The drawing for "${floor.name}" is locked or could not be read, so its pages are left out.`);
      continue;
    }
    const typed = (input.formValues ?? []).filter((row) => row.assetId === asset.id);
    if (typed.length && source.kind === "pdf") {
      try {
        await writeFormValues(source.doc, typed);
      } catch {
        notes.push(`What was typed into the form in "${floor.name}" could not be added. It stays in Walkthru.`);
      }
    }
    const count = source.kind === "pdf" ? source.doc.getPageCount() : 1;
    // A walk with one plan names its pages after the walk, so a rename shows (#376).
    const base = { floorId: floor.id, assetId: asset.id, floorName: planDisplayName(input.walk.name, input.floors, floor), source, copiedFromFloor: floor.copied_from };
    // A job's page is a plan of its own here. One whose drawing was changed for a file of more pages is not that page now.
    const cameFrom = count === 1 ? broughtPage(floor.client_id) : undefined;
    for (let pageIndex = 0; pageIndex < count; pageIndex += 1) {
      all.push({ ...base, pageIndex, sourceIndex: pageIndex, blank: false, ...(cameFrom ? { cameFrom } : {}) });
    }
    for (const added of addedPages(floor.id, asset.id, order)) {
      if (added.sourcePageIndex < 0 || added.sourcePageIndex >= count) continue;
      const size = blankPageSizePt(added);
      all.push({
        ...base,
        pageIndex: added.pageIndex,
        sourceIndex: added.sourcePageIndex,
        blank: added.blank === true,
        ...(size ? { blankSize: size } : {}),
        ...(added.blank && added.paper ? { paper: added.paper } : {}),
      });
    }
  }
  return { planned: orderPages(all, order), plansLeftOut };
}

const LETTER = { widthPt: 612, heightPt: 792 };

function sizeOf(page: PlannedPage): { widthPt: number; heightPt: number } {
  if (page.blankSize) return page.blankSize;
  const size =
    page.source.kind === "raw"
      ? { widthPt: page.source.widthPt, heightPt: page.source.heightPt }
      : pageSize(page.source.doc, page.sourceIndex);
  if (!size || !(size.widthPt > 0 && size.heightPt > 0)) return LETTER;
  // A blank page is as its source shows, and has no turn of its own.
  return page.blank && turnOf(page) % 180 !== 0 ? { widthPt: size.heightPt, heightPt: size.widthPt } : size;
}

/** One page as its own PDF, turned the way the walk shows it. A blank page has no source. */
async function onePagePdf(
  source: { doc: PDFDocument; index: number } | null,
  size: { widthPt: number; heightPt: number },
  turn: number,
  paper?: string,
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  if (!source) {
    const blank = out.addPage([size.widthPt, size.heightPt]);
    drawPagePaper(blank, paper);
    if (turn) blank.setRotation(degrees(turn));
  } else {
    const added = await copyPageAlone(source.doc, out, source.index);
    const own = added.getRotation().angle;
    if (turn) added.setRotation(degrees((((own + turn) % 360) + 360) % 360));
  }
  return out.save();
}

/** Plot opens 150 MB of files at most (its safe-unzip.ts); a little is kept for package.json. */
const MAX_OPENED_BYTES = 145 * 1024 * 1024;

type Left = { plainNodes: number; noPage: number; covered: number; plans: number };

/**
 * Photos, videos and recordings the file goes without (#607): "all" when the
 * walk's media list could not be read, else how many files were left out.
 */
export type MediaLeftOut = number | "all";

/** The media file's ending, from its storage path. */
function mediaExtension(storagePath: string, kind: WalkPackageZipMedia["kind"]): string {
  const name = storagePath.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return ext || { photo: "jpg", video: "mp4", audio: "webm" }[kind];
}

/** Files read at a time. A walk with hundreds of photos took minutes one by one. */
const FILES_AT_ONCE = 4;

/** Reads the files four at a time and gives them in their own order, so what fits stays the same. */
async function* readAhead<T, B>(list: readonly T[], read: (one: T) => Promise<B>): AsyncGenerator<[T, B]> {
  const reading: Promise<{ bytes: B } | { failed: unknown }>[] = [];
  let next = 0;
  for (const one of list) {
    while (reading.length < FILES_AT_ONCE && next < list.length) {
      reading.push(read(list[next]).then((bytes) => ({ bytes }), (failed: unknown) => ({ failed })));
      next += 1;
    }
    const got = await reading.shift()!;
    if ("failed" in got) throw got.failed;
    yield [one, got.bytes];
  }
}

/** The `.kvjob` file's bytes and its package. */
export async function writeWalkPackageZip(
  input: WalkPackageZipInput,
): Promise<{ bytes: Uint8Array; package: KvjobPackage; left: Left; mediaLeftOut: MediaLeftOut; toCut: number }> {
  const built = await buildWalkPackageZip(input);
  const bytes = await built.zip.generateAsync(ZIP_OPTIONS);
  return { bytes, package: built.package, left: built.left, mediaLeftOut: built.mediaLeftOut, toCut: built.toCut };
}

/**
 * The `.kvjob` file as a stream, so a big job file is sent as it is written
 * instead of held whole in one response body.
 */
export async function streamWalkPackageZip(
  input: WalkPackageZipInput,
): Promise<{ stream: ReadableStream<Uint8Array>; package: KvjobPackage; left: Left; mediaLeftOut: MediaLeftOut; toCut: number }> {
  const built = await buildWalkPackageZip(input);
  const source = built.zip.generateInternalStream(ZIP_OPTIONS);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      source
        .on("data", (chunk: Uint8Array) => controller.enqueue(chunk))
        .on("error", (error: Error) => controller.error(error))
        .on("end", () => controller.close())
        .resume();
    },
    cancel() {
      source.pause();
    },
  });
  return { stream, package: built.package, left: built.left, mediaLeftOut: built.mediaLeftOut, toCut: built.toCut };
}

const ZIP_OPTIONS = { type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } } as const;

async function buildWalkPackageZip(
  input: WalkPackageZipInput,
): Promise<{ zip: JSZip; package: KvjobPackage; left: Left; mediaLeftOut: MediaLeftOut; toCut: number }> {
  const notes: string[] = [];
  const { planned, plansLeftOut } = await planPages(input, notes);
  // Marks on a hidden layer stay home, as in every export. A redaction goes
  // along even then: without it the words under it would go out.
  const hiddenLayers = input.layers ? hiddenLayerIds(input.layers) : null;
  const sent = (input.marks ?? []).filter((mark) =>
    !hiddenLayers || isRedactionStroke(mark.stroke) || !isOnHiddenLayer(mark.stroke, input.layers!, hiddenLayers));
  const hiddenMarks = (input.marks?.length ?? 0) - sent.length;
  if (hiddenMarks) {
    notes.push(`${hiddenMarks} ${hiddenMarks === 1 ? "mark is on a hidden layer, so it is" : "marks are on hidden layers, so they are"} left out.`);
  }
  const turns = pageRotations(planned, input.pageOrder ?? []);
  const pages: WalkPackagePageInput[] = [];
  const files: Array<{ path: string; bytes: Uint8Array }> = [];
  const redacted = new Set(
    sent.flatMap((mark) => (!mark.deleted_at && isRedactionStroke(mark.stroke) ? [`${mark.floor_id}:${mark.page_index}`] : [])),
  );
  for (const [position, page] of planned.entries()) {
    const pageId = walkPageId(position, planned.length);
    const turn = turns[`${page.floorId}:${page.pageIndex}`] ?? 0;
    const cut = redacted.has(`${page.floorId}:${page.pageIndex}`) && !page.blank;
    const raw = page.source.kind === "raw" && !page.blank && !cut ? page.source : null;
    const extension = raw ? raw.extension : "pdf";
    const size = sizeOf(page);
    const own = ownTurn(page);
    pages.push({
      floorId: page.floorId, floorName: page.floorName, pageIndex: page.pageIndex, ...size,
      ...(own ? { rotationDeg: own } : {}), fileExtension: extension, ...(page.cameFrom ? { cameFrom: page.cameFrom } : {}),
      copiedFromFloor: page.copiedFromFloor,
    });
    if (raw) {
      files.push({ path: `pages/${pageId}.${extension}`, bytes: raw.bytes });
      notes.push(`${pageId} ("${page.floorName}") is a ${PICTURE_NAMES[extension] ?? extension.toUpperCase()} picture, not a PDF. It is saved as it is: pages/${pageId}.${extension}.`);
      continue;
    }
    if (cut && !(input.listRedactions && page.source.kind === "pdf")) {
      files.push({ path: `pages/${pageId}.pdf`, bytes: await onePagePdf(null, size, own + turn) });
      notes.push(`${pageId} ("${page.floorName}") has redactions, so its drawing is left out and the page is blank. Send the walk from Walkthru to get the drawing with the redactions cut out.`);
      continue;
    }
    const from = page.blank || page.source.kind !== "pdf" ? null : { doc: page.source.doc, index: page.sourceIndex };
    files.push({ path: `pages/${pageId}.pdf`, bytes: await onePagePdf(from, size, turn, page.paper) });
    if (!page.blank && page.source.kind === "pdf" && page.source.note) {
      notes.push(`${pageId} ("${page.floorName}") ${page.source.note}`);
    }
  }
  const base = {
    walk: input.walk,
    pages,
    nodes: input.nodes,
    goneNodes: input.goneNodes,
    marks: sent,
    categories: input.categories,
    pageLocations: input.pageLocations,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    wholeCopy: input.wholeCopy,
  };
  // Only the nodes that travel take their media along.
  const { items, plainNodes = [] } = buildWalkPackage({ ...base, notes: [] }).package;
  const travels = new Set([...items, ...plainNodes].map((item) => item.source.nativeId));
  const media: WalkPackageMediaInput[] = [];
  let unreadMedia = 0;
  const leftOut: { id: string; clientId?: string | null }[] = [];
  const over = { photos: 0, recordings: 0 };
  let total = files.reduce((sum, { bytes }) => sum + bytes.length, 0);
  // Photos first, then videos, then recordings, so a long one never takes a photo's room.
  const order = ["photo", "video", "audio"];
  const entries = [...(input.media ?? [])]
    .filter((entry) => travels.has(entry.nodeId))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  for await (const [entry, bytes] of readAhead(entries, (one) => input.download(one.storagePath))) {
    if (!bytes) {
      unreadMedia += 1;
      leftOut.push(entry);
      continue;
    }
    if (total + bytes.length > MAX_OPENED_BYTES) {
      over[entry.kind === "audio" ? "recordings" : "photos"] += 1;
      leftOut.push(entry);
      continue;
    }
    total += bytes.length;
    const fileExtension = mediaExtension(entry.storagePath, entry.kind);
    media.push({ id: entry.id, nodeId: entry.nodeId, clientId: entry.clientId, kind: entry.kind, capturedAtMs: entry.capturedAtMs, fileExtension });
    files.push({ path: `media/${entry.id}.${fileExtension}`, bytes });
  }
  if (input.mediaUnreadable) {
    notes.push("The walk's photos, videos and recordings could not be read, so none are in this file. They stay in Walkthru.");
  }
  if (unreadMedia) {
    notes.push(`${unreadMedia} ${unreadMedia === 1 ? "photo, video or recording" : "photos, videos or recordings"} could not be read, so ${unreadMedia === 1 ? "it is" : "they are"} left out. ${unreadMedia === 1 ? "It stays" : "They stay"} in Walkthru.`);
  }
  for (const [count, one, many] of [[over.photos, "photo or video", "photos or videos"], [over.recordings, "recording", "recordings"]] as const) {
    if (count) notes.push(`${count} ${count === 1 ? one : many} would make this file too big to open in Plot, so ${count === 1 ? "it is" : "they are"} left out. ${count === 1 ? "It stays" : "They stay"} in Walkthru.`);
  }
  // Survey and Plot take a photo off a device once the walk has it no more, but never one that only didn't fit.
  const mediaLeftOut = input.mediaUnreadable || input.mediaMayMiss ? undefined : leftOut.flatMap(({ id, clientId }) => [id, broughtMediaId(clientId)].filter((one): one is string => Boolean(one)));
  const built = buildWalkPackage({ ...base, media, notes, mediaLeftOut });
  const zip = new JSZip();
  const redactions = input.listRedactions
    ? built.redactions.map(({ pageId, boxes }) => ({ file: `pages/${pageId}.pdf`, boxes }))
    : [];
  zip.file("package.json", JSON.stringify(redactions.length ? { ...built.package, redactions } : built.package, null, 1));
  zip.file("library.json", JSON.stringify(built.library, null, 1));
  // No folder entries: the zip holds only the files, as Plot writes it.
  for (const file of files) zip.file(file.path, file.bytes, { createFolders: false });
  return {
    zip,
    package: built.package,
    left: { ...built.left, plans: plansLeftOut },
    mediaLeftOut: input.mediaUnreadable ? "all" : unreadMedia + over.photos + over.recordings,
    toCut: redactions.length,
  };
}
