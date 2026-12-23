const PROBE_MS = 5_000;
/** How long a try that got nothing still counts. Longer than desktop-offline.ts waits between looks. */
const SILENT_MS = 30_000;
let silentAt = -Infinity;
let asking: Promise<boolean> | null = null;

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
      (answer) => answer.ok,
      () => false,
    )
    .then((answers) => {
      silentAt = answers ? -Infinity : Date.now();
      asking = null;
      return answers;
    });
  return asking;
}
