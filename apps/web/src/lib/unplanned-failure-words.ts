import { isServerFault } from "@/lib/server-reach";
import { failureWords, isRawWords } from "@/vendor/survey-home/failureWords.js";

/**
 * Words for a failure we did not plan for. The browser's and the server's own
 * words give the reason (no connection, a sign-in that ended). Our own inner
 * errors are written for the console, so they add nothing but the server's
 * status: a fault of ours never says to check the connection.
 */
export function unplannedFailureWords(what: string, caught: unknown): string {
  const message = caught instanceof Error ? caught.message : "";
  if (isServerFault(caught)) return failureWords(what, { status: 500 }, { alwaysSay: true });
  return failureWords(`${what}. Try again.`, isRawWords(message) ? caught : null);
}

/** Why a file did not go up. A sentence of ours stands; a status never shows. */
export function uploadFailureReason(what: string, caught: unknown): string {
  const status = Number((caught as { status?: unknown } | null | undefined)?.status);
  if (status) return failureWords(what, { status }, { alwaysSay: true });
  return caught instanceof Error && caught.message ? caught.message : `${what}. Try again.`;
}

/** A box that couldn't load when nobody kept the cause (an <img>, a file that
 * came back empty). It blames the connection only when there is none. */
export function loadFailedWords(what: string): string {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return failureWords(what, offline ? new Error("Failed to fetch") : null);
}
