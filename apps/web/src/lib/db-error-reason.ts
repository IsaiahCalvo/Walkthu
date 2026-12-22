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

/**
 * The same for a row looked up by id, where "no such row" has words of its
 * own. PGRST116 is how the API says that a lookup of one row found none.
 */
export function missingRowReason(
  error: { code?: string; message?: string } | null | undefined,
  missing: string,
  reason: string,
): string {
  return !error || error.code === "PGRST116" ? missing : dbErrorReason(error, reason);
}
