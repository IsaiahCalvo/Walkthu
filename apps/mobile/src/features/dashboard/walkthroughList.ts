import type { LocalWalkthrough } from "@/storage/localDatabase";

export type WalkthroughSort = "edited" | "name";

export function filterWalkthroughs(
  walkthroughs: readonly LocalWalkthrough[],
  search: string,
  sort: WalkthroughSort,
  status: string | null = null,
): LocalWalkthrough[] {
  const needle = search.trim().toLowerCase();
  const matched = walkthroughs.filter(
    (w) =>
      (status === null || w.status === status) &&
      (!needle || `${w.name} ${w.address ?? ""}`.toLowerCase().includes(needle)),
  );
  return matched.sort((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })
      : b.updated_at.localeCompare(a.updated_at),
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Nov 16, 2026", the same short date Survey's lists show. */
export function formatEdited(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** The walkthrough's page on the web app, for "Copy link". */
export function walkthroughWebLink(appUrl: string, walkthroughId: string) {
  return `${appUrl.replace(/\/+$/, "")}/walkthroughs/${encodeURIComponent(walkthroughId)}`;
}

const STATUS_WORDS: Record<string, string> = {
  draft: "Draft",
  "field-ready": "Ready for the field",
  capturing: "Capturing",
  review: "In review",
};

/**
 * One filter chip per status the list holds, in the order a walk moves
 * through them, as Survey's list has a chip per document status.
 */
export function walkthroughStatusChips(walkthroughs: readonly LocalWalkthrough[]) {
  const counts = new Map<string, number>();
  for (const w of walkthroughs) counts.set(w.status, (counts.get(w.status) ?? 0) + 1);
  const order = Object.keys(STATUS_WORDS);
  const rank = (status: string) => (order.includes(status) ? order.indexOf(status) : order.length);
  return [...counts.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([status, count]) => ({ status, label: walkthroughStatusLabel(status), count }));
}

/** A walkthrough's status in plain words, never the stored code. */
export function walkthroughStatusLabel(status: string) {
  return STATUS_WORDS[status] ?? (status ? status.charAt(0).toUpperCase() + status.slice(1).replace(/[-_]+/g, " ") : "");
}
