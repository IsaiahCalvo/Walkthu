// A walkthrough's stored status (walkthroughs.status) in plain words. The
// phone uses the same words (apps/mobile walkthroughList.ts). Nothing stores
// "synced": every walkthrough lives on the server, so Home must not offer a
// Synced filter that can never match.
export type HomeStatusFilter = "all" | "draft" | "field-ready";

export const HOME_STATUS_FILTERS: readonly HomeStatusFilter[] = ["all", "draft", "field-ready"];

const STATUS_WORDS: Record<string, string> = {
  draft: "Draft",
  "field-ready": "Ready",
  capturing: "Capturing",
  review: "In review",
};

/** Long form, for a hover hint or a screen reader. */
const STATUS_HINTS: Record<string, string> = {
  draft: "Draft: not ready for the field yet",
  "field-ready": "Ready for the field",
  capturing: "Capturing on site",
  review: "In review",
};

export function walkthroughStatusLabel(status: string): string {
  if (STATUS_WORDS[status]) return STATUS_WORDS[status];
  if (!status) return "Draft";
  return status.charAt(0).toUpperCase() + status.slice(1).replace(/[-_]+/g, " ");
}

export function walkthroughStatusHint(status: string): string {
  return STATUS_HINTS[status] ?? walkthroughStatusLabel(status);
}

export function homeFilterLabel(filter: HomeStatusFilter): string {
  return filter === "all" ? "All" : walkthroughStatusLabel(filter);
}

/** Dot colour: green says only "done", so a walkthrough ready for the field
 * takes it; one still being set up takes the accent. */
export function walkthroughStatusDot(status: string): string {
  return status === "draft" || !status ? "var(--accent)" : "var(--ok)";
}

export function filterHomeWalkthroughs<
  T extends { name: string; address: string | null; status: string },
>(walkthroughs: readonly T[], query: string, filter: HomeStatusFilter): T[] {
  const trimmedQuery = query.trim().toLowerCase();
  return walkthroughs.filter((w) => {
    if (filter !== "all" && w.status !== filter) return false;
    if (
      trimmedQuery &&
      !w.name.toLowerCase().includes(trimmedQuery) &&
      !(w.address ?? "").toLowerCase().includes(trimmedQuery)
    ) {
      return false;
    }
    return true;
  });
}
