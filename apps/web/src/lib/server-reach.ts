/**
 * With no connection a server action rejects ("Failed to fetch") instead of
 * returning a result. Left inside a transition, that rejection reaches the
 * viewer's error screen and closes the walkthrough (KAL-687). Callers turn it
 * into an ordinary refusal so their own "didn't save" branch runs.
 */
export const UNREACHABLE_REASON = "Couldn't reach the server. Check the connection and try again.";

export type Unreachable = { ok: false; reason: string; unreachable: true };

export const UNREACHABLE: Unreachable = { ok: false, reason: UNREACHABLE_REASON, unreachable: true };

/**
 * No answer at all counts too: when the session has ended, the action client
 * opens the sign-in page and hands back nothing (action-client.ts). Read as a
 * refusal, that dropped the change waiting on this device (KAL-977).
 */
export function orUnreachable<T>(call: Promise<T>): Promise<T | Unreachable> {
  return call.then(
    (value) => value ?? UNREACHABLE,
    () => UNREACHABLE,
  );
}

export function isUnreachable(value: unknown): value is Unreachable {
  return Boolean(value && typeof value === "object" && (value as { unreachable?: unknown }).unreachable === true);
}

/**
 * Whether a send that starts now could get to the server, answered or not.
 * With no connection at all it can't, so nothing has to be looked for there.
 */
export function mayArrive(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}
