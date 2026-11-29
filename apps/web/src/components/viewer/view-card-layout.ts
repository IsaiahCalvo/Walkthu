// Nightly "suite-match": the calmer View card, as Survey has it (Survey:
// src/utils/viewCardLayout.js and ViewStripMenu.css, `data-calm`).
//
// Same rows, same choices, same order as the "view-strip" card; only the
// spacing and the words change: a 320px card on one 12px rhythm, every row a
// 72px name column (name over its chosen value) then its choices, and the
// view tools on the foot as five equal cells, each an icon over one short
// word. The full name stays the button's tooltip and accessible name.
//
// Pure, so tests can check it (view-card-layout.test.ts). The look itself is
// CSS: view-card.css (the `view-card-calm` classes; the card carries
// data-calm="true").

/** The calm card's one-word labels, by the tool's full name. Survey's foot
 * also has Paper, Thin lines and Hide marks; Walkthru has only the two. */
export const VIEW_TOOL_SHORT_WORDS: Readonly<Record<string, string>> = Object.freeze({
  Paper: "Paper",
  "Thin lines": "Lines",
  "Page grid": "Grid",
  "Dark pages": "Dark",
  "Hide marks": "Hide",
});

/** The foot always has this many equal columns, so a cell is the same size
 * whichever Nightly tools show. */
export const VIEW_TOOL_COLUMNS = 5;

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
  const rows = spreads ? 2 : 1;
  const rowsBlock = 12 + rows * 32 + (rows - 1) * 12 + 12;
  return 2 + 12 + 18 + rowsBlock + 1 + 12 + 48 + 12;
}
