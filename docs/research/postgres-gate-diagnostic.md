# PostgreSQL test fixture timing

The authorization test's cold in-memory PGlite startup exceeded its entire real five-second test deadline before application SQL ran. A diagnostic copy completed the same assertion bodies; this is evidence to separate fixture initialization from assertion deadlines, not a release-gate pass.

## Inputs and method

Source base `069ab95bba2af37220c6549b5dfa815942c4cbe7`. The three PostgreSQL test sources, Vitest config, SQL fixtures and migrations match original baseline `4a4d72e` (read-only diff). Source SHA values and commands are in [the aggregate](postgres-gate-diagnostic.json).

First, the unmodified authorization suite ran with one worker and unchanged deadlines: 10 passed, 2 timed out in 5000 ms, exit 1, 43.845 s wall. Failure locations were lines100 and740. The earlier full run reported five failures in this suite. No SQL error or assertion mismatch appeared in this isolated run; this does not prove completion after timeout.

Run the diagnostic from the repository root:

```sh
python scripts/diagnose-postgres-gates.py --output /tmp/walkthu-pg-phase-timing.json
```

The runner verifies the exact source hash, creates a temporary sibling test copy to preserve fixture paths, selects only the two timeout cases, and instruments constructor/readiness and exec/query operations. The copy has an explicitly diagnostic45-second per-case observation budget; the complete child process group is limited to100seconds. Real tests/configuration retain their deadlines. The copied file is removed and source hashes rechecked. No database rows or SQL contents enter the report.

## Observed phases

One run completed in17.793seconds, exit0 under the observation budget. Both original assertion bodies completed. Wall time in milliseconds:

| Case | PGlite ready | Other bootstrap | Assertion operations | Other body/overhead | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Contract prerequisite | 8331.269 | 445.376 | 405.702 | 58.824 | 9241.170 |
| Upload scaffold proof | 3656.011 | 755.479 | 363.699 | 43.908 | 4819.097 |

Named baseline, seed and migration totals are in the aggregate. The prerequisite case's expand/authorization SQL are assertion operations: the deliberately rejected migration remains in the test body. Phase classification uses the copied helper call stack; this is not an application profiler.

Runtime: Node24.19.0, Vitest4.1.10, PGlite0.3.14. Cgroup quota: fourCPUs,16GiB; fiveCPUs visible to Python. Concurrent compiler/Node work was observed in the initial unmodified run. Process CPU includes worker threads and can exceed wall time. This single run does not define a portable budget or production DB latency. Explicit readiness awaiting and instrumentation change scheduling and add overhead.

## Next implementation

Separate bounded in-memory fixture startup from application assertions. Preserve each fresh database, all authorization checks, SQL and teardown; keep original assertion timeouts. Migration-bootstrap tests must retain the migration under test in their body. Run the actual three suites after that scoped harness refactor; there is currently no full-suite passing claim.

No application, test, configuration, schema or RLS source changed for this diagnostic. Only this two-case observational run was performed; account-deletion and annotation phase timings remain unmeasured.
