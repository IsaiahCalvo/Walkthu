/**
 * What a person reads when the database or file store refuses. The raw words
 * ("canceling statement due to statement timeout") go to the log only.
 */
export function dbErrorReason(
  error: { message?: string } | null | undefined,
  reason: string,
): string {
  console.error("[db]", reason, error?.message ?? "no row came back");
  return reason;
}
