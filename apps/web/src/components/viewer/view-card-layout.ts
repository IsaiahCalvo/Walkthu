// Walkthru uses the same page view tools and compact card as Survey.

/** The calm card's one-word labels, by the tool's full name. */
export const VIEW_TOOL_SHORT_WORDS: Readonly<Record<string, string>> = Object.freeze({
  Paper: "Paper",
  "Thin lines": "Lines",
  "Page grid": "Grid",
  "Dark pages": "Dark",
  "Hide marks": "Hide",
});

/** The foot's cells are a fifth of the row each, Survey's size, so a cell is
 * the same size whichever Nightly tools show. */
export const VIEW_TOOL_COLUMNS = 5;

/** Survey's foot, in Survey's order (Survey: AppShell viewButtons(), the
 * View drawer leaving out Snapping and On the page). */
export const SURVEY_VIEW_TOOLS = Object.freeze([
  "Paper",
  "Thin lines",
  "Page grid",
  "Dark pages",
  "Hide marks",
] as const);

/** The ones Walkthru's viewer can do, in the same order: all five. Paper (a
 * pattern over every page, paper-overlays.ts), Thin lines (an SVG filter on
 * the page picture, thin-lines.ts) and Hide marks (one switch that hides
 * every mark, with a chip to bring them back, marks-hidden.ts) are
 * suite-match's. */
export const WALKTHRU_VIEW_TOOLS = SURVEY_VIEW_TOOLS;

/** The word under a view tool's icon: one short word when calm. */
export function viewToolWord(name: string, calm = false): string {
  if (!calm) return name;
  return VIEW_TOOL_SHORT_WORDS[name] ?? name;
}

/** The "view-strip" card's width before suite-match, and Survey's calm one. */
export const VIEW_CARD_WIDTH = 248;
export const VIEW_CARD_CALM_WIDTH = 304;

export function viewCardWidth(calm = false): number {
  return calm ? VIEW_CARD_CALM_WIDTH : VIEW_CARD_WIDTH;
}

export const VIEW_CARD_VIEWPORT_INSET = 72;

/** Survey's View card: how far it stands off the rail and the foot (ViewStripMenu.jsx). */
export const VIEW_CARD_GAP = 8;

/** A view tool's classes: a cell in the View card's foot, or Survey's switch in
 * the phone's View drawer (vendor/survey-viewer/src/mobile/phoneDrawers.css). */
export function viewToolLook(phone: boolean) {
  return phone
    ? { tool: "view-drawer__toggle", word: "view-drawer__word", cell: "min-w-0" }
    : { tool: "view-card-calm__tool", word: "view-card-calm__word", cell: "view-card-calm__cell-wrap flex" };
}
