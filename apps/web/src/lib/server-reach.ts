import { failureReason, failureWords } from "@/vendor/survey-home/failureWords.js";

/**
 * With no connection a server action rejects ("Failed to fetch") instead of
 * returning a result. Left inside a transition, that rejection reaches the
 * viewer's error screen and closes the walkthrough (KAL-687). Callers turn it
 * into an ordinary refusal so their own "didn't save" branch runs.
 */
const NO_ANSWER = new TypeError("Failed to fetch");

/** The suite's own words for it: offline here, or the server out of reach. */
export const unreachableReason = () => failureReason(NO_ANSWER);

export type Unreachable = { ok: false; reason: string; unreachable: true };

export const UNREACHABLE: Unreachable = {
  ok: false,
  unreachable: true,
  // Read when it is shown: the phone may have gone offline since.
  get reason() {
    return unreachableReason();
  },
};

/**
 * No answer at all counts too: when the session has ended, the action client
 * opens the sign-in page and hands back nothing (action-client.ts). Read as a
 * refusal, that dropped the change waiting on this device (KAL-977).
 */
/** The server's own fault keeps the work waiting too, but its words say so. */
const OUR_FAULT: Unreachable = { ok: false, unreachable: true, reason: failureReason({ status: 500 }) };
export const isServerFault = (error: unknown) =>
  Number((error as { status?: unknown } | null | undefined)?.status) >= 500;

export function orUnreachable<T>(call: Promise<T>): Promise<T | Unreachable> {
  return call.then(
    (value) => value ?? UNREACHABLE,
    (error: unknown) => (isServerFault(error) ? OUR_FAULT : UNREACHABLE),
  );
}

export function isUnreachable(value: unknown): value is Unreachable {
  return Boolean(value && typeof value === "object" && (value as { unreachable?: unknown }).unreachable === true);
}

/** Why it was refused. A server that is down or out of reach doesn't say what failed, so `what` does. */
export function refusalWords(what: string, refused: { reason: string }): string {
  return isUnreachable(refused) ? failureWords(what, refused.reason, { alwaysSay: true }) : refused.reason;
}

/**
 * Whether a send that starts now could get to the server, answered or not.
 * With no connection at all it can't, so nothing has to be looked for there.
 */
export function mayArrive(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}
