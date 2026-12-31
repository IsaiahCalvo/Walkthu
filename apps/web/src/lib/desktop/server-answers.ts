import { sentAWebPage } from "@/vendor/survey-home/webFilterAnswer.js";

const PROBE_MS = 5_000;
/** How long a try that got nothing still counts. Longer than desktop-offline.ts waits between looks. */
const SILENT_MS = 30_000;
let silentAt = -Infinity;
let asking: Promise<boolean> | null = null;

// The connection is back: a silence from before it no longer counts, or what
// goes up now is called off at once. In the capture phase, so before the ones
// that send.
if (typeof window !== "undefined") {
  window.addEventListener("online", () => { silentAt = -Infinity; }, true);
}

/** Did the server not answer a moment ago? */
export const wasSilent = () => Date.now() - silentAt < SILENT_MS;

/**
 * Does Walkthru's server answer now? It asks for a small file's headers, which
 * never touches the database and which the kept copies never answer.
 */
export function serverAnswers(): Promise<boolean> {
  if (window.navigator.onLine === false) return Promise.resolve(false);
  asking ??= window
    .fetch("/favicon.svg", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(PROBE_MS) })
    .then(
      // A web page here is a company's filter, or a hotel's sign-in page.
      (answer) => answer.ok && !sentAWebPage(answer),
      () => false,
    )
    .then((answers) => {
      silentAt = answers ? -Infinity : Date.now();
      asking = null;
      return answers;
    });
  return asking;
}
