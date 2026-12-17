// Survey's search panel (SearchTextPanel): a count with previous and next,
// results by page with the term highlighted. The PDF host reports how many
// matches each page has and one snippet, so stepping goes match by match
// through the pages, and the snippet shows every occurrence highlighted.

export type PageHit = { pageIndex: number; number: number; count: number; snippet: string };

/** Every match in page order: the page it is on and which one it is there. */
export function matchSteps(hits: readonly PageHit[]) {
  return hits.flatMap(hit => Array.from({ length: hit.count }, (_, k) => ({ pageIndex: hit.pageIndex, number: hit.number, k })));
}

function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A letter, a digit or an underscore: what a whole-word match may not touch.
 * Written without lookbehind or Unicode property escapes so Hermes never has
 * to parse them (review 2, item 22); a letter is any character with case,
 * or one in the main uncased scripts (CJK, kana, Hangul, Arabic, Hebrew, Thai...).
 */
export function isWordChar(ch: string | undefined) {
  if (!ch) return false;
  if (/[0-9_]/.test(ch) || ch.toLowerCase() !== ch.toUpperCase()) return true;
  const code = ch.codePointAt(0) ?? 0;
  return (code >= 0x0590 && code <= 0x08ff) || (code >= 0x0e00 && code <= 0x0e7f) ||
    (code >= 0x3040 && code <= 0x30ff) || (code >= 0x3400 && code <= 0x9fff) || (code >= 0xac00 && code <= 0xd7af) ||
    (code >= 0x0660 && code <= 0x0669);
}

/** The snippet split into plain and matching runs, with the same rules as the search. */
export function highlightParts(snippet: string, query: string, matchCase: boolean, wholeWord: boolean) {
  const term = query.trim();
  if (!term) return [{ text: snippet, hit: false }];
  const pattern = new RegExp(escape(term), matchCase ? "g" : "gi");
  const parts: { text: string; hit: boolean }[] = [];
  let last = 0;
  for (let found = pattern.exec(snippet); found; found = pattern.exec(snippet)) {
    const start = found.index;
    const end = start + found[0].length;
    if (!found[0].length) { pattern.lastIndex = start + 1; continue; }
    if (wholeWord && (isWordChar(snippet[start - 1]) || isWordChar(snippet[end]))) {
      pattern.lastIndex = start + 1;
      continue;
    }
    if (start > last) parts.push({ text: snippet.slice(last, start), hit: false });
    parts.push({ text: found[0], hit: true });
    last = end;
  }
  if (last < snippet.length) parts.push({ text: snippet.slice(last), hit: false });
  return parts.length ? parts : [{ text: snippet, hit: false }];
}
