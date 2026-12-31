import { broughtMediaId, type CameFrom } from "@/lib/suite/brought-media";
import { isClosetName } from "@/lib/suite/closet-names";
import { sortByStackOrder, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { withCounterNumbers } from "@/lib/counter-marks";
import { withStampFormat } from "@/lib/stamp-layout";
import { copyMeasureScale, isValidMeasureScale, paperInchesPerRealInch, type MeasureScale } from "@/lib/measure/measure-scale";
import { measureReading } from "@/lib/measure/survey-measure";
import { strokeMeasureMark } from "@/components/viewer/stroke-layer/measure-tool";
import { stampBoxPx } from "@/components/viewer/stroke-layer/text-box-layout";
import {
  takeRedactions,
  walkMarkups,
  type MarkupBox,
  type WalkMarkup,
} from "@/vendor/survey-viewer/src/suite/walkMarkup.js";

/**
 * A walk as the suite's job package (KAL-616): the `package.json` and
 * `library.json` of a `.kvjob` file Plot opens. The format is `kalvoe.job`
 * v1, the same one Plot writes (Plot `src/document/kvjob.ts`) and Survey reads
 * (Survey `src/suite/jobPackage.js`); field names follow theirs exactly.
 *
 * - Each page shown in the walk is one page of the package, in display order,
 *   each in its own file (`pages/<pageId>.pdf`, pageIndex 0).
 * - Each node WITH a Category is an item with its shared id, Tag (the node's
 *   name), Category and spot. A node with no Category stays in Walkthru, but
 *   for one named as an IT closet ("MDF", "IDF 2"): it goes in `closets`, a
 *   list Plot reads and Survey skips (KAL-1010). A saved copy of the walk takes
 *   every such node along in `plainNodes`, which only Walkthru reads (KAL-1001).
 * - `position` is 0 to 1 from the top left of the page with no turn at all.
 *   Walkthru keeps x_pct / y_pct on the page as its PDF shows it, so on a sheet
 *   saved sideways (/Rotate) the spot is turned back here (KAL-1000).
 * - A drawn mark goes with its real kind and look (`walkMarkups`). A redaction
 *   never goes as a mark: what it covers is cut out of the page's file.
 * - Each photo, video and recording on an item's node goes in `media/<mediaId>.<ext>`,
 *   listed in `media` and named by the item's `mediaIds` (#585). A plain
 *   node's media stays in Walkthru with the node.
 *
 * Pure: the route loads the rows and writes the zip (walk-package-zip.ts).
 */

export type WalkPackagePageInput = {
  floorId: string;
  floorName: string;
  /** The page's index in Walkthru (an added page has its own high index). */
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  /** The turn saved in the page's own PDF (/Rotate), before any turn made in the walk. */
  rotationDeg?: number;
  /** The page's file in the package: "pdf", or an image kept as it is. */
  fileExtension: string;
  cameFrom?: CameFrom;
  /** In a duplicated walk, the drawing this one is a copy of. */
  copiedFromFloor?: string | null;
};

export type WalkPackageNodeInput = {
  id: string;
  floorId: string;
  nodeTypeId: string | null;
  title: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  suiteDeviceId?: string | null;
  /** In a duplicated walk: the node of the first walk this one is a copy of. */
  copiedFrom?: string | null;
  createdAt?: string | null;
  building?: string | null;
  wing?: string | null;
  floorLabel?: string | null;
  location?: string | null;
  notes?: readonly string[];
};

export type WalkPackageCategoryInput = {
  id: string;
  name: string;
  libraryEntryId?: string | null;
  look?: KvjobCategoryLook;
};

export type WalkPackagePageLocation = {
  floorId: string;
  pageIndex: number;
  building: string | null;
  wing: string | null;
  floorLabel: string | null;
};

/** A saved photo, video or recording on a node, whose file the zip could read. */
export type WalkPackageMediaInput = {
  id: string;
  nodeId: string;
  /** `media_assets.client_id`: says the id a file had in the job file it came with. */
  clientId?: string | null;
  kind: "photo" | "video" | "audio";
  capturedAtMs: number;
  /** The file's ending in the package, such as "jpg" or "mp4". */
  fileExtension: string;
};

export type WalkPackageMark = {
  id: string;
  floor_id: string | null;
  page_index: number;
  /** "pen" or "highlighter". */
  kind?: string;
  stroke: CanonicalAnnotationStroke;
  created_at: string;
  deleted_at: string | null;
  author?: string;
  /** Each save counts one up: past 1, someone changed the mark since it was made here. */
  version?: number;
};

/**
 * In a duplicated walk a mark goes by the one it is a copy of, so Survey and Plot know it (KAL-1055). A page copied
 * since has the same marks a second time: those go by their own ids.
 */
export function namedByFirst<T extends { id: string; copied_from?: string | null }>(rows: readonly T[]): Omit<T, "copied_from">[] {
  const taken = new Set<string>();
  return rows.map(({ copied_from: first, ...mark }) => {
    if (!first || taken.has(first)) return mark;
    taken.add(first);
    return { ...mark, id: first };
  });
}

/** A device the walk had and no longer has: the file leaves it out, but no copy of it takes its name (KAL-1055). */
export type WalkPackageGoneNode = Pick<WalkPackageNodeInput, "id" | "suiteDeviceId" | "copiedFrom" | "createdAt"> & { deletedAt: string };

export type WalkPackageInput = {
  /** note: the walk's own note from the Notes panel, as plain words (KAL-960). */
  walk: { id: string; name: string; address?: string | null; note?: string | null; copiedFrom?: string | null };
  /** Pages in display order, deleted pages left out. */
  pages: readonly WalkPackagePageInput[];
  marks?: readonly WalkPackageMark[];
  nodes: readonly WalkPackageNodeInput[];
  goneNodes?: readonly WalkPackageGoneNode[];
  categories: readonly WalkPackageCategoryInput[];
  pageLocations?: readonly WalkPackagePageLocation[];
  /** Node photos, videos and recordings to carry, oldest first. */
  media?: readonly WalkPackageMediaInput[];
  /** The ids of media the file could not take. Left off when the walk's media could not be read at all. */
  mediaLeftOut?: readonly string[];
  /** Plain words about the file, such as a page that is a photo. */
  notes?: readonly string[];
  exportedAt: string;
  /** A copy to open again in Walkthru: Nodes with no Category go along. */
  wholeCopy?: boolean;
};

type Source = { readonly app: "walkthru"; readonly nativeId: string };

export type KvjobPage = {
  readonly pageId: string;
  readonly file: string;
  readonly pageIndex: number;
  readonly widthPt: number;
  readonly heightPt: number;
  readonly building?: string;
  readonly wing?: string;
  readonly floor?: string;
  readonly title: string;
  /** The page's scale as set in Walkthru, and as inches on the paper for each real inch. */
  readonly scale?: MeasureScale;
  readonly inPerRealIn?: number;
  /** The page of another app's job this one was made from. */
  readonly cameFrom?: CameFrom;
  readonly source: Source;
};

export type KvjobLibrary = {
  readonly categoryEntryId?: string;
  readonly typeEntryId?: string;
  readonly categoryName: string;
  readonly typeName?: string;
};

export type KvjobItem = {
  readonly suiteId: string;
  readonly tag: string;
  readonly library: KvjobLibrary;
  readonly pageId: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly rotationDeg?: number;
  readonly building?: string;
  readonly wing?: string;
  readonly floor?: string;
  readonly location?: string;
  readonly mediaIds: readonly string[];
  readonly notes?: readonly string[];
  readonly source: Source & { readonly version: 1 };
};

/** An IT closet: a node with a closet's name and no Category. */
export type KvjobCloset = {
  readonly closetId: string;
  readonly name: string;
  readonly pageId: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly location?: string;
};

/** A node with no Category, in a saved copy only. Its media is named here, not in the package's `media`: Survey and Plot have no item for it. */
export type KvjobPlainNode = Omit<KvjobItem, "suiteId" | "library" | "mediaIds"> & {
  readonly media?: readonly Omit<KvjobMedia, "suiteId">[];
};

export type KvjobMedia = {
  readonly mediaId: string;
  readonly kind: "photo" | "video" | "audio";
  readonly file: string;
  readonly capturedAt: string;
  /** The item it belongs to. */
  readonly suiteId: string;
  readonly source: Source;
};

/** How a Category's Nodes are drawn. Its own picture is not carried. */
export type KvjobCategoryLook = {
  readonly color?: string;
  readonly fillColor?: string;
  readonly textColor?: string;
  readonly glyph?: string;
};

export type KvjobLibraryEntry = {
  readonly entryId: string;
  readonly kind: "category" | "categoryType";
  readonly name: string;
  readonly parentEntryId?: string;
  readonly scope: "mine";
  readonly look?: KvjobCategoryLook;
};

export type KvjobPackage = {
  readonly format: "kalvoe.job";
  readonly version: 1;
  readonly sourceApp: "walkthru";
  readonly exportedAt: string;
  readonly job: {
    readonly suiteJobId: string;
    readonly name: string;
    readonly address?: string;
    /** The walk's own note (the Notes panel), as plain words (KAL-960). */
    readonly note?: string;
    /** The walk this one was duplicated from, so Survey knows its photos and marks (KAL-1055). */
    readonly copiedFrom?: string;
    /** The devices deleted in this duplicate, by the name the first walk gave them: nobody else could tell. */
    readonly gone?: readonly string[];
    readonly source: Source;
  };
  readonly pages: readonly KvjobPage[];
  readonly items: readonly KvjobItem[];
  readonly closets?: readonly KvjobCloset[];
  readonly plainNodes?: readonly KvjobPlainNode[];
  readonly annotations: readonly WalkMarkup[];
  readonly media: readonly KvjobMedia[];
  /** Media the walk has and this file doesn't: too big, or it could not be read. Without this list, one that is missing may still be in the walk. */
  readonly mediaLeftOut?: readonly string[];
  readonly notes?: readonly string[];
};

export const KVJOB_FORMAT = "kalvoe.job";
export const KVJOB_VERSION = 1;

const text = (value: string | null | undefined): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

export function packageCategoryName(category: WalkPackageCategoryInput | undefined) {
  return text(category?.name);
}

const unit = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, Number(value.toFixed(5)))) : 0;

const pageKey = (floorId: string, pageIndex: number) => `${floorId}:${pageIndex}`;

/** P01, P02 … in display order; wide enough for every page. */
export function walkPageId(position: number, pageCount: number): string {
  const width = Math.max(2, String(pageCount).length);
  return `P${String(position + 1).padStart(width, "0")}`;
}

function pagesOf(input: WalkPackageInput): KvjobPage[] {
  const locations = new Map(
    (input.pageLocations ?? []).map((row) => [pageKey(row.floorId, row.pageIndex), row]),
  );
  const scales = new Map<string, MeasureScale>();
  for (const mark of input.marks ?? []) {
    const scale = mark.stroke?.pageScale;
    if (scale && mark.floor_id && !mark.deleted_at && isValidMeasureScale(scale)) scales.set(pageKey(mark.floor_id, mark.page_index), scale);
  }
  const perFloor = new Map<string, number>();
  for (const page of input.pages) perFloor.set(page.floorId, (perFloor.get(page.floorId) ?? 0) + 1);
  const seenOnFloor = new Map<string, number>();
  return input.pages.map((page, position) => {
    const pageId = walkPageId(position, input.pages.length);
    const nth = (seenOnFloor.get(page.floorId) ?? 0) + 1;
    seenOnFloor.set(page.floorId, nth);
    const name = text(page.floorName) ?? "Page";
    const title = (perFloor.get(page.floorId) ?? 1) > 1 ? `${name}, page ${nth}` : name;
    const where = locations.get(pageKey(page.floorId, page.pageIndex));
    const scale = scales.get(pageKey(page.floorId, page.pageIndex));
    const building = text(where?.building);
    const wing = text(where?.wing);
    const floor = text(where?.floorLabel);
    return {
      pageId,
      file: `pages/${pageId}.${page.fileExtension}`,
      // One page a file, so each page is page 0 of its own file.
      pageIndex: 0,
      widthPt: Number(page.widthPt.toFixed(3)),
      heightPt: Number(page.heightPt.toFixed(3)),
      ...(building ? { building } : {}),
      ...(wing ? { wing } : {}),
      ...(floor ? { floor } : {}),
      title,
      ...(scale ? { scale: copyMeasureScale(scale), inPerRealIn: paperInchesPerRealInch(scale) } : {}),
      ...(page.cameFrom ? { cameFrom: page.cameFrom } : {}),
      // Plot knows a Sheet by this, so a duplicated walk's page goes to the one its first page is on (KAL-1055).
      source: { app: "walkthru", nativeId: pageKey(page.copiedFromFloor || page.floorId, page.pageIndex) },
    };
  });
}

/**
 * A stamp is stored as its words; the sizes it is drawn at depend on its box on the page.
 * A callout with no up-and-down choice is drawn at the top here and in the middle in Survey, so it says so.
 */
function drawnStroke(stroke: CanonicalAnnotationStroke, page: WalkPackagePageInput): CanonicalAnnotationStroke {
  if (stroke.text?.kind === "callout" && !stroke.text.format?.verticalAlign) {
    return { ...stroke, text: { ...stroke.text, format: { ...stroke.text.format, verticalAlign: "top" } } };
  }
  if (stroke.text?.kind !== "stamp") return stroke;
  const sideways = (page.rotationDeg ?? 0) % 180 !== 0;
  const [width, height] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
  return withStampFormat(stroke, stampBoxPx(stroke, (width * 4) / 3, (height * 4) / 3));
}

/** What a measurement says on the page ("12'-6\""): Plot has no measuring code of its own to work it out again. */
function readingOf(stroke: CanonicalAnnotationStroke, page: WalkPackagePageInput): string | null {
  if (!stroke.measure) return null;
  const sideways = (page.rotationDeg ?? 0) % 180 !== 0;
  const [width, height] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
  const label = strokeMeasureMark(stroke, stroke.points, { width, height }, 4 / 3);
  const reading = label && measureReading(label);
  return reading ? reading.reading ?? reading.text : null;
}

/** The marks as the file carries them, bottom first, and the parts of each page to cut out. */
function packageMarks(input: WalkPackageInput, pageByKey: ReadonlyMap<string, KvjobPage>, turnOf: (pageId: string) => number) {
  const pageInputs = new Map(input.pages.map((page) => [pageKey(page.floorId, page.pageIndex), page]));
  const byPage: Record<string, WalkPackageMark[]> = {};
  for (const mark of input.marks ?? []) {
    if (mark.deleted_at || !mark.floor_id || !Array.isArray(mark.stroke?.points)) continue;
    // A count runs on over every page, those left out of the walk too.
    (byPage[pageKey(mark.floor_id, mark.page_index)] ??= []).push(mark);
  }
  return takeRedactions(Object.entries(withCounterNumbers(byPage)).flatMap(([key, marks]) => {
    const page = pageByKey.get(key);
    if (!page) return [];
    const pageInput = pageInputs.get(key)!;
    return sortByStackOrder(marks).flatMap((mark) => {
      const reading = readingOf(mark.stroke, pageInput);
      return walkMarkups(
        { ...mark, stroke: drawnStroke(mark.stroke, pageInput) },
        { pageId: page.pageId, pageIdOf: (floorId, pageIndex) => pageByKey.get(pageKey(floorId, pageIndex))?.pageId, turnOf },
      ).map((markup) => (reading ? { ...markup, reading } : markup));
    });
  }));
}

/** The package, its library and what it left out (plain nodes, nodes on deleted pages). */
export function buildWalkPackage(input: WalkPackageInput): {
  package: KvjobPackage;
  library: KvjobLibraryEntry[];
  left: { plainNodes: number; noPage: number; covered: number };
  /** The parts to cut out of each page's file before it is sent on. */
  redactions: { pageId: string; boxes: MarkupBox[] }[];
} {
  const pages = pagesOf(input);
  const pageByKey = new Map(
    input.pages.map((page, position) => [pageKey(page.floorId, page.pageIndex), pages[position]!]),
  );
  const turns = new Map(input.pages.map((page, position) => [pages[position]!.pageId, page.rotationDeg ?? 0]));
  const turnOf = (pageId: string) => turns.get(pageId) ?? 0;
  const marks = packageMarks(input, pageByKey, turnOf);
  const categoryById = new Map(input.categories.map((category) => [category.id, category]));
  const pageOrderById = new Map<string, number>(pages.map((page, index) => [page.pageId, index]));
  const eligible: Array<{
    node: WalkPackageNodeInput;
    page: KvjobPage;
    pageOrderIndex: number;
    categoryName: string;
    categoryEntryId: string | undefined;
  }> = [];
  const closets: KvjobCloset[] = [];
  const plain: { node: WalkPackageNodeInput; page: KvjobPage }[] = [];
  let plainNodes = 0;
  let noPage = 0;
  for (const node of input.nodes) {
    const category = node.nodeTypeId ? categoryById.get(node.nodeTypeId) : undefined;
    const categoryName = packageCategoryName(category);
    if (!category || !categoryName) {
      const on = pageByKey.get(pageKey(node.floorId, node.pageIndex));
      const closet = on && isClosetName(node.title);
      if (closet) closets.push(closetOf(node, on));
      if (input.wholeCopy && on) plain.push({ node, page: on });
      else if (input.wholeCopy) noPage += 1;
      else if (!closet) plainNodes += 1;
      continue;
    }
    const page = pageByKey.get(pageKey(node.floorId, node.pageIndex));
    if (!page) {
      noPage += 1;
      continue;
    }
    eligible.push({
      node,
      page,
      pageOrderIndex: pageOrderById.get(page.pageId) ?? Number.MAX_SAFE_INTEGER,
      categoryName,
      categoryEntryId: text(category.libraryEntryId),
    });
  }
  const { names: suiteIdByNodeId, gone } = resolveUniqueSuiteIds(eligible, input);
  const media = mediaOf(input.media ?? [], suiteIdByNodeId);
  const mediaIdsByNodeId = new Map<string, string[]>();
  for (const entry of media) {
    const list = mediaIdsByNodeId.get(entry.nodeId);
    if (list) list.push(entry.mediaId);
    else mediaIdsByNodeId.set(entry.nodeId, [entry.mediaId]);
  }
  const items: KvjobItem[] = eligible.map((entry) =>
    itemOf(
      entry.node,
      entry.page,
      entry.categoryName,
      entry.categoryEntryId,
      suiteIdByNodeId.get(entry.node.id) ?? entry.node.id,
      mediaIdsByNodeId.get(entry.node.id) ?? [],
    ),
  );
  const address = text(input.walk.address);
  const walkNote = text(input.walk.note);
  const notes = (input.notes ?? []).map((note) => note.trim()).filter(Boolean);
  if (marks.covered) {
    notes.push(`${marks.covered} ${marks.covered === 1 ? "mark is" : "marks are"} under a redaction, so ${marks.covered === 1 ? "it is" : "they are"} left out.`);
  }
  const pkg: KvjobPackage = {
    format: KVJOB_FORMAT,
    version: KVJOB_VERSION,
    sourceApp: "walkthru",
    exportedAt: input.exportedAt,
    job: {
      suiteJobId: input.walk.id,
      name: text(input.walk.name) ?? "Walkthrough",
      ...(address ? { address } : {}),
      ...(walkNote ? { note: walkNote } : {}),
      ...(input.walk.copiedFrom ? { copiedFrom: input.walk.copiedFrom, ...(gone.length ? { gone } : {}) } : {}),
      source: { app: "walkthru", nativeId: input.walk.id },
    },
    pages,
    items,
    ...(closets.length ? { closets } : {}),
    ...(plain.length ? { plainNodes: plain.map(({ node, page }) => plainNodeOf(node, page, input.media ?? [])) } : {}),
    annotations: marks.kept,
    media: media.map(({ nodeId: _nodeId, ...entry }) => entry),
    ...(input.mediaLeftOut ? { mediaLeftOut: input.mediaLeftOut } : {}),
    ...(notes.length ? { notes } : {}),
  };
  return {
    package: pkg,
    library: walkPackageLibrary(items, input.categories),
    left: { plainNodes, noPage, covered: marks.covered },
    redactions: [...marks.boxes].map(([pageId, boxes]) => ({ pageId, boxes })),
  };
}

/**
 * Guarantees every item in one `.kvjob` export carries a distinct `suiteId`.
 * Normally each copied node already has its own `suite_device_id`, but pages
 * duplicated before that fix can still share one, and so do copies made with
 * copy and paste; keep the shared id on the original node (matching
 * `id === suiteDeviceId`, else the one made first, so a new copy never takes
 * it) and give colliding copies their own unique `node.id`. A duplicated
 * walk names each one as the first walk did (KAL-1055), so Survey and Plot
 * find the copies they already have. An original that stays behind (deleted,
 * or on a hidden page) keeps its name too: a copy that took it would land on
 * the original's Block in Plot.
 */
function resolveUniqueSuiteIds(
  entries: ReadonlyArray<{ node: WalkPackageNodeInput; pageOrderIndex: number }>,
  { nodes, goneNodes = [] }: Pick<WalkPackageInput, "nodes" | "goneNodes">,
): { names: Map<string, string>; gone: string[] } {
  type Named = { node: Pick<WalkPackageNodeInput, "id" | "suiteDeviceId" | "copiedFrom" | "createdAt"> & { pageIndex?: number; deletedAt?: string }; pageOrderIndex: number };
  const byRequested = new Map<string, Named[]>();
  const travels = new Set(entries.map(({ node }) => node.id));
  const behind = [...nodes.filter((node) => !travels.has(node.id)), ...goneNodes]
    .filter((node) => text(node.suiteDeviceId))
    .map((node) => ({ node, pageOrderIndex: Number.MAX_SAFE_INTEGER }));
  for (const entry of [...entries, ...behind]) {
    const requested = text(entry.node.suiteDeviceId) ?? entry.node.id;
    const list = byRequested.get(requested);
    if (list) list.push(entry);
    else byRequested.set(requested, [entry]);
  }

  const resolved = new Map<string, string>();
  const gone: string[] = [];
  for (const [requested, all] of byRequested) {
    // Cut and pasted, a device is a new node made after the old one went: it is still that device.
    const group = all.filter(({ node }) => !node.deletedAt
      || all.some((other) => !other.node.deletedAt && Date.parse(other.node.createdAt ?? "") <= Date.parse(node.deletedAt!)));
    const taken = new Set<string>();
    const firstId = new Map<string, string>();
    for (const { node } of group) {
      const first = text(node.copiedFrom);
      firstId.set(node.id, first && !taken.has(first) ? first : node.id);
      taken.add(firstId.get(node.id)!);
    }
    const sorted = [...group].sort((a, b) => {
      const aOwn = firstId.get(a.node.id) === requested ? 0 : 1;
      const bOwn = firstId.get(b.node.id) === requested ? 0 : 1;
      if (aOwn !== bOwn) return aOwn - bOwn;
      const aMade = a.node.createdAt ?? "";
      const bMade = b.node.createdAt ?? "";
      if (aMade && bMade && aMade !== bMade) return aMade < bMade ? -1 : 1;
      const aAdded = (a.node.pageIndex ?? 0) > 1_000_000 ? 1 : 0;
      const bAdded = (b.node.pageIndex ?? 0) > 1_000_000 ? 1 : 0;
      if (aAdded !== bAdded) return aAdded - bAdded;
      if (a.pageOrderIndex !== b.pageOrderIndex) return a.pageOrderIndex - b.pageOrderIndex;
      return firstId.get(a.node.id)!.localeCompare(firstId.get(b.node.id)!);
    });
    for (const [at, { node }] of sorted.entries()) {
      const name = at === 0 ? requested : firstId.get(node.id)!;
      if (travels.has(node.id)) resolved.set(node.id, name);
      else if (node.deletedAt) gone.push(name);
    }
  }
  return { names: resolved, gone };
}

function plainNodeOf(node: WalkPackageNodeInput, page: KvjobPage, all: readonly WalkPackageMediaInput[]): KvjobPlainNode {
  const { suiteId: _suiteId, library: _library, mediaIds: _mediaIds, ...rest } = itemOf(node, page, "", undefined, node.id, []);
  const media = mediaOf(all.filter(({ nodeId }) => nodeId === node.id), new Map([[node.id, node.id]])).map(({ nodeId: _nodeId, suiteId: _owner, ...entry }) => entry);
  return { ...rest, ...(media.length ? { media } : {}) };
}

/** The media of nodes that travel as items, each with its file in the package. */
function mediaOf(
  media: readonly WalkPackageMediaInput[],
  suiteIdByNodeId: ReadonlyMap<string, string>,
): Array<KvjobMedia & { nodeId: string }> {
  const out: Array<KvjobMedia & { nodeId: string }> = [];
  const seen = new Set<string>();
  const used = new Set(media.map(({ id }) => id));
  for (const entry of media) {
    const suiteId = suiteIdByNodeId.get(entry.nodeId);
    if (!suiteId || seen.has(entry.id)) continue;
    seen.add(entry.id);
    // One that came with a job goes back under the id it had there, so that app doesn't add it twice.
    const brought = broughtMediaId(entry.clientId);
    const mediaId = brought && !used.has(brought) ? brought : entry.id;
    used.add(mediaId);
    const extension = entry.fileExtension.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    out.push({
      nodeId: entry.nodeId,
      mediaId,
      kind: entry.kind,
      file: `media/${entry.id}.${extension}`,
      capturedAt: new Date(Number.isFinite(entry.capturedAtMs) ? entry.capturedAtMs : 0).toISOString(),
      suiteId,
      source: { app: "walkthru", nativeId: entry.id },
    });
  }
  return out;
}

function closetOf(node: WalkPackageNodeInput, page: KvjobPage): KvjobCloset {
  const location = text(node.location);
  return {
    closetId: node.id,
    name: node.title.trim(),
    pageId: page.pageId,
    position: { x: unit(node.xPct), y: unit(node.yPct) },
    ...(location ? { location } : {}),
  };
}

function itemOf(
  node: WalkPackageNodeInput,
  page: KvjobPage,
  categoryName: string,
  categoryEntryId: string | undefined,
  suiteId: string,
  mediaIds: readonly string[],
): KvjobItem {
  // The node's own place wins; its page gives the rest.
  const building = text(node.building) ?? page.building;
  const wing = text(node.wing) ?? page.wing;
  const floor = text(node.floorLabel) ?? page.floor;
  const location = text(node.location);
  const notes = (node.notes ?? []).map((note) => note.trim()).filter(Boolean);
  return {
    // The database sets the shared id the first time a node has a Category;
    // until then the node's own id is its shared id (SUITE-RULES).
    suiteId,
    tag: node.title.trim(),
    library: { ...(categoryEntryId ? { categoryEntryId } : {}), categoryName },
    pageId: page.pageId,
    position: { x: unit(node.xPct), y: unit(node.yPct) },
    ...(building ? { building } : {}),
    ...(wing ? { wing } : {}),
    ...(floor ? { floor } : {}),
    ...(location ? { location } : {}),
    mediaIds,
    ...(notes.length ? { notes } : {}),
    source: { app: "walkthru", nativeId: node.id, version: 1 },
  };
}

/** The Categories the items name. Walkthru has no Category Types yet. */
export function walkPackageLibrary(
  items: readonly KvjobItem[],
  categories: readonly WalkPackageCategoryInput[] = [],
): KvjobLibraryEntry[] {
  const out = new Map<string, KvjobLibraryEntry>();
  for (const item of items) {
    const entryId = item.library.categoryEntryId ?? `walkthru-category:${item.library.categoryName}`;
    if (!out.has(entryId)) {
      const { look } = categories.find((category) => packageCategoryName(category) === item.library.categoryName) ?? {};
      out.set(entryId, { entryId, kind: "category", name: item.library.categoryName, scope: "mine", ...(look ? { look } : {}) });
    }
  }
  return [...out.values()];
}

/** `<walk name>.kvjob`, safe as a file name on Windows and macOS. */
export function walkPackageFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are matched on purpose.
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  return `${safe || "Walkthrough"}.kvjob`;
}
