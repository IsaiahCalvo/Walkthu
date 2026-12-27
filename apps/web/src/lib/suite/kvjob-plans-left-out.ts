/** How many plans a job file goes without: their file is locked, or could not be read. */
export const KVJOB_PLANS_LEFT_OUT_HEADER = "X-Kvjob-Plans-Left-Out";

export function plansLeftOutWarning(value: string | null): string | null {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  return count === 1
    ? "1 plan’s PDF is locked or could not be read, so its pages are left out. Export it as a PDF, add that copy to the walk, and send again."
    : `${count} plans’ PDFs are locked or could not be read, so their pages are left out. Export them as a PDF, add that copy to the walk, and send again.`;
}
