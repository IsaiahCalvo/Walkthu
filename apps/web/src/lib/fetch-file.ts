import { FILTER_ANSWERED, sentAWebPage } from "@/vendor/survey-home/webFilterAnswer.js";

/**
 * Reads a stored file's own bytes (a picture, a photo, a sound).
 *
 * A picture shown first by a plain <img> asks with no Origin, and Cloudflare R2
 * then answers without leave for other sites. The browser keeps that answer and
 * gives it to a fetch of the same link, which it blocks: the page said "We
 * can't reach the server" for a file that was fine. The second try goes past
 * what the browser kept.
 *
 * A web page is a company's web filter in the file's place, never the file: no
 * answer at all, so nothing keeps it or shows it as the photo.
 */
export async function fetchFile(url: string, init: { signal?: AbortSignal } = {}, fetcher: typeof fetch = fetch): Promise<Response> {
  const ask = async (how: RequestInit) => {
    const answer = await fetcher(url, how);
    if (answer.status >= 500 || !sentAWebPage(answer)) return answer;
    void answer.body?.cancel().catch(() => {});
    throw new TypeError(FILTER_ANSWERED);
  };
  try {
    return await ask(init);
  } catch (error) {
    if (init.signal?.aborted || !/^https?:/i.test(url)) throw error;
    return ask({ ...init, cache: "reload" });
  }
}
