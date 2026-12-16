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

/** The snippet split into plain and matching runs, with the same rules as the search. */
export function highlightParts(snippet: string, query: string, matchCase: boolean, wholeWord: boolean) {
  const term = query.trim();
  if (!term) return [{ text: snippet, hit: false }];
  const pattern = new RegExp((wholeWord ? "(?<![\\p{L}\\p{N}_])" : "") + escape(term) + (wholeWord ? "(?![\\p{L}\\p{N}_])" : ""),
    matchCase ? "gu" : "giu");
  const parts: { text: string; hit: boolean }[] = [];
  let last = 0;
  for (const found of snippet.matchAll(pattern)) {
    const start = found.index ?? 0;
    if (start > last) parts.push({ text: snippet.slice(last, start), hit: false });
    parts.push({ text: found[0], hit: true });
    last = start + found[0].length;
  }
  if (last < snippet.length) parts.push({ text: snippet.slice(last), hit: false });
  return parts.length ? parts : [{ text: snippet, hit: false }];
}
