// Home's list rules on the phone, copied from Survey's (src/home/homeLibrary.js
// and DocumentsLedger.jsx) and Walkthru web's round 4 (home-labels.ts,
// home-sort.ts, home-formatters.ts), so the three apps' phone Homes sort,
// search, label and describe a document the same way (KAL-907 round 5).
// Pure helpers only: no React Native, so the tests read them directly.
import type { LocalWalkthrough } from "@/storage/localDatabase";
import { formatEdited } from "./walkthroughList";

export type HomeSortKey = "name" | "project" | "opened" | "created" | "edited" | "pages" | "size";
export type SortDir = "asc" | "desc";
export type HomeSort = { key: HomeSortKey; dir: SortDir };

/** Survey's HOME_SORTS: the same seven keys, words and order. Pages is a
 * walkthrough's plan pages. */
export const HOME_SORTS: ReadonlyArray<readonly [HomeSortKey, string]> = [
  ["name", "File"],
  ["project", "Project"],
  ["opened", "Last opened"],
  ["created", "Created"],
  ["edited", "Last edited"],
  ["pages", "Pages"],
  ["size", "Size"],
];

export const DEFAULT_SORT: HomeSort = { key: "edited", dir: "desc" };

export function sortLabel(key: HomeSortKey): string {
  return HOME_SORTS.find(([k]) => k === key)?.[1] ?? "Sort";
}

/** A key's first pick: newest or biggest first for dates and numbers, a to z
 * for words (Survey's firstSortDir). */
export function firstSortDir(key: HomeSortKey): SortDir {
  return key === "name" || key === "project" ? "asc" : "desc";
}

/** Picking the sort that is on turns it round; another sort starts its own way. */
export function nextSort(current: HomeSort, key: HomeSortKey): HomeSort {
  return current.key === key
    ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
    : { key, dir: firstSortDir(key) };
}

/** Survey's list sizes (LIST_DENSITIES), same words and order. */
export const LIST_SIZES = [
  ["large", "Large list"],
  ["medium", "Medium list"],
  ["compact", "Compact list"],
  ["tiles", "Tiles"],
] as const;
export type ListSize = (typeof LIST_SIZES)[number][0];
export function isListSize(value: unknown): value is ListSize {
  return LIST_SIZES.some(([key]) => key === value);
}

/** Survey's Home views (HOME_VIEWS), shown first in the phone's Show / Sort menu. */
export const HOME_VIEWS = [
  ["all", "All files"],
  ["sent", "Shared by me"],
  ["received", "Shared with me"],
] as const;
export type HomeView = (typeof HOME_VIEWS)[number][0];

/** Everything Home shows beside a document's own row, each read on its own
 * and empty when it couldn't be read (homeExtras.ts). */
export type HomeExtras = {
  labels: ReadonlyMap<string, readonly string[]>;
  openedAt: ReadonlyMap<string, string>;
  createdAt: ReadonlyMap<string, string>;
  projects: ReadonlyMap<string, { id: string; name: string }>;
  pages: ReadonlyMap<string, number>;
  sizes: ReadonlyMap<string, number>;
};

export const NO_EXTRAS: HomeExtras = {
  labels: new Map(), openedAt: new Map(), createdAt: new Map(), projects: new Map(), pages: new Map(), sizes: new Map(),
};

export type HomeRow = {
  doc: LocalWalkthrough;
  labels: readonly string[];
  project: { id: string; name: string } | null;
  openedMs: number;
  createdMs: number;
  editedMs: number;
  pages: number | null;
  sizeBytes: number | null;
};

function ms(iso: string | null | undefined): number {
  const t = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(t) ? 0 : t;
}

export function homeRows(docs: readonly LocalWalkthrough[], extras: HomeExtras): HomeRow[] {
  return docs.map((doc) => ({
    doc,
    labels: extras.labels.get(doc.id) ?? [],
    project: extras.projects.get(doc.id) ?? null,
    openedMs: ms(extras.openedAt.get(doc.id)),
    createdMs: ms(extras.createdAt.get(doc.id)),
    editedMs: ms(doc.updated_at),
    pages: extras.pages.get(doc.id) ?? null,
    sizeBytes: extras.sizes.get(doc.id) ?? null,
  }));
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

/**
 * Survey's sortHomeRows: a document with no date, size, page count or
 * project goes after the rest whichever way; ties go by name.
 */
export function sortHomeRows(rows: readonly HomeRow[], sort: HomeSort): HomeRow[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  const num = (pick: (row: HomeRow) => number | null) => (a: HomeRow, b: HomeRow) => {
    const x = pick(a) || 0;
    const y = pick(b) || 0;
    if (!x && !y) return byName(a.doc.name, b.doc.name);
    if (!x) return 1;
    if (!y) return -1;
    return sign * (x - y) || byName(a.doc.name, b.doc.name);
  };
  const compare: Record<HomeSortKey, (a: HomeRow, b: HomeRow) => number> = {
    name: (a, b) => sign * byName(a.doc.name, b.doc.name),
    project: (a, b) => {
      if (!a.project !== !b.project) return a.project ? -1 : 1;
      return sign * byName(a.project?.name ?? "", b.project?.name ?? "") || byName(a.doc.name, b.doc.name);
    },
    opened: num((row) => row.openedMs),
    created: num((row) => row.createdMs),
    edited: num((row) => row.editedMs),
    pages: num((row) => row.pages),
    size: num((row) => row.sizeBytes),
  };
  return [...rows].sort(compare[sort.key]);
}

/** Survey's search: the name (Walkthru also the address), or any label. */
export function matchesHomeSearch(row: HomeRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (`${row.doc.name} ${row.doc.address ?? ""}`.toLowerCase().includes(q)) return true;
  return row.labels.some((label) => label.toLowerCase().includes(q));
}

/** Survey's relativeTime: "Just now", "3 mins ago", "2 hours ago",
 * "Yesterday", "4 days ago", then the date. Empty when unknown. */
export function relativeTime(at: number, now = Date.now()): string {
  if (!at) return "";
  const diff = Math.max(0, now - at);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min${min === 1 ? "" : "s"} ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return formatEdited(new Date(at).toISOString());
}

/** Survey's Size: "812 B", "3.1 KB", "1.20 MB", "1.05 GB", in thousands. */
export function fmtSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "";
  const n = Number(bytes) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

/**
 * Survey's phone card meta line (DocumentsLedger mobileDocMeta): project ·
 * "Opened 3 mins ago" or "Created …" when that is the sort, else the last
 * edited date · size. "No details" when there is nothing to say.
 */
export function rowMeta(row: HomeRow, sortKey: HomeSortKey, now = Date.now()): string {
  const when = sortKey === "opened" && row.openedMs ? `Opened ${relativeTime(row.openedMs, now).toLowerCase()}`
    : sortKey === "created" && row.createdMs ? `Created ${relativeTime(row.createdMs, now).toLowerCase()}`
      : formatEdited(row.doc.updated_at);
  return [row.project?.name, when, fmtSize(row.sizeBytes)].filter(Boolean).join(" · ") || "No details";
}

// Labels (Survey's tags, Walkthru web's home-labels.ts).
export const LABEL_MAX_LENGTH = 40;

/** "Separate labels with commas": spaces round each go, empty pieces and
 * repeats (any case) go, a label over 40 letters is cut, case is kept. */
export function parseLabelInput(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const piece of String(text || "").split(",")) {
    const label = piece.replace(/\s+/g, " ").trim().slice(0, LABEL_MAX_LENGTH).trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

export function hasLabel(labels: readonly string[] | undefined, label: string): boolean {
  const key = String(label || "").toLowerCase();
  return (labels ?? []).some((item) => item.toLowerCase() === key);
}

/** Each label once with how many of these documents carry it, a to z. */
export function labelCounts(
  labelsByDoc: ReadonlyMap<string, readonly string[]>,
  docIds: Iterable<string>,
): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  for (const id of docIds) {
    for (const label of labelsByDoc.get(id) ?? []) {
      const key = label.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!names.has(key)) names.set(key, label);
    }
  }
  return [...counts.keys()]
    .map((key) => ({ label: names.get(key) as string, count: counts.get(key) as number }))
    .sort((a, b) => byName(a.label, b.label));
}

/** Every label you have used, a to z: the labels popover's chips. */
export function allLabels(labelsByDoc: ReadonlyMap<string, readonly string[]>): string[] {
  return labelCounts(labelsByDoc, labelsByDoc.keys()).map((row) => row.label);
}

export function sortedLabels(list: readonly string[]): string[] {
  return [...list].sort(byName);
}

// The phone's Project and Edited filters (audit decision 13), Survey's
// desktop Filter rules (homeLibrary.js EDITED_RANGES, passesProjectFilter).
export const EDITED_RANGES = [
  ["any", "Any time"],
  ["today", "Today"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
] as const;
export type EditedRange = (typeof EDITED_RANGES)[number][0];

/** Today starts at the device's midnight. */
export function editedSince(range: EditedRange, now = Date.now()): number {
  if (range === "today") {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  if (range === "7d") return now - 7 * 86400000;
  if (range === "30d") return now - 30 * 86400000;
  return 0;
}

export function passesEditedRange(editedMs: number, range: EditedRange, now = Date.now()): boolean {
  const since = editedSince(range, now);
  return !since || (Number(editedMs) || 0) >= since;
}

/** Files in no project ("Not in a project"). */
export const NO_PROJECT = "__none__";

export function passesProjectFilter(projectId: string | null | undefined, picked: readonly string[]): boolean {
  if (!picked.length) return true;
  return picked.includes(projectId ? projectId : NO_PROJECT);
}

/** Each project the listed documents sit in, with how many, a to z; then
 * "Not in a project" when some sit in none. */
export function projectCounts(rows: readonly HomeRow[]): Array<{ key: string; name: string; count: number }> {
  const counts = new Map<string, { key: string; name: string; count: number }>();
  let loose = 0;
  for (const row of rows) {
    if (!row.project) { loose += 1; continue; }
    const hit = counts.get(row.project.id) ?? { key: row.project.id, name: row.project.name, count: 0 };
    hit.count += 1;
    counts.set(row.project.id, hit);
  }
  const list = [...counts.values()].sort((a, b) => byName(a.name, b.name));
  return loose && list.length ? [...list, { key: NO_PROJECT, name: "Not in a project", count: loose }] : list;
}

export function toggleInList(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}
