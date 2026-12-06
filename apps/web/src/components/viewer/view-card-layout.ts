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

/** Natural card height for placing it beside the rail. */
export function viewCardHeight({ calm = false, spreads = false }: { calm?: boolean; spreads?: boolean } = {}): number {
  if (!calm) return 128 + (spreads ? 36 : 0);
  const rows = spreads ? 4 : 1;
  const rowsBlock = 6 + rows * 32 + (rows - 1) * 6 + 8;
  return 2 + 20 + 18 + rowsBlock + 1 + 6 + 36;
}
