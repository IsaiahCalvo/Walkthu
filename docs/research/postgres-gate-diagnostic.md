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

Only startup moves to the hook. All baseline, seed, migration and security SQL remain in their original helpers/test bodies. The intentionally rejected migration stays in the prerequisite assertion body. Default five-second assertions, account-deletion's existing 15-second configuration and all explicit per-case deadlines remain unchanged. No global Vitest, application, SQL, schema or RLS changes occur. An inverse-diff check reconstructs all three original test sources byte-for-byte after removing only the new hook/import/prepared-instance handoff. This proof applies to fixture commit `491843c`; the later table extraction has the separate token/AST equivalence evidence below.

The measured 8.33-second cold readiness motivates separating a bounded setup allowance from assertions. The 30-second hook ceiling is an explicit fixture allowance, not a measured portable startup guarantee. Source-only cases initialize an unused fresh instance that teardown closes; this deliberately keeps fixture selection independent of test names or callback introspection.

### First actual fixture validation

The three real suites ran with `--maxWorkers=1` and a 180-second process-group ceiling. All 24 account-deletion and 12 authorization cases passed; annotation reported 18 passes, one existing 20-second body timeout, and four cases remained unfinished when the ceiling killed the process group. Total 54 passes/one failure/four uncompleted; exit -9. This is not a passing gate. Exact command, complete captured output, source hashes and resource limits are in [the partial run](postgres-gate-diagnostic-fixture-run.json).

The remaining failing annotation case creates eight negative fixtures and one pending/outsider fixture inside one 20-second body. Only its first startup moved to `beforeEach`; eight additional startup waits remain. The next narrow change is to make those eight independent negative scenarios table-driven cases and preserve the pending/outsider scenario separately. Each will consume a fresh prepared database, keeping every SQL/rejection/sentinel assertion and using the default five-second body deadline. The other multi-fixture annotation case passed in 13.879 seconds and remains unchanged.

Independent read-only lifecycle review verified fresh cases, multiple-database fallback, unused prepared instances, failed readiness and body failure cleanup. Its evidence hash is included with the partial run. Root stopped a separate old-source Vitest invocation during this run; the Basalt compiler continued. Source hashes remained unchanged throughout the bounded run.

### Independent negative scenarios

The failing annotation batch is now eight table-driven negative cases plus one pending/outsider case. The vector contents, SQL, mutation identifiers, expected rejection codes and sentinel-row checks are preserved. Each case gets one fresh prepared database and the default five-second assertion deadline; no test-name dispatch or database pool is introduced. Eight negative rejections plus two pending/outsider rejections and eight zero-created-row checks remain 18 direct runtime expectations. The refactor changes registered annotation tests from 23 to 31 (combined three suites 59 to 67), reflecting scenario isolation rather than additional security behavior.

[The inventory](postgres-gate-diagnostic-split-inventory.json) records token-content equality and counts. [Independent TypeScript AST review](postgres-gate-diagnostic-independent-review.json) also found the vector initializer, negative callback and pending/outsider callback identical to their prior forms; hoisting is safe because helpers are pure declarations and no test mutates the shared input strokes.

The focused actual run passed all nine extracted cases in 18.865 seconds wall, exit 0, with the other 22 cases deliberately filtered for this focused check. Source hashes matched before/after. [Focused command/output](postgres-gate-diagnostic-focused.json) preserves that distinction. The subsequent complete three-suite run must establish the actual scoped gate result; the focused pass alone does not.

### Completed three-suite result after the first table extraction

The complete real run finished in 230.395 seconds (Vitest 227.18 seconds), within its 240-second process bound. It reported 66 passes/one failure across 67 tests; exit 1. All account-deletion 24 and authorization 12 tests passed again, and all nine extracted annotation cases passed. The sole failure was the still-combined eight-fixture stale/foreign/deleted/malformed annotation batch, which hit its existing 20-second body timeout (reported 25.214 seconds including teardown). That same case passed in 13.879 seconds in the earlier bounded run. It still creates seven additional fresh instances inside the body after consuming the prepared instance.

[Exact full output/hashes](postgres-gate-diagnostic-table-run.json) retain this failure. All source hashes matched before/after. Concurrent Basalt compiler and monocular replay work remained visible. The next narrow correction is the same table extraction for this now-observed second multi-fixture timeout, preserving both the expected rejection and subsequent successful update revision 2 assertion for every row. No full-gate passing claim is made from 66/67.

### Remaining saved-annotation scenarios

The second observed timeout is now eight independent table-driven cases, each preserving its original rejected mutation followed by the successful update returning revision 2. The eight input vectors, rejection codes and both mutation identifier prefixes/indexes are unchanged. Each case uses a fresh prepared database and the default five-second assertion deadline. This removes the seven extra instance-startup waits from one combined 20-second body without raising an assertion deadline.

[Second inventory](postgres-gate-diagnostic-second-split-inventory.json) records eight rejection checks and eight subsequent successful-recovery checks before/after. The annotation case count changes 31 to 38; the combined three-suite count is now 74. [Parent's independent TypeScript AST review](postgres-gate-diagnostic-second-independent-review.json) confirms exact vector and callback-body equivalence, including all SQL and both mutation calls.

The focused actual second extraction passed all eight cases in 25.360 seconds wall, exit 0, with 30 other cases filtered. [Exact command/output](postgres-gate-diagnostic-second-focused.json) includes unchanged before/after source hashes. A full annotation-only run follows; unchanged 36 authorization/account tests are not repeated after this annotation-only edit.

### Completed annotation-only result

The final annotation-only invocation completed in 132.578 seconds (within 150 seconds), exit 1: 37/38 passed. Both extracted tables passed all 17 scenarios. The remaining failure occurred before an assertion body: `PGlite.waitReady` exceeded the bounded 30-second fixture hook for the deleted-floor tombstone case. Another case's hook/body took 19.427 seconds. No SQL error or assertion mismatch appeared. Source SHA stayed `20ed059ea6d38c9792b2499bb750f69fa125019b169faead6be9d1e262dfcfff` before/after.

[Exact complete output and limits](postgres-gate-diagnostic-annotation-run.json) retain this failure. The separate prior completed run passed all 36 unchanged authorization/account cases, but these separate results do not constitute a full 74-test passing invocation or a repository verification pass.

A subsequent read-only runtime snapshot showed 5.4 GB cgroup memory usage against 16 GiB, with no memory-limit/OOM events; it is not a sample at the failed hook and cannot diagnose that event. The next bounded investigation is pinned PGlite 0.3.14 startup/module/memory lifecycle. Do not increase the fixture deadline again without evidence, weaken SQL checks, or claim this environment's startup failure is a security assertion failure.

## Bounded SDK audit and remaining limit

The pinned installed PGlite 0.3.14 package exposes `wasmModule` publicly, but explicit precompilation is already redundant within one loaded SDK module. Its shipped `src/utils.ts` source map explicitly documents and implements `cachedWasmModule`: after the first Node instantiation from bytes, subsequent fresh instances instantiate the cached compiled module with new imports. The bundled implementation agrees. This does not share database state, memory or filesystem. Vitest isolation can create a cold cache per file; there is no per-case module reset in the reviewed annotation tests/setup.

`PGlite.close()` shuts down PostgreSQL, removes callbacks and closes the filesystem. Actual default `MemoryFS.closeFs()` calls `Module.FS.quit()`; the abstract base no-op is overridden. JavaScript module/memory references are not explicitly nulled, and physical reclamation depends on object reachability/GC. That observation alone establishes no memory leak. Generated default memory starts at 16 MiB with a 2 GiB maximum per fresh instance; no evidence supports changing it.

[SDK hashes, package-lock integrity, source-map paths/lines and limits](postgres-gate-diagnostic-sdk-audit.json) make this source investigation reproducible. The already-cached compiled module rules out a repeated-compilation optimization as an evidence-backed fix for the late-instance hook timeout. There was no further broad PG replay, SDK mutation, snapshot/state reuse, hook increase or application/SQL change. The remaining bounded startup failure stays explicit; this work does not claim the repository gate passes.
