// Database functions report "this changed, reload" conflicts as PT409, which
// PostgREST returns as HTTP 409. They used to raise 40001, but PostgREST 14
// treats 40001 as a temporary failure and retries the call in a tight loop,
// so accept both codes until every database runs the PT409 migration.
export function isRevisionConflictCode(code: unknown): boolean {
  return code === "PT409" || code === "40001";
}
