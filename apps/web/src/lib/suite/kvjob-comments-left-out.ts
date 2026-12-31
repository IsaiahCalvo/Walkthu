/** How many comments stay behind: they are between the people in Walkthru, so no job file has them. */
export const KVJOB_COMMENTS_LEFT_OUT_HEADER = "X-Kvjob-Comments-Left-Out";

export function commentsLeftOutWarning(value: string | null): string | null {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  return `${count} ${count === 1 ? "comment stays" : "comments stay"} in Walkthru.`;
}
