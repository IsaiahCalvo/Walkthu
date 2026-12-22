/**
 * Where one spoken sentence ends and the next starts. A sentence ends at
 * . ! or ? followed by a space, so "Door 4.2" and "1.5 m" stay whole (#569).
 * The dot of an abbreviation is not an end (#832): "from 7 a.m. to 6 p.m. on
 * weekdays" is one sentence, and so is "Follow up on Rev. A drawings".
 */
// Never ends a sentence.
const JOINS_NEXT = /(?:^|[\s("'])(?:mr|mrs|ms|dr|vs|approx|e\.g|i\.e)\.$/i;
// Names the number after it ("No. 12"); on its own, "No." is an answer.
const NUMBERS_NEXT = /(?:^|[\s("'])nos?\.$/i;
const NUMBER = /^#?\d/;
// Names the number or letter code after it ("Rev. A", "Rm. 310H").
const NAMES_NEXT = /(?:^|[\s("'])(?:rev|fig|rm|bldg|ste|ext|pg)\.$/i;
const NUMBER_OR_CODE = /^(?:\S*\d|[A-Z](?![A-Za-z'’]))/;
// Ends a sentence only when a new one clearly starts: the next word has a capital.
const MAY_END = /(?:^|[\s("'\d])(?:a\.m|p\.m|etc|ft|sq|min|max|dept)\.$/i;
const LOWERCASE = /^[a-z]/;

export function splitSentences(text: string): string[] {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return [];
  // No lookbehind: older phone JS engines lack it. Spaces are already single,
  // so a newline marks each break.
  const parts = trimmed.replace(/([.!?]["')\]\u201d\u2019]*) /g, "$1\n").split("\n");
  const sentences: string[] = [];
  for (const part of parts) {
    const last = sentences.length - 1;
    if (last >= 0 && continues(sentences[last]!, part)) sentences[last] += ` ${part}`;
    else sentences.push(part);
  }
  return sentences;
}

function continues(before: string, next: string): boolean {
  if (JOINS_NEXT.test(before)) return true;
  if (NUMBERS_NEXT.test(before)) return NUMBER.test(next);
  if (NAMES_NEXT.test(before)) return NUMBER_OR_CODE.test(next);
  return MAY_END.test(before) && LOWERCASE.test(next);
}
