// From Survey's src/utils/searchMatchOptions.js (e26158bf). Both tools count overlapping hits.
const WORD_CHAR = /[\p{L}\p{N}_]/u;

export function searchMatchStarts(text: string, query: string, { matchCase = false, wholeWord = false } = {}) {
  if (!text || !query) return [];
  const hay = matchCase ? text : text.toLowerCase();
  const needle = matchCase ? query : query.toLowerCase();
  const starts: number[] = [];
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + 1)) {
    if (wholeWord) {
      const before = hay[at - 1] || "";
      const after = hay[at + needle.length] || "";
      if (WORD_CHAR.test(before) || WORD_CHAR.test(after)) continue;
    }
    starts.push(at);
  }
  return starts;
}
