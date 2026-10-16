# Follow-up ordinary qualification

The parent separately authorized scoped nine-file ESLint and full mobile TypeScript checks, up to 240 seconds. Source1d5e449/26a530c stayed immutable during the first attempt.

- `ordinary-qualification/`: nine-file lint completed with one remaining `react-hooks/refs` error (85.468533 seconds, exit1). All earlier render-write/purity/immutability errors were absent. Full mobile `tsc --noEmit --incremental false -p apps/mobile/tsconfig.json` passed (100.884185 seconds, exit0, empty log). Whole186.558582 seconds; both owned groups absent.
- Corrected only the JSX condition from `processor ?` to `runtime.processor ?`. The memoized wrapper exists exactly when the actual runtime processor exists; no candidate gate, clock, lifetime callback or processing method changed. React's checker had propagated the event-method ref dependency into the wrapper condition.
- `render-guard-corrected/`: changed production leaf lint hit its remaining45-second allowance (45.343066 seconds, exit-15). Its log contains only the Next pages-path advisory, so final lint remains **unknown**. Whole45.426159 seconds, owned group absent, source unchanged. There is no final lint pass claim or repeated typecheck after the one-line predicate correction.

The two measured attempts total231.984741 seconds under the granted240-second scope. All check attempts across the original/follow-up scopes total465.667196 seconds; prior failures remain intact. OfficialNode22.23.3, existing installed dependencies and CPU2 were used. Frozen full verification was concurrently on CPU1; other small controls could share the host. No runtime/latency/hardware conclusion follows.

The original `manifest.json` remains snapshot-scoped to1d5e449/26a530c. `qualification-manifest.json` binds this additive proof and current source; no numerical estimator, Android guest, acquired camera or calibration result is claimed. Final integrated lint/type checks remain the parent gate's responsibility.
