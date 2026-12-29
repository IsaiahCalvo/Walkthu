/**
 * How the app and the job file route agree on redactions (KAL-1000). The app
 * asks with `?redactions=list`; the answer then holds every page as it is, the
 * boxes to cut in `package.json`, and how many pages have some in this header.
 * Without the ask, a page with redactions comes blank.
 */
export const KVJOB_REDACTIONS_HEADER = "X-Kvjob-Redactions";
export const REDACTIONS_PARAM = "redactions";

/** How many marks lie under a redaction, so they were left out. */
export const KVJOB_MARKS_LEFT_OUT_HEADER = "X-Kvjob-Marks-Left-Out";

export function marksLeftOutWarning(value: string | null): string | null {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  return count === 1
    ? "1 mark is under a redaction, so it was left out of the job file."
    : `${count} marks are under a redaction, so they were left out of the job file.`;
}
