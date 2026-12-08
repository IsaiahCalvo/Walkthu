/**
 * Device tags in a transcript, written as tags (#889). A cloud engine
 * sometimes writes the tags it hears as words ("Camera CAM two dash
 * fourteen", "fire door D one hundred and seventeen"). Plain rules turn the
 * clear cases back into tags, and leave everything else as heard:
 *
 *  - numbers joined by "dash" are a tag: "two dash fourteen" -> "2-14";
 *  - a tag's capital letters stay glued to it: "CAM two dash fourteen" ->
 *    "CAM-2-14";
 *  - capital letters followed by a number are a tag: "D one hundred and
 *    seventeen" -> "D-117", "AV twelve" -> "AV-12".
 *
 * Lower-case words ("level two", "door four") and the lone capitals "I" and
 * "A" are never touched, and no letter is ever changed, so a tag can never
 * turn into another tag (CDM-2-40 stays CDM, never CAM).
 */

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

type Token = { word: string; tail: string };

function split(token: string): Token {
  const match = token.match(/^(.*?)([.,!?;:]*)$/);
  return { word: match?.[1] ?? token, tail: match?.[2] ?? "" };
}

const isCaps = (word: string) => /^[A-Z]{1,4}$/.test(word) && word !== "I" && word !== "A";
const isDigits = (word: string) => /^\d+$/.test(word);

/**
 * Reads one number written in words from `tokens` at `start`: "fourteen",
 * "one hundred and seventeen", "one thousand four hundred nine". Stops at
 * the first word that does not continue the number, and at punctuation.
 */
function readNumber(tokens: Token[], start: number): { value: number; end: number } | null {
  let total = 0;
  let current = 0;
  let i = start;
  let last: "unit" | "teen" | "tens" | "hundred" | "thousand" | null = null;
  let used = false;
  while (i < tokens.length) {
    const word = tokens[i].word.toLowerCase();
    const unit = UNITS[word];
    const tens = TENS[word];
    if (unit !== undefined) {
      // "six eight" is two numbers, not one; "twenty one" is one.
      if (last === "unit" || last === "teen") break;
      if (last === "tens" && unit >= 10) break;
      current += unit;
      last = unit >= 10 ? "teen" : "unit";
    } else if (tens !== undefined) {
      if (last === "unit" || last === "teen" || last === "tens") break;
      current += tens;
      last = "tens";
    } else if (word === "hundred") {
      if (last !== "unit") break;
      current *= 100;
      last = "hundred";
    } else if (word === "thousand") {
      if (!used || last === "thousand") break;
      total += (current || 1) * 1000;
      current = 0;
      last = "thousand";
    } else if (word === "and" && (last === "hundred" || last === "thousand")) {
      const next = tokens[i + 1]?.word.toLowerCase() ?? "";
      if (UNITS[next] === undefined && TENS[next] === undefined) break;
      if (tokens[i].tail) break;
      i += 1;
      continue;
    } else {
      break;
    }
    used = true;
    i += 1;
    if (tokens[i - 1].tail) break;
  }
  if (!used) return null;
  return { value: total + current, end: i };
}

/** A tag part at `i`: a number in words or digits. */
function readPart(tokens: Token[], i: number): { text: string; end: number } | null {
  if (i >= tokens.length) return null;
  if (isDigits(tokens[i].word)) return { text: tokens[i].word, end: i + 1 };
  const number = readNumber(tokens, i);
  return number ? { text: String(number.value), end: number.end } : null;
}

/** Writes spoken device tags in `text` as tags. See the rules above. */
export function writeSpokenIds(text: string): string {
  // Words at even places, the spaces between them at odd ones.
  const pieces = text.split(/(\s+)/);
  const words = pieces.filter((_, index) => index % 2 === 0);
  const spaces = pieces.filter((_, index) => index % 2 === 1);
  const tokens = words.map(split);
  let out = "";
  let i = 0;
  const emit = (piece: string, last: number) => {
    out += piece + (spaces[last] ?? "");
  };
  while (i < tokens.length) {
    const caps = isCaps(tokens[i].word) && !tokens[i].tail ? tokens[i].word : null;
    const partStart = caps ? i + 1 : i;
    const first = readPart(tokens, partStart);
    if (first) {
      const parts = [first.text];
      let end = first.end;
      // "dash" joins the next part, only while no punctuation stands between.
      while (
        end < tokens.length - 1 &&
        !tokens[end - 1].tail &&
        tokens[end].word.toLowerCase() === "dash" &&
        !tokens[end].tail
      ) {
        const next = readPart(tokens, end + 1);
        if (!next) break;
        parts.push(next.text);
        end = next.end;
      }
      // Digits that are already written stay as they are unless a dash joins them.
      const spoken = !isDigits(tokens[partStart].word) || parts.length > 1;
      if ((caps || parts.length > 1) && spoken) {
        emit((caps ? [caps, ...parts] : parts).join("-") + tokens[end - 1].tail, end - 1);
        i = end;
        continue;
      }
    }
    emit(words[i], i);
    i += 1;
  }
  return out;
}
