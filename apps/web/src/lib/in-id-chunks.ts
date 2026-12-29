/** Ids one request carries at the most (Survey's LIBRARY_ID_CHUNK_SIZE). */
export const ID_CHUNK = 100;

type Rows<T> = { data: T[] | null; error: unknown };

/**
 * Sends a long list of ids as several requests, one after the other: they
 * travel in the web address, and the server turns down one that is too long
 * (KAL-1048; Survey's inIdChunks.js). `run` makes one request. The rows come
 * back together. It stops at the first failure and answers that error.
 */
export async function inIdChunks<T>(
  ids: readonly string[],
  run: (chunk: string[]) => PromiseLike<{ data: unknown; error?: unknown }>,
  size = ID_CHUNK,
): Promise<Rows<T>> {
  const list = [...new Set(ids)];
  const rows: T[] = [];
  for (let at = 0; at < list.length; at += size) {
    const { data, error } = await run(list.slice(at, at + size));
    if (error) return { data: null, error };
    if (Array.isArray(data)) rows.push(...(data as T[]));
  }
  return { data: rows, error: null };
}
