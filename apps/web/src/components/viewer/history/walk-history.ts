import type { SheetEntry } from "../floor-rail-model";

// A walk's History, as the database writes it down (Survey repo:
// supabase/migrations/20261224100000_walkthru_kal_999_history_writer.sql),
// put into the shape Survey's history feed reads (KAL-999).

export const HISTORY_COLUMNS =
  "id, actor_id, actor_name, direction, floor_id, page_index, scopes, action_type, annotation_type, item_count, mark_ids, detail, label, occurred_at";
/** Before the database has the new columns, the older lines still show. */
export const HISTORY_COLUMNS_BEFORE = HISTORY_COLUMNS.replace(", detail, label", "");

export type WalkHistoryRow = {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  direction: "commit" | "undo" | "redo";
  floor_id: string | null;
  page_index: number | null;
  scopes: unknown;
  action_type: "create" | "edit" | "delete" | "restore";
  annotation_type: string | null;
  item_count: number;
  mark_ids: string[] | null;
  detail?: string | null;
  label?: string | null;
  occurred_at: string;
};

type ItemWords = { one: string; many: string; glyph: string };

/** One line's data, as Survey's historyFeed.js takes it. */
export type FeedRow = {
  id: string;
  user_id: string | null;
  event_type: string;
  annotation_id: string | null;
  page_number: number | null;
  occurred_at: string;
  payload: Record<string, unknown>;
  walk: WalkHistoryRow;
};

const ON_A_NODE: Record<string, ItemWords> = {
  note: { one: "a note", many: "notes", glyph: "stickyNote" },
  photo: { one: "a photo", many: "photos", glyph: "camera" },
  video: { one: "a video", many: "videos", glyph: "play" },
  audio: { one: "an audio recording", many: "audio recordings", glyph: "mic" },
};
const OTHER_WORDS: Record<string, ItemWords> = {
  measure: { one: "a measurement", many: "measurements", glyph: "tapeMeasure" },
  page: { one: "a page", many: "pages", glyph: "duplicate" },
};

function itemWords(type: string | null, label: string | null | undefined): ItemWords | undefined {
  if (!type) return undefined;
  const name = label?.trim();
  if (type === "node") {
    return { one: name ? `Node “${name}”` : "a Node", many: "Nodes", glyph: "node" };
  }
  const media = ON_A_NODE[type];
  if (media) return name ? { ...media, one: `${media.one} on “${name}”` } : media;
  return OTHER_WORDS[type];
}

// An undo's own row says what it did to the mark; the feed wants the step it
// took back ("undid adding a rectangle").
const STEP_UNDONE = { create: "delete", delete: "create", restore: "delete", edit: "edit" } as const;

export function toFeedRow(row: WalkHistoryRow, pageNumbers: ReadonlyMap<string, number>): FeedRow {
  const marks = Array.isArray(row.mark_ids) ? row.mark_ids : [];
  const step = row.direction === "undo" ? STEP_UNDONE[row.action_type] : row.action_type;
  const actionType =
    row.annotation_type === "pageScale" ? "page scale" : step === "edit" ? row.detail ?? "edit" : step;
  return {
    id: row.id,
    user_id: row.actor_id,
    event_type: row.direction === "commit" ? "walk_changed" : `walk_${row.direction}_applied`,
    annotation_id: marks.length === 1 ? marks[0]! : null,
    page_number:
      row.page_index === null ? null : pageNumbers.get(`${row.floor_id ?? "all"}:${row.page_index}`) ?? null,
    occurred_at: row.occurred_at,
    payload: {
      actorName: row.actor_name ?? undefined,
      actionType,
      restoredFromHistory: step === "restore",
      annotationType: row.annotation_type ?? undefined,
      itemWords: itemWords(row.annotation_type, row.label),
      itemCount: row.item_count,
      annotationIds: marks,
    },
    walk: row,
  };
}

export function historyPageNumbers(entries: readonly SheetEntry[]): Map<string, number> {
  return new Map(entries.map((entry) => [entry.key, entry.sheetNumber]));
}

/** Rows shown and rows just read, each once, newest first. */
export function mergeHistoryRows(shown: readonly WalkHistoryRow[], read: readonly WalkHistoryRow[]): WalkHistoryRow[] {
  const byId = new Map(shown.map((row) => [row.id, row]));
  for (const row of read) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
}

/** For each mark or Node, whether the newest line about its life took it away. */
export function newestLifeLines(rows: readonly WalkHistoryRow[]): Map<string, WalkHistoryRow> {
  const newest = new Map<string, WalkHistoryRow>();
  for (const row of rows) {
    if (row.action_type === "edit") continue;
    for (const id of row.mark_ids ?? []) if (!newest.has(id)) newest.set(id, row);
  }
  return newest;
}

/** The Node a line is about, itself or the one its photo or note is on. */
export function nodeIdOf(row: WalkHistoryRow): string | null {
  if (row.annotation_type === "node") return row.mark_ids?.[0] ?? null;
  const scope = Array.isArray(row.scopes) ? (row.scopes[0] as { nodeId?: unknown } | undefined) : undefined;
  return typeof scope?.nodeId === "string" ? scope.nodeId : null;
}
