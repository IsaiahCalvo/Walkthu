export function hasCaptureSyncIssue(
  pullFailureCount: number,
  pendingUploads: number | null,
  planCoverage: { cached: number; total: number } | null,
) {
  return pullFailureCount > 0 || (pendingUploads ?? 0) > 0 ||
    (planCoverage !== null && planCoverage.cached < planCoverage.total);
}
