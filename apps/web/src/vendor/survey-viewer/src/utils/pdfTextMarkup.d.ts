// Walkthru's types for Survey's pdfTextMarkup.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Paint = Readonly<{ color: string; opacity: number }>;
/** The colour and strength (0 to 100) each text mark starts with. */
export const TEXT_MARKUP_DEFAULT_PAINT: Readonly<Record<"highlight" | "underline" | "squiggly" | "strikeout", Paint>>;
/** A web, mail or phone address as a link stores it, or null when it is none. */
export function normalizeTextLinkUrl(value: unknown): string | null;
/** Where the colour picker goes so that it doesn't cover the words. */
export function computeTextMarkupPickerPosition(
  words: { left: number; top: number; right: number; bottom: number } | null,
  options: { viewportWidth: number; viewportHeight: number; hostBottom?: number },
): { left: number; top: number };
