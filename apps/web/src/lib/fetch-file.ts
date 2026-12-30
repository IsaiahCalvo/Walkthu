/**
 * Reads a stored file's own bytes (a picture, a photo, a sound).
 *
 * A picture shown first by a plain <img> asks with no Origin, and Cloudflare R2
 * then answers without leave for other sites. The browser keeps that answer and
 * gives it to a fetch of the same link, which it blocks: the page said "We
 * can't reach the server" for a file that was fine. The second try goes past
 * what the browser kept.
 */
export async function fetchFile(url: string, init: { signal?: AbortSignal } = {}, fetcher: typeof fetch = fetch): Promise<Response> {
  try {
    return await fetcher(url, init);
  } catch (error) {
    if (init.signal?.aborted || !/^https?:/i.test(url)) throw error;
    return fetcher(url, { ...init, cache: "reload" });
  }
}
