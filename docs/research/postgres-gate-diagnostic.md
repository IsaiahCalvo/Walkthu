# PostgreSQL test fixture timing

The authorization test's cold in-memory PGlite startup exceeded its entire real five-second test deadline before application SQL ran. A diagnostic copy completed the same assertion bodies; this is evidence to separate fixture initialization from assertion deadlines, not a release-gate pass.

## Inputs and method

Source base `069ab95bba2af37220c6549b5dfa815942c4cbe7`. The three PostgreSQL test sources, Vitest config, SQL fixtures and migrations match original baseline `4a4d72e` (read-only diff). Source SHA values and commands are in [the aggregate](postgres-gate-diagnostic.json).

First, the unmodified authorization suite ran with one worker and unchanged deadlines: 10 passed, 2 timed out in 5000 ms, exit 1, 43.845 s wall. Failure locations were lines 100 and 740. The earlier full run reported five failures in this suite. No SQL error or assertion mismatch appeared in this isolated run; this does not prove completion after timeout.

Run the diagnostic from the repository root:

```sh
python scripts/diagnose-postgres-gates.py --output /tmp/walkthu-pg-phase-timing.json
```

The runner verifies the exact source hash, creates a temporary sibling test copy to preserve fixture paths, selects only the two timeout cases, and instruments constructor/readiness and exec/query operations. The copy has an explicitly diagnostic 45-second per-case observation budget; the complete child process group is limited to 100 seconds. Real tests/configuration retain their deadlines. The copied file is removed and source hashes rechecked. No database rows or SQL contents enter the report.

## Observed phases

One run completed in 17.793 seconds, exit 0 under the observation budget. Both original assertion bodies completed. Wall time in milliseconds:

| Case | PGlite ready | Other bootstrap | Assertion operations | Other body/overhead | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Contract prerequisite | 8331.269 | 445.376 | 405.702 | 58.824 | 9241.170 |
| Upload scaffold proof | 3656.011 | 755.479 | 363.699 | 43.908 | 4819.097 |

Named baseline, seed and migration totals are in the aggregate. The prerequisite case's expand/authorization SQL are assertion operations: the deliberately rejected migration remains in the test body. Phase classification uses the copied helper call stack; this is not an application profiler.

Runtime: Node 24.19.0, Vitest 4.1.10, PGlite 0.3.14. Cgroup quota: four CPUs, 16 GiB; five CPUs visible to Python. Concurrent compiler/Node work was observed in the initial unmodified run. Process CPU includes worker threads and can exceed wall time. This single run does not define a portable budget or production DB latency. Explicit readiness awaiting and instrumentation change scheduling and add overhead.

## Next implementation

Separate bounded in-memory fixture startup from application assertions. Preserve each fresh database, all authorization checks, SQL and teardown; keep original assertion timeouts. Migration-bootstrap tests must retain the migration under test in their body. Run the actual three suites after that scoped harness refactor; there is currently no full-suite passing claim.

No application, test, configuration, schema or RLS source changed for this diagnostic. Only this two-case observational run was performed; account-deletion and annotation phase timings remain unmeasured.

The diagnostic runner is pinned to the original source SHA. To reproduce the pre-fix observation, use commit `d966c0e`; it deliberately refuses changed fixture source.

## Scoped fixture change

Each of the three PostgreSQL suites now creates/registers one fresh PGlite instance in `beforeEach` and awaits `waitReady` under a 30-second fixture-hook limit. The first existing database helper consumes that instance exactly once. Tests requiring additional databases retain fresh constructor paths, and `afterEach` clears the prepared reference and closes every registered instance, including an unused instance in source-only cases or one whose readiness rejects.

Only startup moves to the hook. All baseline, seed, migration and security SQL remain in their original helpers/test bodies. The intentionally rejected migration stays in the prerequisite assertion body. Default five-second assertions, account-deletion's existing 15-second configuration and all explicit per-case deadlines remain unchanged. No global Vitest, application, SQL, schema or RLS changes occur. An inverse-diff check reconstructs all three original test sources byte-for-byte after removing only the new hook/import/prepared-instance handoff.

The measured 8.33-second cold readiness motivates separating a bounded setup allowance from assertions. The 30-second hook ceiling is an explicit fixture allowance, not a measured portable startup guarantee. Source-only cases initialize an unused fresh instance that teardown closes; this deliberately keeps fixture selection independent of test names or callback introspection.

### First actual fixture validation

The three real suites ran with `--maxWorkers=1` and a 180-second process-group ceiling. All 24 account-deletion and 12 authorization cases passed; annotation reported 18 passes, one existing 20-second body timeout, and four cases remained unfinished when the ceiling killed the process group. Total 54 passes/one failure/four uncompleted; exit -9. This is not a passing gate. Exact command, complete captured output, source hashes and resource limits are in [the partial run](postgres-gate-diagnostic-fixture-run.json).

The remaining failing annotation case creates eight negative fixtures and one pending/outsider fixture inside one 20-second body. Only its first startup moved to `beforeEach`; eight additional startup waits remain. The next narrow change is to make those eight independent negative scenarios table-driven cases and preserve the pending/outsider scenario separately. Each will consume a fresh prepared database, keeping every SQL/rejection/sentinel assertion and using the default five-second body deadline. The other multi-fixture annotation case passed in 13.879 seconds and remains unchanged.

Independent read-only lifecycle review verified fresh cases, multiple-database fallback, unused prepared instances, failed readiness and body failure cleanup. Its evidence hash is included with the partial run. Root stopped a separate old-source Vitest invocation during this run; the Basalt compiler continued. Source hashes remained unchanged throughout the bounded run.
