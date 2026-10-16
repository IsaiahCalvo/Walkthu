# Full-v10 terminal classification addendum

This supplements immutable source audit 636dce34 without changing its files or
reclassifying the failed full run. The terminal log SHA47aa0c09 matches root's
receipt. The web phase finished 2223 passed/3 failed; all three errors are retained
in `v10-errors.txt` and the sanitized receipt projection.

- Account deletion: `Hook timed out in 30000ms`, `beforeEach` at 107. This hook
  constructs PGlite and awaits `waitReady`. It is a setup failure before the
  runner's normal callback, not a failed rollback/security assertion. The
  reported 91563ms remains hook/body/cleanup aggregate time; it does not describe
  a 91s SQL assertion. The former source audit's unknown error type is now resolved.
- Transcript cleanup: `Test timed out in 30000ms`, case at 38. No parity-value
  mismatch or SQL exception is reported. Fresh PGlite initialization,
  baseline/full migration/seed and query/comparison all live in that callback;
  the precise timed-out await and underlying cause are not instrumented. Its
  reported 88678ms also includes teardown.
- Imported annotations: the previously unknown error is confirmed as the 5s
  callback timeout. Its separate tested fixture correction and the original
  full failure remain distinct.

The transcript test, runtime rules and migration are unchanged from explicit
pre-engine baseline ab34dcd1. No indoor import or recent fixture edit is present.
`deployedDatabase` creates/tracks a fresh PGlite and executes baseline SQL,
the full 27020-byte migration and tenant/transcript seed for each of 10 cases.
Cleanup closes every tracked instance. The first case only queries an immutable
SQL literal VALUES function and compares it with the runtime manifest; it never
reads those seeded users, organizations, transcripts or recordings.

`transcript-unused-seed.UNAPPLIED.patch` is an executable, untested proposal:
give the private helper an optional default-on seed flag and opt out only for
that first manifest case. The fresh instance, baseline, full migration, actual
service-role path, complete result equality and duplicate-manifest assertion all
remain. The other 9 cases retain their existing seed by default. No production
SQL, grants/RLS or timeout changes are proposed. This removes demonstrably unused
fixture work; it is not a claimed repair of cold startup or the observed deadline.

The patch was generated as data and has NOT been applied to an app file. After
root grants source/resource access, a meaningful check is the full 10-case file
with unchanged 30s project test/hook budgets and scoped lint, under a finite 240s
whole allowance without the running guest. Preserve any failure rather than
increasing timeouts. The first parity case must still execute real PostgreSQL;
replacing its query with a SQL-text parser would weaken its assertion.

`addendum.json` binds the trace, unchanged prior audit and source facts. Eight
small static assertions ran using text/Git data only. No PGlite, WASM, SQL,
app tests or compiler ran; no root or app source was edited.

The proposed validation command (NOT RUN), from an isolated `apps/web` after
including `supabase` in the sparse checkout, is:

```sh
/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node ../../node_modules/vitest/vitest.mjs run src/lib/transcript-cleanup-postgres.test.ts --config vitest.config.ts --project postgres-integration --maxWorkers 1 --no-file-parallelism
```

Use the existing owned-process supervisor for the declared whole bound, followed
by single-file ESLint. No new permission or runtime admission is inferred by
preparing this command.
