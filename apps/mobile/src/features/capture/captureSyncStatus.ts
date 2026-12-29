export function hasCaptureSyncIssue(
  pullFailureCount: number,
  pendingUploads: number | null,
  planCoverage: { cached: number; total: number } | null,
) {
  return pullFailureCount > 0 || (pendingUploads ?? 0) > 0 ||
    (planCoverage !== null && planCoverage.cached < planCoverage.total);
}

export type SaveState = "ok" | "saving" | "offline" | "failed";

/**
 * The save status the dot on your picture shows (SUITE-RULES "Save status"),
 * in the suite's words: "Up to date", "Saving...", "Offline", "Not saved".
 */
export function saveStatus(input: { busy: boolean; error: string | null; pullFailures: number; pendingUploads: number | null }) {
  const { busy, error, pullFailures, pendingUploads } = input;
  if (busy) return { state: "saving" as SaveState, word: "Saving...", sentence: "Sending your changes." };
  if (error && /offline/i.test(error)) return { state: "offline" as SaveState, word: "Offline", sentence: "Changes stay on this device and send when you have signal." };
  if (error || pullFailures > 0) return { state: "failed" as SaveState, word: "Not saved", sentence: error ?? "Couldn’t refresh from the cloud. Your changes are on this device." };
  if ((pendingUploads ?? 0) > 0) return { state: "saving" as SaveState, word: "Saving...", sentence: `${pendingUploads} uploads are waiting to send.` };
  return { state: "ok" as SaveState, word: "Up to date", sentence: "Everything on this device is saved." };
}

/** "nodes", "nodes and marks", "nodes, marks and photos". */
export function wordList(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
