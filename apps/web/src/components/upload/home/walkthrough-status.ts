import { matchesSearch } from "@/lib/search-match";

// A walkthrough's stored status (walkthroughs.status) in plain words. The
// phone uses the same words (apps/mobile walkthroughList.ts). Home's web list
// shows no status at all (KAL-907): no column, no dot and no filter tabs
// (KAL-923), as Survey's documents list has none.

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

/** Dot colour: green says only "done", so a walkthrough ready for the field
 * takes it; one still being set up takes the accent. */
export function walkthroughStatusDot(status: string): string {
  return status === "draft" || !status ? "var(--accent)" : "var(--ok)";
}

/** Home's search: name, address or (given `labelsOf`) any of the
 * document's own labels, any case (Survey's "Search documents and labels"). */
export function filterHomeWalkthroughs<T extends { id?: string; name: string; address: string | null }>(
  walkthroughs: readonly T[],
  query: string,
  labelsOf?: (id: string) => readonly string[],
): T[] {
  const trimmedQuery = query.trim().toLowerCase();
  if (!trimmedQuery) return [...walkthroughs];
  return walkthroughs.filter(
    (w) =>
      matchesSearch(w.name, trimmedQuery) ||
      matchesSearch(w.address ?? "", trimmedQuery) ||
      Boolean(labelsOf && w.id && labelsOf(w.id).some((label) => matchesSearch(label, trimmedQuery))),
  );
}
