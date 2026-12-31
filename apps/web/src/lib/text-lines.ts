import { linePieces } from "@/vendor/survey-viewer/src/utils/linePieces";
import { segmentGraphemes } from "@/vendor/survey-viewer/src/utils/textGraphemes";

/**
 * Words on the lines a browser puts them on in a box this wide (`pre-wrap`, `break-word`): a line ends after a space
 * or the hyphen of "wall-mounted", between Chinese letters, and inside a word only when the word is wider than the
 * box. The spaces a line ends in stay on it and hang over the edge, as in the browser.
 */
export function browserLines(text: string, width: number, measure: (words: string) => number): string[] {
  const fits = (words: string) => measure(words.replace(/[ \t]+$/, "")) <= width;
  return text.split(/\r\n|\r|\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (const piece of linePieces(paragraph)) {
      if (line && !fits(line + piece)) {
        lines.push(line);
        line = "";
      }
      if (line || fits(piece)) {
        line += piece;
        continue;
      }
      for (const letter of segmentGraphemes(piece)) {
        if (line && !fits(line + letter)) {
          lines.push(line);
          line = "";
        }
        line += letter;
      }
    }
    lines.push(line);
    return lines;
  });
}
