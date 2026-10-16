# Solver-gap proposals: implementation and actual fixed-tape result

A separate opt-in TypeScript factory, `createSolverGapPolicy`, implements the fixed protocol in `PROTOCOL.md`. The strict provider, shared geometric AND, estimator, app/defaults and existing artifacts are untouched. `prospective-provider.ts` is mechanically derived from the pinned strict rolling source: only the optimizer-nonconvergence branch and explicit fresh artifact binding differ. `derivation.json` and `prepare.py` record/reconstruct those changes.

The factory takes independently owned engine/model context and provider world/profile declaration, explicit enable/continuity-assumption options, then each actual `currentContext`, `currentProviderOwner`, `currentInput`, `diagnosticOutput` and **unchanged owned** `providerResult`. Inputs are copied without evaluating getters. It uses the existing complete PRE/POST geometric packet checker and all old positive source gates. Only post-entry optimizer nonconvergence can be a no-pose UNKNOWN gap, bounded to1s from the last qualified source target, with≥8 pre-gap landmark-host identities across every gap emission and four future healthy emissions. It exposes an explicitly separate `conditionalReentryProposal`; it never supplies that proposal to the old provider/AND or rewrites their lost state.

Current observers have **no independent restored-state/world-continuity certificate**. Rejected-step `restore()` does not roll back the whole frame, earlier accepted steps, association/triangulation or subsequent marginalization. Stable IDs and later convergence cannot exclude a hidden numerical-world change. Therefore the proposal is a software-context assumption only, `sameWorldRecoveryQualified:false`, physical accuracy unknown and native qualification false. A true hidden reset can be observationally identical; the authored test verifies it still cannot regain an actual AND candidate. Signaled world/profile/collector changes, incomplete geometry, visual loss, corrupt keys, clock faults and bad residual support are fatal. This is not physical recovery detection.

The corrected source/plan was committed as00952bab before its saved-output evaluation. The data were already known development data; this is not a blind validation or physical false-positive estimate. The numeric policy was not tuned to these results.

| Fixed sealed case | Queries | Initial joint candidates retained | First fatal index (zero based) | Fatal reason | Separate reentry proposals |
|---|---:|---:|---:|---|---:|
| Native original-flow |601|160|193|PRE/POST stored older-host evidence changed|0|
| WASM original-flow |601|160|193|PRE/POST stored older-host evidence changed|0|
| Native JSfeat |601|125|158|Original visual support insufficient|0|
| WASM JSfeat |601|125|158|Original visual support insufficient|0|

Every case has33 startup UNKNOWN rows. Original-flow then has160 initial rows and408 permanently fatal rows; JSfeat has125 initial rows and443 fatal rows. Native/WASM sanitized verdict stream hashes match exactly within each method. The immutable reference geometric-AND totals are384 original-flow and125 JSfeat per runtime; these remain separately counted, and the stricter new fatal handling does not relabel them. There was **no post-entry solver-only gap eligible for reentry in these fixed cases**. The480-pixel max-damping observation motivating this research is a different artifact/context and was not silently substituted for these observed320×240 tapes.

All2404 queries were checked with their sealed byte hashes, and404 fresh prefix-only verdicts (first101 per case) matched. The final leaf-only process passed in27.261459754s/300; no estimator, frontend, images, GT, labels, seed selection or thresholds were executed/changed. The final16 meaningful authored tests and strict ES2017 leaf type check passed in53.887884692s/300. CPU1 was shared with other work; times are engineering wall bounds, not latency qualification. Each owned group was absent after cleanup. Receipt wall values exclude their own final write/exit tail; terminal tool exits were0.

Failures and the development correction remain explicit:

- Initial authored run:4/16 passed,12 failed because the fixture had the wrong UTF8 reason-byte count. Assertions and production reason validation were retained; fixture byte counting was corrected.
- Second attempt:16/16 passed but the isolated type command failed to locate Node types. An explicit type root fixed the command.
- A later all-source attempt correctly failed because the unexecuted evaluator was edited during its guard; tests/types themselves exited0. The source was stabilized and rerun.
- First complete v1 comparison operationally passed all2404 queries/404 prefixes in45.072039923s, but exposed a policy lifecycle error: startup nonconvergence at28 was made fatal before initial eligibility. Its full receipts/verdicts remain retained. Version2 corrects startup to UNKNOWN/no pose, clears warming evidence, and requires the original future initial qualification; no post-entry limit or numerical threshold changed.

Saved runtime inputs and per-query verdicts remain external under `/tmp/walkthu-basalt-solver-gap-saved-v{1,2}`. Git contains source, aggregate receipts, hashes and authored logs only. The original source/model/input-byte provenance is bound through the prior eb74 experiment receipt and external inventory; no Android capture/timing or hardware authority is borrowed from public TUMVI inputs. No software observation here establishes a calibrated error bound, statistical inlier rate, covariance, visual observability or same-world recovery.

The actionable missing observer fact is a source-owned numerical state/world generation and accepted/restore lineage witness, not a fitted residual threshold. Such a witness would still not prove physical same-world accuracy. Any future use must remain a separately declared experimental contract, preserve existing strict-provider AND semantics and record all unavailable/failed cases.
