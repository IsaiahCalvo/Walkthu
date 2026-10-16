# Basalt graph/optimizer metadata observer

This stage implements a separate metadata observer of original Basalt's actual
landmark graph and optimizer state. Native compilation and six authored executions
are pending the shared compiler queue after full source preflight passed. No sensor,
authored event, pose or reference rows have been generated/read in this stage.
A source-only audit is not compiled or physical tracking qualification.

Original Basalt `0f3b2b52c807f70ff4e2973ce253c73329eea7bc` and basalt-headers
`aa441ba3e51050c47ba1902537792a2e4db7e43d` remain external, unchanged BSD3 source.
The observer copies the one estimator CPP into its own external prefix; removing
all additive hooks reconstructs original SHA256
`141dc9747dfb60e19e8ab93eab3b5600a6bb95fc249afdd5e15f4d844276c5c9` exactly.
ABI v1 SHA256 is
`b6600e443d7abfee2dbe8ce76b1739b7decdf3d171befa6a3d6b48ed340ed748`.
The original wrapper/collector is scoped MIT; algorithm/dependency notices retain
their own terms. No native binary/dependency is added to an app/browser bundle.

The graph observer copies actual current internal lmdb IDs and their host links
before triangulation/optimization and again after optimization/marginalization.
Stereo observation keys remain separate from unique software IDs. Upstream's
visualization `point_ids` vector contains constant 1 and is excluded. IDs beyond
INT32_MAX are rejected before the original source narrows frontend IDs to `int`.
Optimizer callbacks preserve attempted/warmup state, real numerical-validity/error
results, iteration counts, convergence/termination and rejection/reason data.
Actual raw consumed IMU watermarks precede source calibration/temporary retimestamp;
source target and host emission/receipt times remain distinct.

These fields are diagnostics. Complete metadata and converged optimization do not
establish visual observability, physical inliers or recovered metric continuity.
Huber weighting exists; separate hard outlier filtering remains upstream TODO.
Every packet explicitly leaves geometric verification, visual observability and
same-world recovery qualification unknown and native-qualified position false.
No loss latch, estimator mathematics, configuration or eligibility gate changes.

The frozen protocol retains six 6-second authored controls: nominal stereo/mono,
empty mono, mono observation drop at indices 40–49, and the same drop followed by
disjoint or wrongly recycled IDs. They retain 6×121 camera-query denominators plus
four malformed ID/clock admission probes. Source calibration/extrinsics and ideal
feature IDs are authored assumptions, not actual mobile acquisition evidence.
No truth reader is used in this stage's candidate or descriptive analysis.

Source component independent audit
`730c6d5893a09bf3191b62f3ba0c3d492c5a4b532558e188d6b9cf87c9ad1829`
verified the exact additive source and ABI after callback ordering/fault fixes.
The first full orchestration preflight
`474ec0cf1461a4933ac3f9c9319d50d8ba69e619c5e33bfb114c8177e7f18939`
blocked compilation on interrupted-budget, cleanup, output coverage and disk-bound
defects. Its unchanged receipt and prior sources are preserved. These were fixed
before native execution; current full method SHA256 is
`1d7a5c055e59ca2d9584881edea8f6a4e1266888264f4fff69c310526bae4f9c`.
Twenty-two authored Python source/orchestration tests passed in 0.720s; no C++ test or
estimator has run yet. The actual source-test log is retained. Full source preflight audit
`40774cb712ccfb957c083352fcb2ca96d9e4559011982dc8ce87662b8f620784`
independently checked all 38 method/23 component leaves and reran 22 Python tests
(0.818s). It authorizes bounded compilation after the parent releases the CPU;
actual native results remain unexecuted and require a later independent audit.

Next executable task: after full-source audit and explicit compiler-slot release,
run `build.py` in the dedicated external prefix under the cumulative 900s budget.
Run native collector controls before the expensive original estimator CPP compile,
prove 13 unchanged archive-member hashes, freeze the actual binary/header/dynamic
closure, then obtain pre-data audit before the fixed six controls and four probes
under cumulative 60s. Preserve any failure, raw output outside Git and all unknown
states. A successful execution will still require geometric/observability evidence
before any continuity-provider promotion.

Consumer boundary: an emitted metadata packet is sealed before the original output
queue push. Later callbacks cannot rewrite that packet. The source owner pointer
never leaves the process; session ID plus local instance epoch form its diagnostic
namespace, while raw clock/frame epochs remain explicit in the parent output.
Retire/reuse requires draining and joining the old estimator first. Pending,
overflowed, revised or callback-faulted metadata is incomplete. A known failed
optimizer can produce complete failure metadata, so consumers must not translate
`metadata_complete` into a tracking status. Before/after graph intersection is a
software association and cannot satisfy physical geometric-inlier requirements.

Before compilation, an additional portability fix makes source verification check
the executing checkout's relative experiment files, instead of trusting old
absolute worktree copies. External source/library/compiler inputs retain exact
absolute identities. Ambiguous/traversal/symlink escapes fail closed. Twenty-four
current Python tests passed (2.896s); supplemental independent audit
`3daa2155e16d703e2bc97ff5c039cd0ac2ab3823af6db04636671c58b764644c`
rechecked 39 method leaves and independently ran the two new portability controls
(0.006s). Original full source audit remains unchanged; native execution is pending.
