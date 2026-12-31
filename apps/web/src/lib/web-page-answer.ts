import { FILTER_ANSWERED, isFilterAnswer, sentAWebPage } from "@/vendor/survey-home/webFilterAnswer.js";

function isOurData(input: RequestInfo | URL): boolean {
  const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
  return url.origin === window.location.origin && url.pathname.startsWith("/api/");
}

/**
 * A company's web filter can answer in our server's place with a web page of
 * its own. Our data addresses never send one, so for whoever asked it is no
 * answer at all: kept walks open, saves wait, and nothing reads as "signed
 * out" or "not found". The database's calls have the same (Survey's
 * webFilterAnswer.js in utils/supabase/client.ts). Once, at the start.
 */
export function takeNoWebPageForAnAnswer(win: Window & typeof globalThis = window) {
  const plain = win.fetch.bind(win);
  win.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const answer = await plain(input, init);
    // A 5xx page is the site's own host in trouble, which callers try again.
    if (!isOurData(input) || !(isFilterAnswer(answer) || (answer.ok && sentAWebPage(answer)))) return answer;
    void answer.body?.cancel().catch(() => {});
    throw new TypeError(FILTER_ANSWERED);
  };
}
