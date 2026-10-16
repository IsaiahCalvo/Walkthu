# PostgreSQL integration gate: source-only diagnosis and unapplied proposal

Status: **CAUSE UNKNOWN; ISOLATED CANDIDATE PREPARED, NOT INTEGRATED OR EXECUTED.** Root V4 remains running. This isolated worktree is based on `b83bd12284b81c4f8eff6dc240794d93af7fdf6a`; the protected V4 receipt identifies execution commit `084a98d554b4641c35f51d455f5cc6fe6c584016` and app tree `122f822e9be49eeb340c9fb94e23a83ec61ddaa2`. Root protected app/configuration/SQL/dependency/lock files remain untouched. The initial docs-only proposal is immutable at `6fa154904091ab280341c2e16e5ad81a2a796bfd`; a later parent-authorized six-file candidate is prepared only in this isolated checkout, with diagnosis pending. The root-unapplied patch artifact describes that candidate. It must not be integrated until actual complete V4 errors establish an applicable cause.

## Observed failures and exact fixture scope

The live V4 log currently reports the following. Wall duration exceeding a configured limit is not by itself the final error message; an assertion or SQL rejection could have occurred. No timeout/SQL/resource cause is asserted here.

| File / observed failed title | Actual file/case wall ms | Current test budget | Cold databases constructed inside that case body |
| --- | ---: | ---: | ---: |
| `imported-pdf-annotation-edits-postgres.test.ts` / “fails closed before mutation when KAL-353 or KAL-358 catalog state drifts” |119704 /19160|15000|4 |
| `audio-rollout-postgres.test.ts` / “refuses live ledger identities orphaned from parents and tombstones” |80046 /26766|15000|2 |
| `transcript-cleanup-postgres.test.ts` / “keeps one SQL built-in manifest in exact parity with the runtime” |40362 /9782|5000|1 |

Imported drift creates four independent `deployedDatabase({applyKal359:false})` instances, each with baseline SQL, seed SQL, KAL-353 migration and the KAL-358 boundary fixture, then separately changes the function/ACL catalog and verifies each expected migration rejection. Audio creates two independent baseline+seed databases, applies expand SQL twice, and tests distinct walkthrough/recording orphan branches. Transcript creates a baseline+migration+seed database before querying and comparing the exact built-in rule manifest. All three instantiate inside the timed test callback, not a separate startup hook. Their `afterEach` concurrently closes that case's registered databases under the current default10000ms hook budget.

## Complete protected-V4 direct-PGlite suite inventory

The eight direct PGlite imports match exactly the eight `src/**/*-postgres.test.ts` files today. Counts below are source declarations, **not imported/collected runtime case counts**; parameterized declarations can expand to more cases.

| File prefix (`-postgres.test.ts`) | Literal `it` declarations | `it.each` declarations | Current default test ms | Explicit limits preserved |
| --- | ---: | ---: | ---: | --- |
| annotation-mutation |22|2|5000|beforeEach30000; one case60000; one parameterized declaration20000; two cases30000 |
| audio-rollout |18|0|15000|none |
| auth-account-delete-cascade |24|0|15000|beforeEach30000 |
| composite-database-rollback |11|0|15000|one case30000 |
| imported-pdf-annotation-edits |22|0|15000|none |
| pdf-first-page-preview |25|1|20000|none |
| transcript-cleanup |10|0|5000|none |
| walkthrough-authorization |12|0|5000|beforeEach30000 |

All eight use default10000ms `afterEach` cleanup. Three suites already move one fresh `waitReady` into an explicit30000ms `beforeEach`; this does not prewarm every additional database in multi-database test bodies. There are three explicit30000ms case declarations, one60000ms case, one parameterized20000ms declaration and three30000ms startup hooks. These numbers must remain unchanged. Source search found no `performance.now`, `Date.now` or elapsed-wall latency assertion in these eight files; `toBeLessThan` checks concern payload bytes and SQL lock/source ordering, which remain untouched. This is not an audit of performance requirements elsewhere in the application.

## Baseline and installed-primary-source evidence

`indoor-db-integration-source-inventory.json` pins all eight fixtures,31 referenced SQL files, web Vitest configuration/setup and six installed Vitest/runner/Vite primary-source files. Every referenced SQL/config/setup input is byte-identical at both `4a4d72e0f16940b7f9acc778131f97b7079477a6` and `39ce76a`. Imported PDF and transcript fixtures themselves are byte-identical at both baselines; audio differs from4a4d only by its `vi` import and file-level15000ms budget/comment, and is unchanged from39ce. The other five fixture comparisons are recorded individually, including earlier startup-budget edits; they are not claimed unchanged.

Installed Vitest is4.1.10 (MIT). Its generated JSDoc/config types and runner source are primary documentation for this exact installation:

- `vitest/dist/chunks/reporters.d.DtoKVV2s.d.ts:2895/2901` documents node defaults5000ms test /10000ms hook; line3614 supports inline projects with `extends:true`, inheriting root configuration. Lines2849–2854 document `fileParallelism:false` overriding maxWorkers to1.
- `vitest/dist/chunks/coverage.DM_a_rWm.js:538/539` implements those node defaults, distinct from the browser runner's defaults.
- `@vitest/runner/dist/chunk-artifact.js:1734` selects an explicit case timeout ahead of the configured default. Hook registrations at724/752 similarly preserve explicit hook limits.
- `chunk-artifact.js:2261–2316` checks wall time again after callback resolution because long synchronous/microtask work can delay timers. A report above the configured deadline is therefore possible without prompt timer delivery. `makeTimeoutError` at2404 constructs the actual Test/Hook timeout message while optionally replacing its stack with a saved sentinel. This explains why a stack sentinel is insufficient classification; the terminal error message is still required.
- The wrapper rejects/aborts a test context on timeout; it does not itself terminate the underlying PGlite Promise. A timed-out callback may remain pending. This is a reason to preserve all terminal errors/cleanup evidence, not proof that this happened in V4.

No installed module or test source was imported/executed for this audit. No web fetch or new dependency was acquired. The parent's3.597s current host sample cannot establish resource conditions at the earlier failures and is not used as a causal explanation.

## Conditional coherent proposal: one DB integration budget

**Only if terminal errors confirm Test/Hook timeout,** the unapplied `indoor-db-integration-unapplied.patch` proposes two inherited Vitest projects:

1. `unit`: existing include/environment/aliases/setup retained, excludes only the PostgreSQL glob, default test5000ms and hook10000ms; ordinary unit deadlines and explicit case limits remain intact.
2. `postgres-integration`: only the eight currently matched PostgreSQL files, functional test/fixture budget30000ms and cleanup hook30000ms, files serial via `fileParallelism:false`, separate sequence group after unit files. Existing explicit20000/30000/60000ms cases and30000ms startup hooks are untouched.

The30000ms allowance follows the repository's existing DB startup/case convention and covers a consistently classified resource boundary; it is not derived by scaling individual observed durations. Five local `vi.setConfig` overrides (four15000ms and one20000ms) would be removed together because they otherwise mask the shared project default. Their otherwise-unused `vi` imports and the obsolete audio timeout comment are the only fixture lines removed. No factory, seed, migration, SQL text, security/rollback assertion, concurrency assertion, payload bound, production code or estimator equation changes. Fresh per-case database ownership and cleanup remain as written; there is no reuse of database state across cases.

This intentionally changes the **DB functional test harness allowance**. A functionally correct DB case taking between its old budget and30000ms could then pass. That is not a performance equivalence or latency qualification claim. SQL lock/statement timeout declarations and every explicit per-case deadline remain unchanged. The normal unit/default5000ms gate is not raised. Increasing a shared allowance cannot repair SQL/assertion failures; those must receive a separate source-backed diagnosis if terminal errors reveal them.

Static path partition is294existing web test files =286unit +8PostgreSQL, with no overlap/omission by source paths. Actual Vitest project inheritance/discovery has **not** run; the partition artifact is a static manifest rather than collection proof. In particular, the long logical archive fixture remains a unit test with its own existing45000ms case override; it is not silently reclassified as a PostgreSQL integration.

## Next bounded executable step, after V4 terminal and parent CPU release

1. Preserve final V4 command exit, complete actual error names/messages, test/hook classification and ownership cleanup. Keep its original run/input hashes and failures; do not rewrite a running matrix or infer a pass from partial output.
2. If errors are SQL/assertion failures, leave the patch unapplied and diagnose that exact branch. If they are confirmed timer failures at the recorded limits, review/apply this one DB-only change in isolation.
3. Before another whole15-minute gate, perform one source-bound serial DB project run covering all eight files with verbose +JSON reporters, retaining test case counts, complete errors and cleanup. A proposed external process ceiling is1200s with per-case/project limits above, no retry/deadline reset; parent must grant the actual execution slot. If finer readiness/migration/close phase instrumentation is necessary, freeze an explicitly observation-only wrapper before running and never count its changed observation budget as a release-gate pass.
4. Verify actual collected path union/no duplicate/no missing files, normal unit5000ms defaults, explicit20000/30000/60000ms preservation, scoped types/lint and the final complete `verify:lint` matrix. Record every failure; no skip, `.only`, assertion weakening or production SQL/RLS mutation is authorized by this proposal.

Current checks: source reads, SHA256 comparisons, text-only candidate diff and static path enumeration only. **No tests, test collection, configuration imports, SQL/PGlite execution, typecheck, lint, package operation, build or browser ran.** The candidate is now applied only to six files in this isolated checkout, under the parent's later source-preparation authorization. No file under root's protected checkout changed; integration and execution remain held.


## Isolated concrete candidate and independent source corrections

Parent subsequently authorized preparing the six-file candidate in isolation before V4 completes. This is reversible source preparation, not diagnosis confirmation or a runtime pass. The five formerly file-scoped overrides now have comments pointing to the centralized PostgreSQL project policy; no assertion or SQL was edited. `indoor-db-integration-candidate-source.json` pins original/candidate source hashes and32unchanged SQL/setup inputs. The config is the only changed input among the33original SQL/config/setup inputs. `indoor-db-integration-unapplied.patch` remains **unapplied to root** and uses zero context for a whitespace-clean review artifact; a manual application would require `git apply --unidiff-zero`, while the normal isolated source commit can be reviewed/cherry-picked after actual-cause confirmation.

Independent installed-source review found two defects in the first proposal before any execution. Both were corrected in the concrete candidate:

- Vitest4.1.10 `groupSpecs` sends isolated worker1/order0 files to a special group appended after ordinary groups. Orders are now nonzero `unit:1` and `postgres-integration:2`, preserving intended order under the actual V4 worker1 environment.
- Installed Vite `mergeConfigRecursively` concatenates arrays, and `extends:true` reloads/merges the root configuration. A broad parent `test.include` would therefore contaminate the DB child's include and duplicate286unit files. The parent include is removed; only the unit child contains the two original broad globs, and only the DB child contains the PostgreSQL glob. Root aliases/setup/environment remain inherited. The partition artifact records the raw parent/child merged patterns plus the full286unit/8DB expected filename sets. It is still not actual Vitest collection.

The added Vite primary-source pin is `vite/dist/node/chunks/node.js` (`mergeConfigRecursively`2557–2605 and loaded-config merge35172). These corrections demonstrate why the first executable step must validate actual discovery before any DB rerun. No config import, test, typecheck, lint or source-module execution was performed to obtain them.

## Terminal diagnosis and actual focused validation (supersedes earlier pending status)

V4 subsequently finished normally with exit1 in1309.046s: its complete errors confirm three framework **test** timeouts at exactly audio15000ms, imported-catalog15000ms and transcript-manifest5000ms. It passed235 shared tests/lint and2111 web tests while3 web cases failed; later mobile/type/build stages were not reached. The original failed run remains unchanged. Those terminal errors justify testing this DB-only harness policy; earlier source-only status and its unknown-cause claims describe the earlier checkpoint.

On unchanged candidate `4cf5976a779b90601bb7385f2aaf6de292b322bd`, actual Vitest Node-API discovery (the same `getRelevantTestSpecifications` implementation called by CLI `list --filesOnly`, rather than a literal CLI invocation) verified all294 unique full paths match the static contract exactly:286 unit and8 PostgreSQL, no duplication or omission. Resolved projects retain unit5000ms/test+10000ms/hook and DB30000ms/test+hook, aliases/setup, serial DB maxWorkers1/fileParallelismfalse and group1→2. Import-only collection of all8 PostgreSQL modules produced162 cases:8 at explicit20000ms,153 at30000ms,1 at explicit60000ms. Import collection runs no DB test callbacks or hooks.

The three exact V4 failure titles then **passed** in the DB project: audio8923.317ms, imported11925.261ms, transcript4684.414ms;47 other cases in those three files were explicitly skipped. These faster isolated durations fall below their old limits and do **not** demonstrate that the old allowances pass the whole matrix. Scoped ESLint on the config and8 DB fixtures also passed. Collection took6.785s under60s; selected tests+lint took54.034s under a separate180s cap. All guarded source/package/lock hashes stayed identical, process groups were absent and the final `/proc` scan found0 live owned processes. No package install, network, SQL/assertion rewrite, typecheck, build or full-suite claim is made.

Exact commands, output, resolved configurations, all discovered paths/case budgets, source pre/post hashes, caps and process cleanup are saved under `docs/research/indoor-db-integration-focused/`. `manifest.json` hashes those immutable artifacts. Root still needs to integrate the reviewed candidate and run the complete `verify:lint`, including all8 DB suites, on the new canonical source; this focused pass is readiness evidence for that gate.

Independent read-only actual metadata audit subsequently passed42 checks (`indoor-db-integration-focused-actual-independent-audit.json`, SHA256 `45446cc081885622d6002a2365a826888cda8b49a475d55ed593ac5543dbd94d`). It reconciled exact discovery/settings/162 imported case budgets,3 executed passes/47 skipped, source pins, logs and timing without rerunning tests. The cleanup proof is the recorded process-group and current `/proc` observation, not a general subreaper or adopted-descendant guarantee. Complete integrated validation remains separate.
