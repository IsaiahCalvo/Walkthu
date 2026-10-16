# Basalt current-graph and optimizer observer: executed authored controls

The additive native observer compiled and executed all six fixed authored controls
and four malformed-input admission probes. All 726 emitted states have complete
diagnostic metadata; none is qualified physical tracking. The important failure
case is concrete: empty visual input still produced 100 converged optimizer outputs
with zero current landmarks. Nominal mono also had zero current map landmarks
through its first 40 camera queries while the old point-based diagnostic marked
most poses eligible. Neither convergence nor feature counts can authorize tracking.

## Frozen implementation

The source pins Basalt `0f3b2b52c807f70ff4e2973ce253c73329eea7bc` and
basalt-headers `aa441ba3e51050c47ba1902537792a2e4db7e43d`. Removing only additive
callbacks reconstructs original estimator CPP SHA256
`141dc9747dfb60e19e8ab93eab3b5600a6bb95fc249afdd5e15f4d844276c5c9` exactly.
No estimator mathematics, configuration, original loss latch or eligibility gate
changed. Thirteen other native archive members remain byte-identical; only the
one instrumented estimator CPP object was replaced in a separate external archive.

ABI v1 SHA256 is
`b6600e443d7abfee2dbe8ce76b1739b7decdf3d171befa6a3d6b48ed340ed748`.
It copies actual current internal lmdb IDs/host links in two phases: before
triangulation/optimization and after optimization/marginalization. Stereo camera
observation keys remain separate from unique software IDs. It excludes upstream
visualization `point_ids`, which are constant 1. Frontend IDs beyond INT32_MAX are
rejected before original narrowing to signed internal IDs.

Optimizer callbacks retain attempted/warmup state, each real numerical-validity
and diagnostic-error result, iteration/rejection counts, convergence/termination
and bounded source reason. Raw consumed IMU source time is observed before source
calibration/temporary retimestamp. Source target, consumed-source watermark,
emission and receipt times remain distinct; no native acquisition mapping exists.

The collector explicitly namespaces registered instances, bounds pending frames,
observation keys, linearizations and revisions, copies callback arrays, and seals
metadata at emission. Draining/joining precede retirement/address reuse. Missing,
revised, invalid-order, overflowed or callback-faulted packets remain incomplete.
A complete packet can describe a known failed optimizer. Geometric verification,
visual observability and same-world recovery qualification remain null; native
qualification remains false. No source pointer or raw coordinates enter aggregates.

## Exact execution and controls

The method was frozen before any generated event/output access:
`1d7a5c055e59ca2d9584881edea8f6a4e1266888264f4fff69c310526bae4f9c`.
The compiled runtime freeze is
`e03d955d1575ca35582cc25c3f5e4e107bd39e1badc3a9c7ad51debf64d49ead`;
candidate SHA256 is
`122702d98b5f257c5022fad63ba2d48496c64fc0f100d0873fd09038966e13aa`.

Actual commands, working inputs, exit codes, timings and output hashes are saved
in `results/build.json`, both attempt ledgers, and `results/replay.json`.
The executed entry points were:

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/basalt-support-observer/build.py --external /workspace/scratch/basalt-support-observer-external
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/basalt-support-observer/freeze.py runtime
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/basalt-support-observer/replay.py --external /workspace/scratch/basalt-support-observer-external
```

Native compiler was Debian GCC 14.2.0-19 with exact original compile flags and
`EIGEN_DONT_PARALLELIZE`; the driver uses TBB maximum parallelism 1. All 11 build
steps passed in 203.831301580s, below the cumulative 900s limit. All 987 actual
preprocessor dependency files were pinned before compilation and unchanged after.
The native collector executed 56 authored mechanical assertions. Twenty-four
Python source/orchestration tests passed; the independent reviewer reran the
original 22 and the two portability controls. These test source/contract behavior,
not real indoor accuracy or physical qualification.

Each six-second authored case retains 121 camera queries and 1202 IMU events,
known ideal feature IDs, exact shared source clock and original known calibration.
Camera targets are off the 200Hz IMU grid: every observed consumed watermark is
2.5ms later than its target. This is a delayed past-target state at the observed
consumed-source watermark, not a qualified current acquisition-time pose.
No public/customer sensor session was acquired. The deterministic generator's
separate reference output was never opened by candidate or descriptive analysis;
no trajectory error, fitted alignment, scale correction or truth-based eligibility
was computed.

| Fixed control | Finite / complete metadata | Optimizer converged | Known not converged | Original raw-point/latch diagnostic |
| --- | ---: | ---: | ---: | ---: |
| Nominal stereo |121 /121|106|11|120|
| Nominal mono |121 /121|100|17|120|
| Mono empty throughout |121 /121|100|17|0|
| Mono observation drop indices40–49 |121 /121|100|17|39|
| Same drop, disjoint IDs at index>=50 |121 /121|100|17|39|
| Same drop, wrongly recycled IDs at index>=50 |121 /121|36|81|39|

Each case has four warmup-skipped queries and 117 actual finished optimizer
attempts; warmup is not success. Every case retired its observer instance without
callback faults. All 726 targets have exact ordered source coverage, no missing,
unexpected, duplicate or revised targets, and no source-clock/observer conflicts.
All frozen source/runtime inputs remained unchanged. All native-qualified counts are zero.

The four admission probes (ID above INT32_MAX, negative ID, fractional source ns,
source ns above INT64_MAX) all rejected before estimator construction with zero
output rows. All ten candidate/probe processes finished without timeout. Native
subprocess wall was 33.048067582s; the stricter complete attempt including generation,
transformation, cleanup and analysis was 48.180161566s, below the cumulative 60s cap.
After execution all tracked build/runtime process groups were independently
confirmed absent before handing the CPU to the next owner.

## What the actual metadata establishes

Empty visual input has zero pre/post graph IDs throughout, yet 100 optimizer
convergences and 121 finite states. Prior/IMU/damping can yield solver convergence
without current visual support. `metadata_complete` therefore describes complete
failure/unknown information as well as success information; it cannot be tracking
health. Huber weighting exists; a separate hard-outlier-filter call remains an
upstream TODO, and neither supplies a physical observability certificate here.

Nominal mono's first 40 queries have zero pre/post lmdb landmarks and 19 converged
optimizer outputs. Raw tracked-feature counts were not equivalent to current
triangulated-map support. Stereo has 189 post-optimization software IDs throughout;
that also does not prove 189 physical inliers or current metric observability.

After the declared drop, disjoint and recycled-ID controls can again have median
189 directly associated software IDs in the71-query later band. The recycled
control has seven converged outputs in that later band despite its intentionally
incorrect correspondence IDs. Graph counts/solver flags alone do not establish
same-world recovery. The old latch remains closed after the drop; no control was
relabeled restored tracking, and no threshold was tuned after results.

## Reproducibility, licenses and limits

Source/component, full preflight, copied-checkout portability and compiled-predata
independent audits are retained byte-identically under `results/`. The compiled
predata audit `ac8287a4e8e398850b80625c88eeeb7bc0edc77d86cfe16cf8e9ff9268f2b8df`
verified 1099 source/header/archive/runtime checks before authored generation.
The actual replay aggregate SHA256 is
`3ad2077d1cb8a09a3e15d1ac44ce1cdf99265fd7ced79543dd5412d8804afe41`.
The final actual-result audit/publication manifest will record its own exact hashes.

Pre-execution failures/fixes remain in history: callback iteration/convergence
consistency, fault sealing, durable interrupted/failed-attempt budgets, fresh
failure receipts/denominators, descendant cleanup, exact clock/coverage guards,
file/tree/free-disk caps, and current-checkout source verification. No algorithm
result or negative control was retuned. These historical source-only receipts do
not claim the compiler had already run at their creation times.

New tool/data acquisition was 0B. Original harness/collector is scoped MIT; Basalt
patch/source remains BSD3, Eigen and other external dependencies retain their
original terms. Runtime closure observes six loaded native libraries and no
OpenCV. It is not a full OS/legal license attestation. No dependency/binary is
added to Walkthu app/browser bundles. Raw event, graph host-time, pose, reference
and initialization-matrix logs remain only in the dedicated external prefix;
Git contains source, compiler/mechanical logs, hashes and derived aggregates.

This is an executed cloud native metadata component with ideal authored feature
observations, not a real-image/phone benchmark. The known camera/IMU calibration,
shared source clock, gravity and IDs are authored assumptions. No native iPhone,
Android, Windows, camera exposure/extrinsic qualification, pressure/floor inference,
physical walking heading or continuous building-track accuracy is established.

Next executable task: port the audited owner/target metadata callbacks into the
separate incremental reactor under a new frozen source/build protocol, preserving
unknown geometric/observability status. Replay actual feature inputs with current
map connectivity and solver status, and retain empty/drop/recycled-ID negatives.
Only a separately evaluated geometric-inlier/observability/continuity contract may
authorize recovery; no blind latch clear or convergence-only promotion. Existing
actual-viewer/manual-fix behavior remains separate and unchanged.
