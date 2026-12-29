import { failureWords, isRawWords } from "@/vendor/survey-home/failureWords.js";

/**
 * Words for a failure we did not plan for. The browser's and the server's own
 * words give the reason (no connection, a sign-in that ended). Our own inner
 * errors are written for the console, so they add nothing.
 */
export function unplannedFailureWords(what: string, caught: unknown): string {
  const message = caught instanceof Error ? caught.message : "";
  return failureWords(`${what}. Try again.`, isRawWords(message) ? caught : null);
}
