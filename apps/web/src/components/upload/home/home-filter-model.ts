import type { HomeView } from "./home-views";
import type { Walkthrough } from "./home-types";
import { hasLabel } from "./home-labels";

/**
 * Home's Filter (KAL-907 round 4), the same in Survey, Walkthru and Plot:
 * Show (the rail's All files / Shared by me / Shared with me), Project,
 * Labels and Edited. Walkthru has no review status and no sheet details.
 */
export type EditedWithin = "any" | "today" | "7d" | "30d";

export type HomeFilter = {
  /** Project ids, any of; NO_PROJECT for a file in none. */
  projects: readonly string[];
  /** Labels, any of (any case). */
  labels: readonly string[];
  edited: EditedWithin;
};

export const NO_PROJECT = "__none__";

export const EMPTY_HOME_FILTER: HomeFilter = Object.freeze({ projects: [], labels: [], edited: "any" }) as HomeFilter;

export const EDITED_CHOICES: ReadonlyArray<[EditedWithin, string]> = [
  ["any", "Any time"],
  ["today", "Today"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
];

/** How many filters are on: the Filter button's pill. Show counts when it
 * isn't All files. */
export function homeFilterCount(filter: HomeFilter, view: HomeView = "all"): number {
  return (view === "all" ? 0 : 1) + filter.projects.length + filter.labels.length + (filter.edited === "any" ? 0 : 1);
}

export function homeFilterIsEmpty(filter: HomeFilter, view: HomeView = "all"): boolean {
  return homeFilterCount(filter, view) === 0;
}

/** The start of the window Edited keeps, or null for Any time. Today starts
 * at this device's midnight. */
export function editedSince(edited: EditedWithin, now = Date.now()): number | null {
  if (edited === "any") return null;
  if (edited === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }
  const days = edited === "7d" ? 7 : 30;
  return now - days * 24 * 60 * 60 * 1000;
}

function projectIdsOf(w: Pick<Walkthrough, "project" | "project_ids">): string[] {
  if (w.project_ids?.length) return w.project_ids;
  return w.project?.id ? [w.project.id] : [];
}

export function passesHomeFilter(
  w: Pick<Walkthrough, "id" | "updated_at" | "project" | "project_ids">,
  filter: HomeFilter,
  labels: readonly string[] | undefined,
  now = Date.now(),
): boolean {
  if (filter.projects.length) {
    const ids = projectIdsOf(w);
    const inPicked = ids.some((id) => filter.projects.includes(id)) || (ids.length === 0 && filter.projects.includes(NO_PROJECT));
    if (!inPicked) return false;
  }
  if (filter.labels.length && !filter.labels.some((label) => hasLabel(labels, label))) return false;
  const since = editedSince(filter.edited, now);
  if (since !== null) {
    const at = Date.parse(w.updated_at);
    if (!Number.isFinite(at) || at < since) return false;
  }
  return true;
}

/** The projects Filter offers: every project a listed file is in, a to z,
 * and whether any listed file is in none. */
export function homeFilterProjects(rows: readonly Pick<Walkthrough, "project" | "project_ids">[]): {
  projects: Array<{ id: string; name: string }>;
  hasNone: boolean;
} {
  const names = new Map<string, string>();
  let hasNone = false;
  for (const row of rows) {
    if (row.project?.id) names.set(row.project.id, row.project.name);
    if (!projectIdsOf(row).length) hasNone = true;
  }
  const projects = [...names].map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
  return { projects, hasNone };
}

/** One label picked from the rail: that label alone, or none again when it
 * was already the only one. */
export function pickRailLabel(filter: HomeFilter, label: string): HomeFilter {
  const only = filter.labels.length === 1 && filter.labels[0].toLowerCase() === label.toLowerCase();
  return { ...filter, labels: only ? [] : [label] };
}

/** The label the rail shows as picked: the one label Filter keeps. */
export function railLabel(filter: HomeFilter): string | null {
  return filter.labels.length === 1 ? filter.labels[0] : null;
}

export function toggleIn<T>(list: readonly T[], item: T, same: (a: T, b: T) => boolean = Object.is): T[] {
  return list.some((x) => same(x, item)) ? list.filter((x) => !same(x, item)) : [...list, item];
}
