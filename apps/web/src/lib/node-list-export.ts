import type {
  AudioRangeRecord,
  MediaRecord,
  NoteRecord,
  TranscriptCueRecord,
  WalkthroughDetails,
} from "@/lib/walkthrough-read-model/types";
import { pageOrderKey, type PageOrderReference } from "@/lib/page-order";
import { planDisplayName } from "@/lib/plan-display-name";

/**
 * The node list a design engineer takes into Plot: one row per node with
 * where it is, its Category, the salesperson's notes, how much media it
 * holds, and what was said while it was being recorded. Survey's Excel
 * export is the model; this is one-way, a file to read, not a sync.
 */

export const NODE_LIST_COLUMNS = [
  "Node",
  // The suite word (docs/suite/SUITE-RULES.md); Walkthru's old name was "Node type".
  "Category",
  "Plan",
  "Page",
  // Suite fields (KAL-587).
  "Building",
  "Wing",
  "Floor",
  "Location",
  "X (%)",
  "Y (%)",
  "Notes",
  "Photos",
  "Videos",
  "Audio clips",
  "Talked about at",
  "What was said",
  "Updated",
] as const;

const MAX_CELL_CHARS = 4_000;

export type NodeListInput = Pick<
  WalkthroughDetails,
  "floors" | "nodes" | "nodeTypes" | "nodeMedia" | "nodeAudio" | "nodeNotes" | "audioRanges"
> & {
  /** The walk's page list (#690): rows on deleted pages are left out, and Page is the page's spot. */
  pageOrder?: readonly PageOrderReference[];
  /** Current walkthrough name; used for the Plan column on single-plan walks after rename (#376). */
  walkthroughName?: string;
  transcriptCues: Pick<TranscriptCueRecord, "start_ms" | "end_ms" | "text">[];
  /** Whose clock Updated is told in; UTC, and marked so, when it is not known. */
  timeZone?: string | null;
};

type NoteNode = { type?: unknown; text?: unknown; attrs?: Record<string, unknown> | null; content?: unknown };

const ROMAN: [number, string][] = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
  [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

/** An item's number as its list shows it: 1, a, A, i or I. */
function listNumber(value: number, style: string): string {
  let text = String(value);
  if (/roman/.test(style)) {
    text = "";
    for (const [amount, letters] of ROMAN) for (; value >= amount; value -= amount) text += letters;
  } else if (/alpha|latin/.test(style)) {
    text = "";
    for (; value > 0; value = Math.floor((value - 1) / 26)) text = String.fromCharCode(97 + ((value - 1) % 26)) + text;
  }
  return /^upper/.test(style) ? text.toUpperCase() : text;
}

/** A note's words, a line for each line on screen, lists with their marks. */
function noteLines(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const { type, text, attrs, content } = node as NoteNode;
  if (typeof text === "string") return text;
  if (type === "hardBreak") return "\n";
  if (type === "youtube") return typeof attrs?.src === "string" ? attrs.src : "";
  const children: NoteNode[] = Array.isArray(content) ? content : [];
  if (type === "paragraph" || type === "heading" || type === "codeBlock") return children.map(noteLines).join("");
  if (type === "tableRow") {
    const cells = children.map((cell) => noteLines(cell).replace(/\n+/g, " ").trim());
    return cells.some(Boolean) ? cells.join(" | ") : "";
  }
  const mark = (item: NoteNode, index: number) => {
    if (type === "bulletList") return attrs?.listStyle === "dash" ? "\u2013 " : "\u2022 ";
    if (type === "taskList") return item.attrs?.checked ? "[x] " : "[ ] ";
    if (type !== "orderedList") return "";
    const start = typeof attrs?.start === "number" ? attrs.start : 1;
    return `${listNumber(start + index, String(attrs?.listStyle ?? ""))}. `;
  };
  return children
    .map((child, index) => {
      const words = noteLines(child);
      const lead = mark(child, index);
      return words && lead ? lead + words.replace(/\n/g, "\n   ") : words;
    })
    .filter(Boolean)
    .join("\n");
}

/** Notes are stored as TipTap JSON; older rows may be plain text. */
export function noteToPlainText(note: Pick<NoteRecord, "text"> | undefined) {
  const raw = note?.text?.trim();
  if (!raw) return "";
  if (!raw.startsWith("{")) return raw;
  try {
    return noteLines(JSON.parse(raw)).replace(/\n{3,}/g, "\n\n").trim();
  } catch {
    return raw;
  }
}

export function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function rangeEnd(range: AudioRangeRecord) {
  if (range.end_ms !== null) return range.end_ms;
  if (range.duration_ms !== null) return range.start_ms + range.duration_ms;
  return range.start_ms;
}

function countKinds(media: MediaRecord[] | undefined) {
  let photos = 0;
  let videos = 0;
  for (const item of media ?? []) {
    if (item.kind === "photo") photos += 1;
    else if (item.kind === "video") videos += 1;
  }
  return { photos, videos };
}

function clip(text: string) {
  return text.length > MAX_CELL_CHARS ? `${text.slice(0, MAX_CELL_CHARS - 1)}…` : text;
}

/**
 * Each page's number as the Pages panel shows it, by page key: its spot among
 * its plan's pages that are not deleted, or null for a deleted page (#690). A
 * saved list names every page, so the spot is exact. Entries for an older
 * file of a plan no longer apply, and a page the list does not name keeps its
 * file number.
 */
export function nodeListPageNumbers(
  floors: readonly Pick<NodeListInput["floors"][number], "id" | "active_asset_id">[],
  pageOrder: readonly PageOrderReference[] = [],
) {
  const activeAsset = new Map(floors.map((floor) => [floor.id.toLowerCase(), floor.active_asset_id?.toLowerCase()]));
  const shown = new Map<string, number>();
  const numbers = new Map<string, number | null>();
  for (const page of pageOrder) {
    const floorId = page.floorId.toLowerCase();
    const assetId = activeAsset.get(floorId);
    if (!assetId || page.assetId.toLowerCase() !== assetId) continue;
    const key = pageOrderKey({ floorId, pageIndex: page.pageIndex });
    if (numbers.has(key)) continue;
    if (page.hidden) {
      numbers.set(key, null);
      continue;
    }
    const spot = (shown.get(floorId) ?? 0) + 1;
    shown.set(floorId, spot);
    numbers.set(key, spot);
  }
  return numbers;
}

// "Node 2" before "Node 10", and C-1-02 before C-1-10.
const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** 2026-12-24 02:37: reads at a glance, sorts, and Excel takes it as a date. */
export function readableTime(iso: string, timeZone?: string | null) {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) return "";
  const written = (zone: string) =>
    new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: zone }).format(time);
  try {
    if (timeZone) return written(timeZone);
  } catch {
    // Not a time zone.
  }
  return `${written("UTC")} UTC`;
}

export function buildNodeListRows(
  input: NodeListInput,
  mapRow: (node: NodeListInput["nodes"][number], row: string[], index: number) => string[] = (_, row) => row,
): string[][] {
  const floorOrder = new Map(
    [...input.floors]
      .sort((a, b) => a.level_index - b.level_index)
      .map((floor, index) => [floor.id, { index, name: planDisplayName(input.walkthroughName, input.floors, floor) }]),
  );
  const typeNames = new Map(input.nodeTypes.map((type) => [type.id, type.name]));
  const rangesByNode = new Map<string, AudioRangeRecord[]>();
  for (const range of input.audioRanges) {
    const list = rangesByNode.get(range.node_id) ?? [];
    list.push(range);
    rangesByNode.set(range.node_id, list);
  }
  const cues = [...input.transcriptCues].sort((a, b) => a.start_ms - b.start_ms);
  const pageNumbers = nodeListPageNumbers(input.floors, input.pageOrder);

  const nodes = input.nodes
    .map((node, order) => {
      const listed = pageNumbers.get(
        pageOrderKey({ floorId: node.floor_id.toLowerCase(), pageIndex: node.pageIndex }),
      );
      return { node, order, page: listed === undefined ? node.pageIndex + 1 : listed };
    })
    .filter((entry): entry is typeof entry & { page: number } => entry.page !== null)
    .sort((a, b) => {
      const floorA = floorOrder.get(a.node.floor_id)?.index ?? Number.MAX_SAFE_INTEGER;
      const floorB = floorOrder.get(b.node.floor_id)?.index ?? Number.MAX_SAFE_INTEGER;
      return (
        floorA - floorB ||
        a.page - b.page ||
        byName.compare(a.node.title, b.node.title) ||
        a.order - b.order
      );
    });

  return nodes.map(({ node, page }, index) => {
    const ranges = [...(rangesByNode.get(node.id) ?? [])].sort(
      (a, b) => a.start_ms - b.start_ms,
    );
    const said = cues
      .filter((cue) =>
        ranges.some((range) => cue.end_ms > range.start_ms && cue.start_ms < rangeEnd(range)),
      )
      .map((cue) => cue.text.trim())
      .filter(Boolean)
      .join(" ");
    const { photos, videos } = countKinds(input.nodeMedia[node.id]);
    return mapRow(node, [
      node.title,
      (node.nodeTypeId && typeNames.get(node.nodeTypeId)) || "",
      floorOrder.get(node.floor_id)?.name ?? "",
      String(page),
      node.building ?? "",
      node.wing ?? "",
      node.floorLabel ?? "",
      node.location ?? "",
      (node.xPct * 100).toFixed(1),
      (node.yPct * 100).toFixed(1),
      clip(noteToPlainText(input.nodeNotes[node.id])),
      String(photos),
      String(videos),
      String(input.nodeAudio[node.id]?.length ?? 0),
      ranges
        .map((range) => `${formatClock(range.start_ms)}–${formatClock(rangeEnd(range))}`)
        .join("; "),
      clip(said),
      readableTime(node.updated_at, input.timeZone),
    ], index);
  });
}

/** Spreadsheet apps run cells that start with these as formulas. */
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function csvCell(value: string) {
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildNodeListCsv(input: NodeListInput) {
  const lines = [NODE_LIST_COLUMNS as readonly string[], ...buildNodeListRows(input)].map(
    (row) => row.map(csvCell).join(","),
  );
  // The byte-order mark makes Excel read the file as UTF-8.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function nodeListFileName(walkthroughName: string) {
  // eslint-disable-next-line no-control-regex -- control characters are matched on purpose.
  const base = walkthroughName.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim() || "Walkthrough";
  return `${base.slice(0, 120)} - nodes.csv`;
}
