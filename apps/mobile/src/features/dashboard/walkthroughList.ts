import type { LocalWalkthrough } from "@/storage/localDatabase";

export function documentsForView(walks: readonly LocalWalkthrough[], userId: string, archive: boolean) {
  if (!archive) return walks.filter((walk) => !walk.archived_at);
  return walks.filter((walk) => walk.archived_at && walk.owner_id === userId)
    .sort((a, b) => Date.parse(b.archived_at!) - Date.parse(a.archived_at!));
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
