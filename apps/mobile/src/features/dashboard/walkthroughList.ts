import type { LocalWalkthrough } from "@/storage/localDatabase";

export const sortLabels = {
  edited: "Newest first", oldest: "Oldest first", name: "Name A–Z", reverseName: "Name Z–A",
};
export type WalkthroughSort = keyof typeof sortLabels;

export function documentsForView(walks: readonly LocalWalkthrough[], userId: string, archive: boolean) {
  if (!archive) return walks.filter((walk) => !walk.archived_at);
  return walks.filter((walk) => walk.archived_at && walk.owner_id === userId)
    .sort((a, b) => Date.parse(b.archived_at!) - Date.parse(a.archived_at!));
}

export function filterWalkthroughs(
  walkthroughs: readonly LocalWalkthrough[],
  search: string,
  sort: WalkthroughSort,
): LocalWalkthrough[] {
  const needle = search.trim().toLowerCase();
  const matched = walkthroughs.filter(
    (w) => !needle || `${w.name} ${w.address ?? ""}`.toLowerCase().includes(needle),
  );
  return matched.sort((a, b) => {
    if (sort === "name" || sort === "reverseName") {
      return (sort === "name" ? 1 : -1) * a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
    }
    const aTime = Date.parse(a.updated_at), bTime = Date.parse(b.updated_at);
    if (Number.isNaN(aTime)) return Number.isNaN(bTime) ? 0 : 1;
    if (Number.isNaN(bTime)) return -1;
    return sort === "edited" ? bTime - aTime : aTime - bTime;
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Nov 16, 2026", the same short date Survey's lists show. */
export function formatEdited(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** The walkthrough's page on the web app, for "Copy link". */
export function walkthroughWebLink(appUrl: string, walkthroughId: string, channel: "stable" | "nightly" = "stable") {
  if (channel === "nightly") appUrl = "https://walkthru-nightly.kalvoe.com";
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
