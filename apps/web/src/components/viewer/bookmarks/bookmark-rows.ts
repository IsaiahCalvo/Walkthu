import { normalizeBookmarkRecords } from "../floor-rail-bookmark-records";
import type { RailBookmark } from "../floor-rail-model";

/**
 * A bookmark this device keeps until the server has it. `edit`: the person
 * made or changed it, so it is written over what the server has. Without it
 * the row came from the file's own bookmarks, or from before bookmarks were
 * shared, and only goes up if nobody else has sent it. `own`: changed by a
 * person who may only look, so it never changes the list the others see.
 * `gone`: deleted here.
 */
export type KeptBookmark = RailBookmark & { edit?: true; own?: true; gone?: true };

const byPlace = (a: RailBookmark, b: RailBookmark) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function sameBookmark(a: KeptBookmark, b: KeptBookmark): boolean {
  return (
    a.name === b.name && a.type === b.type && a.parentId === b.parentId && a.order === b.order &&
    a.sheetKey === b.sheetKey && a.sheetNumber === b.sheetNumber && a.floorId === b.floorId &&
    a.pageIndex === b.pageIndex && Boolean(a.gone) === Boolean(b.gone)
  );
}

/** Rows safe to draw, in order. Their order numbers stay as saved, so one change is one row to send. */
export function soundBookmarks(rows: readonly RailBookmark[]): RailBookmark[] {
  const sorted = [...rows].sort(byPlace);
  return normalizeBookmarkRecords(sorted).map((row, index) => {
    const own = sorted[index]!;
    const sound = { ...row, order: own.order };
    return sound.id === own.id && sameBookmark(sound, own) ? own : sound;
  });
}

const placeOf = (row: RailBookmark) => (row.type === "folder" ? "" : (row.sheetKey ?? row.sheetNumber ?? ""));

/**
 * Two devices each took in the same file's bookmarks, before they were shared,
 * under ids of their own. Answers which kept rows the saved ones have already:
 * the kept id, and the saved id that stands for it.
 */
export function twinsOf(kept: readonly KeptBookmark[], saved: ReadonlyMap<string, RailBookmark>): Map<string, string> {
  const nameplate = (row: RailBookmark, parentId: string | null) =>
    JSON.stringify([row.type, row.name.toLowerCase(), placeOf(row), parentId]);
  const known = new Map<string, string>();
  for (const row of saved.values()) known.set(nameplate(row, row.parentId), row.id);
  const byId = new Map(kept.map((row) => [row.id, row]));
  const twins = new Map<string, string>();
  const settled = new Set<string>();
  const settle = (row: KeptBookmark, seen: ReadonlySet<string>) => {
    if (settled.has(row.id) || seen.has(row.id)) return;
    const parent = row.parentId ? byId.get(row.parentId) : undefined;
    if (parent) settle(parent, new Set([...seen, row.id]));
    settled.add(row.id);
    if (row.edit || saved.has(row.id)) return;
    const twin = known.get(nameplate(row, row.parentId && (twins.get(row.parentId) ?? row.parentId)));
    if (!twin) return;
    twins.set(row.id, twin);
    // One saved row stands for one kept row, so two alike both stay.
    known.delete(nameplate(row, saved.get(twin)!.parentId));
  };
  for (const row of kept) settle(row, new Set());
  return twins;
}

/** The bookmarks to show: the saved ones, with this device's own changes on top. */
export function joinBookmarks(saved: ReadonlyMap<string, RailBookmark>, kept: readonly KeptBookmark[]): RailBookmark[] {
  if (kept.length === 0) return soundBookmarks([...saved.values()]);
  const twins = twinsOf(kept, saved);
  const rows = new Map(saved);
  for (const row of kept) {
    if (twins.has(row.id) || (!row.edit && !row.own && saved.has(row.id))) continue;
    if (row.gone) {
      rows.delete(row.id);
      continue;
    }
    const parentId = row.parentId && (twins.get(row.parentId) ?? row.parentId);
    const shown: KeptBookmark = { ...row, parentId };
    delete shown.edit;
    delete shown.own;
    rows.set(row.id, shown);
  }
  return soundBookmarks([...rows.values()]);
}
