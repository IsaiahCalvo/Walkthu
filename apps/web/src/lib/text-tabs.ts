// A tab in a Text box or Callout, as cells copied from Excel have between them.
// The page sets it as CSS does: on to the next stop, one every eight spaces
// from the start of the line, and never less than half a space. Canvas and the
// PDF's fonts know no tab, so whoever measures or draws words goes through here.

type Measure = (text: string) => number;

/** The parts of one line between its tabs, each with its place from the line's start, and the line's width. */
export function tabbedParts(line: string, measure: Measure): { parts: Array<{ text: string; x: number }>; width: number } {
  if (!line.includes("\t")) return { parts: [{ text: line, x: 0 }], width: measure(line) };
  const space = measure(" ");
  const stop = space * 8;
  const parts: Array<{ text: string; x: number }> = [];
  let x = 0;
  line.split("\t").forEach((text, index) => {
    if (index > 0 && stop > 0) {
      const left = stop - (x % stop);
      x += left < space / 2 ? left + stop : left;
    }
    if (!text) return;
    parts.push({ text, x });
    x += measure(text);
  });
  return { parts, width: x };
}

export const tabbedWidth = (line: string, measure: Measure): number => tabbedParts(line, measure).width;
