export function pgrErrorFields(err: unknown): Record<string, unknown> | null {
  if (!err) return null;
  if (typeof err !== "object") return { value: String(err) };
  const e = err as Record<string, unknown>;
  return {
    message: e.message ?? null,
    code: e.code ?? null,
    details: e.details ?? null,
    hint: e.hint ?? null,
    name: e.name ?? null,
  };
}

/** A list that could not be read. It is never sent on as an empty one: Home
 * then said "No documents yet" over a person's work, and kept that as the
 * copy to show offline (KAL-1018). */
export class ListReadError extends Error {
  constructor(what: string) {
    super(`Could not read ${what}.`);
    this.name = "ListReadError";
  }
}

const NOT_YET_VALID = "PGRST303";
const CLOCK_GAP_MS = 1000;

/** In the first second after someone signs in, the database can call their
 * session "issued at future": the sign-in server's clock runs a little ahead.
 * That one read is made again a second later; any other failure stands. */
export async function readOnceSignedIn<T extends { error: { code?: string } | null }>(
  read: () => PromiseLike<T>,
): Promise<T> {
  const first = await read();
  if (first.error?.code !== NOT_YET_VALID) return first;
  await new Promise((resolve) => setTimeout(resolve, CLOCK_GAP_MS));
  return read();
}
