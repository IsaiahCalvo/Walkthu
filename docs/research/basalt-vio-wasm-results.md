# Actual full Basalt estimator WASM port attempt

Six real WASM estimator/dependency objects compiled. The original 900-second
wall deadline stopped compilation of the next unit; no full estimator module
linked and no estimator replay or native/WASM pose comparison ran. This is a
partial executable port implementation with preserved objects and failed stages.

This checkpoint implements a runnable build attempt for the real pinned
`SqrtKeypointVioEstimator<double>` and its headless optimization/marginalization
sources. It uses explicit synchronous scheduling and the existing authored
stereo/mono/empty-visual fixture. Numerical equations, calibration, parameters,
feature IDs and source times are preserved. A complete module and numerical
replay are separate gates; successful object compilation or scheduling controls
cannot stand in for either gate.

The port is an offline bounded batch experiment. It is not a stock-Go build,
browser camera/VIO integration, live step scheduler, metric phone provider or
walking-heading qualification. Native acquisition, phone calibration/extrinsics,
physical up, building registration and source/host mapping remain unknown. No
customer imagery, private trace, new walk, public recording or paid tool/service
was used; the existing lab/QR/native app/viewer are untouched.

## Exact implementation and provenance

Base `f3408aa254721633f3a0cd2118374d44fbac842d`; isolated worktree
`/workspace/scratch/indoor-basalt-vio-wasm`. All new code is under
`experiments/basalt-vio-wasm/`; outputs remain external at
`/workspace/scratch/basalt-vio-wasm-external`.

Sources are the unchanged read-only Basalt
`0f3b2b52c807f70ff4e2973ce253c73329eea7bc` and headers
`aa441ba3e51050c47ba1902537792a2e4db7e43d` caches. Six required dependency
archives and every extracted regular file were verified: Eigen5.0.1 (1,913
files), Sophus1.24.6 (107), cereal1.3.2 (209), fmt11.1.4 (132), json3.11.3
(1,090), magic_enum0.9.7 (64). The existing WASI SDK27 archive is checked
against its publisher digest and all extracted regular files are verified before
building. No SDK/dependency source is downloaded, edited or rebuilt.

`prepare.py` creates external copies of the estimator source/header and the
existing original authored driver. Its exact unified patch is committed. The
worker's complete original lambda is stored in a `std::function` instead of
launched on `std::thread`, then moved and executed once on `maybe_join`. The
entire numerical `measure`-and-later suffix is verified byte-identical except a
metadata-only pre-state-push observer. The raw IMU-pop observer runs before
calibration or temporary target retimestamping. No estimator equation or
threshold is implemented in JavaScript.

Original small serial TBB compatibility adapters execute each original loop or
reducer body over its complete ordered domain with its original initial state.
This is a legal single-range partition, not bitwise equivalence to every parallel
reduction tree or a general TBB implementation. FIFO queues have an enforced
2,048-object cap and abort on overflow/underflow. The authored harness explicitly
raises its capacities before loading the bounded batch. Its numerical input
validation and support gates remain unchanged; only receiver-thread/mutex/atomic
plumbing becomes synchronous. Future rows can be queued but are not reported as
consumed until the original worker actually pops them.

Every emitted state is copied at original emission, with the exact target/raw
consumed-IMU timestamp and revision counter. Output draining is deferred until
batch completion: receipt delay includes that scheduling, and must not be
interpreted as live latency. Raw nanoseconds stay C++ int64/decimal JSON bytes;
the WASI host never parses sensor timestamps as JavaScript Numbers. Native
reference or truth files are not mounted into the estimator runtime.

The SDK lacks a normal C++ throw/unwind runtime. Only explicitly listed exception
ABI function imports may remain unresolved at link. Every corresponding host
function throws a hard failure immediately; it never returns a fabricated value
or pretends to perform catch/unwind or numerical work. Unknown imports fail.
The actual compiled exception control must abort through this path before any
full-estimator build. Such a control is not an estimator success.

## Frozen protocol and compatibility history

Initial protocol SHA-256:
`db31e7f8307aac75527ebd08d6b0f8b725f3760616126043306a65f047fa60b9`.
It fixed source/tool pins, scheduling adaptation, 900 s compiler wall budget,
150 s per-process cap, 120 s total runtime/30 s per case, memory/file/queue limits,
three original cases and two 61-query causal controls before event/output rows
were accessed. The original deadline is anchored to the birth time of the first
build stdout log, including SDK preflight, priority pauses and amendment work;
it is never reset by retry. Existing native outputs are only a later separate
comparison reference, not an estimator input.

Attempt1 compiled the actual estimator and landmark units, then Clang rejected
four redundant `template` disambiguators on runtime-sized Eigen block/segment
calls in the absolute-QR unit. Amendment1 removes only those four keywords.
Attempt2 verified/reused the two unchanged objects and successfully compiled
absolute QR; the same diagnostic then appeared in absolute Schur code. Amendment2
removes three such keywords there and three identical inspected occurrences in
relative Schur code. The ten keyword removals change no operands, dimensions,
iteration domains or equations. Original failure logs, preparation hashes and
source/freezes are retained, with historical build/preparation scripts for
reproduction. No calibration/input/optimizer/parity tolerance was tuned.

A priority compile handoff raced with the next child launch while only the
Python orchestrator was paused. That child may have overlapped part of the core
agent's 43-second incremental native build. The uncertainty is retained; no
universal nonoverlap claim is made. Later handoffs require the complete attempt
to exit and all its child compiler PIDs to be absent. The pause remains counted
against the original wall deadline and no completed object was discarded.

## Verification and evidence boundaries

The original queue/full-range native controls pass, with explicit overflow and
underflow aborts. A real compiled WASM exception control executes under Node24
WASI and fails through the named unsupported exception ABI path as required.
These validate plumbing/fail-closed behavior only. Eleven cheap Python tests
verify patch scope, single-shot deferred scheduling structure, support/raw-clock
preservation, exact large integer clocks in comparison, malformed finite-pose
rejection, future/prefix control construction and quaternion sign handling.
They never run a fake estimator or substitute an analytic pose.

Reproduction commands and pinned rights are in the experiment README and
`THIRD-PARTY-NOTICES.md`. Only original code, exact patch, licenses and derived
aggregate hashes/outcomes enter Git. No binaries, camera frames, authored
feature/pose/time-series rows or GT are included. A successful later authored
native/WASM comparison would still be ideal calibrated simulation evidence,
without physical/native/stock-Go positioning qualification.


## Actual bounded stage-1 outcome

| Attempt | Actual result | Recorded run wall | Original-window elapsed |
| --- | --- | --- | --- |
| 1 | Estimator + landmark objects; Clang syntax failure at absolute QR | 267.240 s | 267.240 s |
| 2 | Reused objects0/1; absolute QR compiled; same syntax failure at absolute Schur | 139.665 s | 603.877 s |
| 3 | Reused objects0/1/2; absolute Schur, linearization factory and relative Schur compiled; `ba_base.cpp` timed out | 213.209 s | 900.044867 s |

The deadline terminated unit6 with SIGKILL/exit-9; the build driver returned1.
The 0.044867 s excess is measured termination/recording overhead, not a newly
allocated compilation window. No more compilers were launched. Complete attempt
exit and an all-matching-process scan confirmed no remaining estimator compiler
before the lane was released. Per-stage command, exit, timeout and log hashes,
previous attempts and source/tool freezes are retained in `results/build.json`.

The six reusable objects total 970,591 bytes outside Git: main square-root VIO
estimator, landmark block, absolute QR, absolute Schur, linearization factory and
relative Schur. Each has a verified full compiler/source/header/shim/dependency/
flag identity and object digest. Cache migration from attempt1 verifies the old
preparation/source/object identities before changing its bookkeeping key; no
numeric recompile was substituted for preserving completed work. The external
artifact tree was 1,440,009 bytes at bounded stop, under its 512 MiB limit.

The selected fourteen upstream headless units plus fmt and the authored driver
need sixteen objects in total. `ba_base.cpp` is the first unfinished unit.
No inference is made that the remaining compilation/link/import/runtime steps
are impossible; they have not completed. None of the five estimator cases ran,
and no event, native pose-reference or truth rows were accessed in this stage.
Consequently there are no camera-query, accuracy, numeric parity, causal-pose or
physical performance results from this estimator port yet.

After the compiler stopped, independent source review identified three future
tooling guards: persist the first budget anchor and reject a retry missing it;
require nonnegative ordered host emission/receipt times; and require every case's
complete output target/count coverage (including exactly61 prefix outputs and
all121 future-mutation outputs). Those guards were fixed without another
compiler or estimator execution. Six cheap regressions bring final Python
controls to **17/17 passing**, with Python/Node syntax checks passing. A future
artifact-budget violation also returns nonzero. The exact actually executed
builder/preparation versions remain in `history/`; the final hardened scripts
have not been represented as an additional full build or numerical replay.

The new replay coverage guard keeps missing, extra, duplicate and reordered
output counts. It does not let a successful first61-state slice hide a missing
future tail. Current/past pose comparison still uses the predeclared tolerance;
no numerical result was read to select or tune those guards.

Reviewable aggregate hashes at stage1 recording:

| Artifact | SHA-256 |
| --- | --- |
| Final source patch | `f7361e4a8d48e58bd42b86e18e01e515155d04a38d14605b615bbcf7be9d8ce3` |
| Actual build history | `c84483247befadf953777bff19ae65e8d12eece5dd88d9a45642d799a98f0b5a` |
| Final prepared inputs | `68d1a75116fd72047eb555c4645a751659cfadb9abefb2f5bc556208760f93d5` |
| Source/object/log manifest | `d414e41705f0beebc2918f270acddae900f8dc582d5b4a2727e4ec05f55cb294` |
| Final tooling validation | `d717146203719eee660c517434a0abde2a0b283d18f24ebeab00c2893f5f858c` |
| Hardened builder (not a new build claim) | `528cf6e5b282795ffff647bc07ac70e8395376ec3404d3fde012fbb3b70f2e98` |
| Hardened replay (not executed on estimator data) | `8213d55824b84a83d6873a081df1d6b379d7d4aff5b839a3afa3cef7a5a16e1c` |

## Next executable stage

The owner-authorized parent Goal continues with a separately frozen incremental
stage2, with its own protocol/results and explicit additional bounded budget.
Stage1's original deadline, failures and outcomes stay immutable. Verify/reuse
exactly these six objects, compile only missing units starting at unit6, and link
the actual estimator. Reuse the same SDK, equations, calibration, five authored
cases, causality checks and parity tolerances; do not acquire data or tune math.
A new build stage must not masquerade as a reset of this original window.

The exact next unfinished compiler command is the final `compile-6` command in
`results/build.json`; it targets the unchanged
`source/src/vi_estimator/ba_base.cpp` and external `unit-6.o` with the pinned WASI
clang flags/includes. After a separately authorized complete build, execute the
fixed five-case replay command from the README. Keep its actual consumed-input
watermark separate from ingestion, its deferred receipt separate from live
latency, and all phone/native/metric-provider qualifications false or unknown.

## Stage2: actual full estimator WASM execution

The separately authorized incremental stage completed the real pinned Basalt
estimator and ran all five predeclared authored cases. This is an **offline
batch portability/parity milestone**, not a live estimator, phone accuracy result
or stock Expo Go/native provider qualification. Stage1's failed build, expired
budget and six-object evidence above remain unchanged.

Before execution, `protocol-stage2.md` froze the additional900s elapsed budget,
exact same source/tool/dependency/calibration identities, the same five cases and
unchanged numerical/causal thresholds. The parent production build and core
public replay explicitly released CPU before stage2 began. No SIGSTOP handoff was
used in stage2. On final build/replay exit, a matching-process scan found no
remaining compiler/host/replay child before releasing the next native frontend
compile. Independent preflight checked six original object identities, preserved
compiled controls, pending-false lifecycle guards and separate results/deadline.

The first stage2 attempt successfully compiled missing units6..15. Its final link
failed on driver15's `__wasm_lpad_context` and `_Unwind_CallPersonality` references:
the cached SDK has no real C++ unwinder. The exact linker failure and executed
helper source are retained. This was not classified as successful execution.

A parent-approved frozen compatibility amendment applies official Clang
`-fignore-exceptions` **only to driver15**, and the two tiny authored catch
controls. No math/fmt object0..14 changed: their full compiler/input identities
and object hashes were verified again. The original driver object is preserved
outsideGit, and only driver15's cache identity was invalidated/recompiled with its
extra flag explicitly included. The host/import allowlist is unchanged; no
landing-pad data, fake personality, unwind function or numerical fallback was
provided. C++ catch/recovery is unsupported and any exception is terminal.

Actual same-flag controls measured normal exit0; throw-inside-try/catch exit1 at
the host's unsupported-exception boundary; and malformed authored driver JSON
exit1 at that same boundary without timeout. A timeout/unknown failure cannot
qualify malformed rejection. No authored case/reference/GT rows were opened
until the complete module and these controls succeeded.

Final module SHA-256 is
`f42f6def28a5b4fd5770440fb3a35f4f232e3a3452638f37152dc4f8657dc91d`,
4,370,034 bytes. It exports `_start` and memory, imports15 WASI preview1 functions
and6 exception functions; the latter always throw a host error if invoked.
Memory remains64MiB initial/512MiB maximum,8MiB stack; batch/FIFO cap2048.
The second attempt lasted80.391s. **Original stage2-window elapsed746.366s**
includes its first failed attempt, inspection/amendment time, checks and retry,
within the separately declared900s. The original stage1 window was never reset.
Actual source hashes stayed unchanged during each attempt and numerical replay.

The five fixed Node/WASI processes and aggregate comparison stage finished in
7.709s total, including process/JIT/file I/O and scoring, excluding earlier input
preflight/staging. This is neither process CPU timing nor mobile/live speed.
Every process exited0 and no case timed out. No result-selected tuning occurred.

| Authored case | Outputs / expected | Support-eligible | Maximum native position difference | Comparison |
| --- | --- | --- | --- | --- |
| Stereo |121/121|120|9.797e-15 authored metres|Pass|
| Mono |121/121|120|2.065e-14 authored metres|Pass|
| Empty visuals |121/121|0|0|Pass; finite output alone is insufficient|
| Stereo prefix |61/61|60|Not a native accuracy comparison|First61 poses/components identical|
| Changed future |121/121|60|Not a native accuracy comparison|First61 poses/components identical|

All545 expected outputs were emitted with zero missing/extra/duplicate outputs,
source-target mismatches or contract/category violations. The three native
comparisons match all363 target/consumed-IMU/source-epoch/frame/support/qualification
categories; orientation diagnostics report0degrees and sign-invariant quaternion
component differences at most9.011e-16. The two causal comparisons have exactly0
position/quaternion component difference for the first61 queries. Full121-query
future coverage is checked even though only the fixed61-query prefix is compared.
Future IMU changes begin strictly after the prefix's consumed lookahead boundary;
future camera observations are removed after query61. No earlier output was
backfilled from a later pose or fitted to truth.

The authored inputs have ideal persistent features, known generated calibration
and synthetic timing. Position differences above measure **native/WASM numerical
parity**, not real positioning accuracy or calibration observability. Empty
visuals still emit finite states yet produce0 support-eligible states. No GT was
read by the estimator or scorer, and no fit/metric alignment was used. Physical
up, camera acquisition/native build and sensor-to-host mapping remain unknown;
`native_qualified_position` is false in every output. Phone yaw/walking direction,
floor/page registration, customer plans and live viewer position remain unqualified.

Deferred worker completion still consumes a bounded full batch before draining
outputs. Actual consumed source-clock watermarks differ from ingestion, and
emission-time state copies differ from later host receipt. Neither elapsed time
nor prefix invariance makes this a live target-at-a-time backend. Normal C++
exception cleanup/recovery remains explicitly unsupported.

Reviewable stage2 hashes (`results/stage2/`):

| Artifact | SHA-256 |
| --- | --- |
| Protocol | `3b5fcded30041b788e3a80496c1384d964920a49f9026f11547e60013a31aea0` |
| Driver compatibility amendment | `755409689b65b57ef2ccb6e8ef5cfeb2a5569fed5afbfdf401881dddb4eb5acd` |
| Actually executed final helper | `a9f27a031fe2ceb57c70e84d8a556f11290f348dfd04c0d2bbb7943ee04034c0` |
| Full build history | `512b1dd54598607040a218ad06c4395a20b11972ba05469348fd233dcd679f48` |
| Actual five-case aggregate | `6420707de8a5a7bcf85ed9bc7f58d0acf3ef3bee9bcd10a7b87f0eb105883de8` |
| Source/object/log/aggregate manifest | `96db9b61855ec7b032c98b0023b49a0faac315d748b95193e5acaca5faf5a630` |

Final cheap Python tests are22/22 passing (17 baseline +5 stage2 guards), with
Python/Node syntax checks. Independent source/preflight review and real compiled
controls are distinct evidence; numerical replay is a single frozen actual run.
Only source/licenses/patches and aggregate metadata/hashes are committed. Actual
binary objects/module, authored feature/pose/reference rows and verbose runtime
logs remain outsideGit. The parent is investigating the separate browser WASI
host lane; this stage did not execute a browser, phone or Expo release.

The next source task is a genuine incremental worker/pump: preserve original
worker state across camera targets, yield safely without consuming unavailable
IMU, bound queued inputs/output and separate ingested from consumed clocks.
Prove epoch reset, no-data yield, target-at-a-time prefix/future invariance and
actual native/WASM parity before connecting it to the live viewer. The deferred
batch adapter remains the immutable baseline, not a hidden live implementation.
