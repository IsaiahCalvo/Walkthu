import type { LocalWalkthrough } from "@/storage/localDatabase";

export type WalkthroughSort = "edited" | "name";

export function filterWalkthroughs(
  walkthroughs: readonly LocalWalkthrough[],
  search: string,
  sort: WalkthroughSort,
): LocalWalkthrough[] {
  const needle = search.trim().toLowerCase();
  const matched = needle
    ? walkthroughs.filter((w) => `${w.name} ${w.address ?? ""}`.toLowerCase().includes(needle))
    : [...walkthroughs];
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

/** A walkthrough's status in plain words, never the stored code. */
export function walkthroughStatusLabel(status: string) {
  return STATUS_WORDS[status] ?? (status ? status.charAt(0).toUpperCase() + status.slice(1).replace(/[-_]+/g, " ") : "");
}
