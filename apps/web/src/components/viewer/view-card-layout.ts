// Nightly "suite-match": the calmer View card, as Survey has it (Survey:
// src/utils/viewCardLayout.js and ViewStripMenu.css, `data-calm`).
//
// Same rows, same choices, same order as the "view-strip" card; only the
// spacing and the look change: a 320px card on one 12px rhythm, every row a
// 72px name column (name over its chosen value) then its choices as Survey's
// pictures, and the view tools on the foot in Survey's equal cells (a fifth
// of the row each), each an icon over one short word. The full name stays
// each button's tooltip and accessible name.
//
// Pure, so tests can check it (view-card-layout.test.ts). The look itself is
// CSS: view-card.css (the `view-card-calm` classes; the card carries
// data-calm="true").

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
export const VIEW_CARD_CALM_WIDTH = 320;

export function viewCardWidth(calm = false): number {
  return calm ? VIEW_CARD_CALM_WIDTH : VIEW_CARD_WIDTH;
}

/**
 * The card's height, for placing it off the rail: the title, one row a
 * choice, the tool row, with the card's padding. Calm: 12px padding and a
 * 1px border round an 18px title, a 32px row each with 12px between and
 * 12px above and below the rows, then the hairline, 12px and the 48px foot.
 */
export function viewCardHeight({ calm = false, spreads = false }: { calm?: boolean; spreads?: boolean } = {}): number {
  if (!calm) return 128 + (spreads ? 36 : 0);
  // Calm with page views: Fit, Pages, Columns and Scroll, as Survey's drawer.
  const rows = spreads ? 4 : 1;
  const rowsBlock = 12 + rows * 32 + (rows - 1) * 12 + 12;
  return 2 + 12 + 18 + rowsBlock + 1 + 12 + 48 + 12;
}
