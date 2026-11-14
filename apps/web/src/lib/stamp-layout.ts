/**
 * How a stamp's words and border fill its box, shared by the viewer and the
 * PDF export so both draw the same stamp at any box size. Units are whatever
 * the box is measured in (screen pixels or PDF points).
 */
// Helvetica-Bold advance widths per 1000 em for what a stamp holds.
const BOLD_WIDTHS: Record<string, number> = {
  A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278,
  J: 556, K: 722, L: 611, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722,
  S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  " ": 278, "-": 333, ".": 278, "/": 278, "&": 722,
};
const TRACKING_EM = 0.04;

/** Width of `text` in bold Helvetica at `size`, with the stamp's letter spacing. */
export function stampTextWidth(text: string, size: number): number {
  let units = 0;
  let count = 0;
  for (const char of text) {
    units += BOLD_WIDTHS[char] ?? 667;
    count += 1;
  }
  return (units * size) / 1000 + Math.max(0, count - 1) * TRACKING_EM * size;
}

export type StampLayout = { fontSize: number; border: number; letterSpacing: number };

export function stampLayout(text: string, width: number, height: number): StampLayout {
  const border = Math.max(0.5, height * 0.05);
  const byHeight = height * 0.38;
  const room = Math.max(0, width - 2 * border - height * 0.4);
  const atOne = stampTextWidth(text, 1);
  const byWidth = atOne > 0 ? room / atOne : byHeight;
  const fontSize = Math.max(1, Math.min(byHeight, byWidth));
  return { fontSize, border, letterSpacing: fontSize * TRACKING_EM };
}
