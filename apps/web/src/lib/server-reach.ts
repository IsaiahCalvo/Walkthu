/**
 * With no connection a server action rejects ("Failed to fetch") instead of
 * returning a result. Left inside a transition, that rejection reaches the
 * viewer's error screen and closes the walkthrough (KAL-687). Callers turn it
 * into an ordinary refusal so their own "didn't save" branch runs.
 */
export const UNREACHABLE_REASON = "Couldn't reach the server. Check the connection and try again.";

export type Unreachable = { ok: false; reason: string; unreachable: true };

export const UNREACHABLE: Unreachable = { ok: false, reason: UNREACHABLE_REASON, unreachable: true };

export function orUnreachable<T>(call: Promise<T>): Promise<T | Unreachable> {
  return call.catch(() => UNREACHABLE);
}

export function isUnreachable(value: unknown): value is Unreachable {
  return Boolean(value && typeof value === "object" && (value as { unreachable?: unknown }).unreachable === true);
}
