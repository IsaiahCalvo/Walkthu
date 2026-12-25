import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { spotForJobFile } from "./mark-page-turn";
import { counterPinColor } from "@/lib/counter-marks";

/**
 * A walk as the suite's job package (KAL-616): the `package.json` and
 * `library.json` of a `.kvjob` file Plot opens. The format is `kalvoe.job`
 * v1, the same one Plot writes (Plot `src/document/kvjob.ts`) and Survey reads
 * (Survey `src/suite/jobPackage.js`); field names follow theirs exactly.
 *
 * - Each page shown in the walk is one page of the package, in display order,
 *   each in its own file (`pages/<pageId>.pdf`, pageIndex 0).
 * - Each node WITH a Category is an item with its shared id, Tag (the node's
 *   name), Category and spot. A node with no Category stays in Walkthru.
 * - `position` is the node's own x/y: 0 to 1 from the page's top left, the
 *   page as drawn before any page turn (Walkthru's x_pct / y_pct).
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
  /** The file page's own /Rotate, without the walk's own turn. Absent is 0. */
  rotation?: number;
  /** The page's file in the package: "pdf", or an image kept as it is. */
  fileExtension: string;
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
  kind: "photo" | "video" | "audio";
  capturedAtMs: number;
  /** The file's ending in the package, such as "jpg" or "mp4". */
  fileExtension: string;
};

export type WalkPackageMark = {
  id: string;
  floor_id: string | null;
  page_index: number;
  stroke: CanonicalAnnotationStroke;
  created_at: string;
  deleted_at: string | null;
  author?: string;
};

type KvjobMarkup = {
  kind: "markup";
  id: string;
  pageId: string;
  shape: "line" | "arrow" | "polyline" | "polygon" | "pen" | "rectangle" | "ellipse" | "cloud" | "text" | "callout";
  points: { x: number; y: number }[];
  text?: string;
  color?: string;
  author?: string;
  createdAt: string;
};

export type WalkPackageInput = {
  /** note: the walk's own note from the Notes panel, as plain words (KAL-960). */
  walk: { id: string; name: string; address?: string | null; note?: string | null };
  /** Pages in display order, deleted pages left out. */
  pages: readonly WalkPackagePageInput[];
  marks?: readonly WalkPackageMark[];
  nodes: readonly WalkPackageNodeInput[];
  categories: readonly WalkPackageCategoryInput[];
  pageLocations?: readonly WalkPackagePageLocation[];
  /** Node photos, videos and recordings to carry, oldest first. */
  media?: readonly WalkPackageMediaInput[];
  /** Plain words about the file, such as a page that is a photo. */
  notes?: readonly string[];
  exportedAt: string;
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

export type KvjobMedia = {
  readonly mediaId: string;
  readonly kind: "photo" | "video" | "audio";
  readonly file: string;
  readonly capturedAt: string;
  /** The item it belongs to. */
  readonly suiteId: string;
  readonly source: Source;
};

export type KvjobLibraryEntry = {
  readonly entryId: string;
  readonly kind: "category" | "categoryType";
  readonly name: string;
  readonly parentEntryId?: string;
  readonly scope: "mine";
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
    readonly source: Source;
  };
  readonly pages: readonly KvjobPage[];
  readonly items: readonly KvjobItem[];
  readonly annotations: readonly KvjobMarkup[];
  readonly media: readonly KvjobMedia[];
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
      source: { app: "walkthru", nativeId: pageKey(page.floorId, page.pageIndex) },
    };
  });
}

function packageMarkup(mark: WalkPackageMark, pageId: string, rotation: number): KvjobMarkup | undefined {
  const stroke = mark.stroke;
  if (!stroke || !Array.isArray(stroke.points) || stroke.pageScale || stroke.image) return;
  let shape: KvjobMarkup["shape"] = "pen";
  let points = stroke.points;
  const words = stroke.text?.value?.trim();
  if (stroke.text) {
    if (!words) return;
    const origin = points[0];
    if (!origin) return;
    const leader = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[1] : undefined;
    if (stroke.text.kind === "callout" && leader && leader.length >= 2) {
      shape = "callout";
      points = [...leader.slice(0, 2), origin];
    } else {
      shape = "text";
      points = [origin];
    }
  } else if (stroke.shape) {
    const kind = stroke.shape.kind;
    shape = kind === "rect" ? "rectangle" : kind;
    if (stroke.lineStyle === "cloud") shape = "cloud";
  }
  if (points.length < (shape === "text" ? 1 : shape === "polygon" ? 3 : 2)) return;
  if (points.some((point) => !Number.isFinite(point?.xPct) || !Number.isFinite(point?.yPct))) return;
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  return {
    kind: "markup",
    id: mark.id,
    pageId,
    shape,
    points: points.map(({ xPct, yPct }) => spotForJobFile({ x: clamp(xPct), y: clamp(yPct) }, rotation)),
    text: words,
    color: stroke.counter ? counterPinColor(stroke) : stroke.color,
    author: mark.author,
    createdAt: mark.created_at,
  };
}

/** The package, its library and what it left out (plain nodes, nodes on deleted pages). */
export function buildWalkPackage(input: WalkPackageInput): {
  package: KvjobPackage;
  library: KvjobLibraryEntry[];
  left: { plainNodes: number; noPage: number };
} {
  const pages = pagesOf(input);
  const pageByKey = new Map(
    input.pages.map((page, position) => [pageKey(page.floorId, page.pageIndex), pages[position]!]),
  );
  const rotationByKey = new Map(input.pages.map((page) => [pageKey(page.floorId, page.pageIndex), page.rotation ?? 0]));
  const categoryById = new Map(input.categories.map((category) => [category.id, category]));
  const pageOrderById = new Map<string, number>(pages.map((page, index) => [page.pageId, index]));
  const eligible: Array<{
    node: WalkPackageNodeInput;
    page: KvjobPage;
    pageOrderIndex: number;
    categoryName: string;
    categoryEntryId: string | undefined;
  }> = [];
  let plainNodes = 0;
  let noPage = 0;
  for (const node of input.nodes) {
    const category = node.nodeTypeId ? categoryById.get(node.nodeTypeId) : undefined;
    const categoryName = packageCategoryName(category);
    if (!category || !categoryName) {
      plainNodes += 1;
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
  const suiteIdByNodeId = resolveUniqueSuiteIds(eligible);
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
      source: { app: "walkthru", nativeId: input.walk.id },
    },
    pages,
    items,
    annotations: (input.marks ?? []).flatMap((mark) => {
      if (mark.deleted_at || !mark.floor_id) return [];
      const key = pageKey(mark.floor_id, mark.page_index);
      const page = pageByKey.get(key);
      const annotation = page && packageMarkup(mark, page.pageId, rotationByKey.get(key) ?? 0);
      return annotation ? [annotation] : [];
    }),
    media: media.map(({ nodeId: _nodeId, ...entry }) => entry),
    ...(notes.length ? { notes } : {}),
  };
  return { package: pkg, library: walkPackageLibrary(items), left: { plainNodes, noPage } };
}

/**
 * Guarantees every item in one `.kvjob` export carries a distinct `suiteId`.
 * Normally each copied node already has its own `suite_device_id`, but pages
 * duplicated before that fix can still share one; keep the shared id on the
 * original node (matching `id === suiteDeviceId`, else the earliest non-added
 * page) and give colliding copies their own unique `node.id`.
 */
function resolveUniqueSuiteIds(
  entries: ReadonlyArray<{ node: WalkPackageNodeInput; pageOrderIndex: number }>,
): Map<string, string> {
  const byRequested = new Map<
    string,
    Array<{ node: WalkPackageNodeInput; pageOrderIndex: number }>
  >();
  for (const entry of entries) {
    const requested = text(entry.node.suiteDeviceId) ?? entry.node.id;
    const list = byRequested.get(requested);
    if (list) list.push(entry);
    else byRequested.set(requested, [entry]);
  }

  const resolved = new Map<string, string>();
  for (const [requested, group] of byRequested) {
    if (group.length === 1) {
      resolved.set(group[0]!.node.id, requested);
      continue;
    }
    const sorted = [...group].sort((a, b) => {
      const aOwn = a.node.id === requested ? 0 : 1;
      const bOwn = b.node.id === requested ? 0 : 1;
      if (aOwn !== bOwn) return aOwn - bOwn;
      const aAdded = a.node.pageIndex > 1_000_000 ? 1 : 0;
      const bAdded = b.node.pageIndex > 1_000_000 ? 1 : 0;
      if (aAdded !== bAdded) return aAdded - bAdded;
      if (a.pageOrderIndex !== b.pageOrderIndex) return a.pageOrderIndex - b.pageOrderIndex;
      return a.node.id.localeCompare(b.node.id);
    });
    resolved.set(sorted[0]!.node.id, requested);
    for (let i = 1; i < sorted.length; i += 1) {
      resolved.set(sorted[i]!.node.id, sorted[i]!.node.id);
    }
  }
  return resolved;
}

/** The media of nodes that travel as items, each with its file in the package. */
function mediaOf(
  media: readonly WalkPackageMediaInput[],
  suiteIdByNodeId: ReadonlyMap<string, string>,
): Array<KvjobMedia & { nodeId: string }> {
  const out: Array<KvjobMedia & { nodeId: string }> = [];
  const seen = new Set<string>();
  for (const entry of media) {
    const suiteId = suiteIdByNodeId.get(entry.nodeId);
    if (!suiteId || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const extension = entry.fileExtension.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    out.push({
      nodeId: entry.nodeId,
      mediaId: entry.id,
      kind: entry.kind,
      file: `media/${entry.id}.${extension}`,
      capturedAt: new Date(Number.isFinite(entry.capturedAtMs) ? entry.capturedAtMs : 0).toISOString(),
      suiteId,
      source: { app: "walkthru", nativeId: entry.id },
    });
  }
  return out;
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
export function walkPackageLibrary(items: readonly KvjobItem[]): KvjobLibraryEntry[] {
  const out = new Map<string, KvjobLibraryEntry>();
  for (const item of items) {
    const entryId = item.library.categoryEntryId ?? `walkthru-category:${item.library.categoryName}`;
    if (!out.has(entryId)) {
      out.set(entryId, { entryId, kind: "category", name: item.library.categoryName, scope: "mine" });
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
