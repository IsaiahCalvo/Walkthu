/** Supabase refuses to sign more files than this in one call (KAL-1048). */
export const SIGN_AT_ONCE = 1000;

export const inParts = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, part) => list.slice(part * size, (part + 1) * size));

type Answer<Row> = { data: Row[] | null; error: unknown };

/** One `createSignedUrls` for each 1,000 files. A walk with more lost every link but a few. */
export async function signInParts<Row>(
  sign: (paths: string[]) => PromiseLike<Answer<Row>>,
  paths: string[],
): Promise<Answer<Row>> {
  if (paths.length <= SIGN_AT_ONCE) return sign(paths);
  const answers = await Promise.all(inParts(paths, SIGN_AT_ONCE).map(sign));
  const error = answers.find((answer) => answer.error || !answer.data)?.error;
  if (answers.some(({ data }) => !data)) return { data: null, error: error ?? new Error("Could not sign the files") };
  return { data: answers.flatMap(({ data }) => data ?? []), error: error ?? null };
}
