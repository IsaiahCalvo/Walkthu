# Predeclared chronological observed-backend comparison

SOURCE ONLY, UNRUN. No replay/tests/compile/assets during the parent's all-CPU APK
build. This protocol is a new offline investigation; the failed real-browser
latency runs and prior80 negative remain unchanged. No production opt-in.

## Fixed question and duration

Compare original baseline, prior future80 replenishment and new future60 quota
on the SAME first601 chronological camera0 samples of cached TUMVI room1 (about
30s at author20Hz), plus a fresh first301-prefix run for EACH method (about15s).
These counts are chosen before reading additional pixels/IMU/GT for this lane,
extend beyond the near-stationary first6s, and include the earlier known count-
support failure around7.9s. No GT/motion-based segment search, relocalization,
threshold/model tuning, stride/drop of source camera samples or chosen seed.
This is a known development regression, not heldout or guaranteed to contain
enough walking excitation. No new public sequence or customer data is needed.

Each method also gets one empty frame and two frozen frames, matching the
actual public pipeline's terminal source-failure behavior. All12 cases have
fixed denominators from startup. Empty/frozen must produce zero candidates and
an actual source-failure poison/retirement witness; do not pretend a poisoned
engine processed a further121 frames. Missing/unexecuted rows remain explicit.

The sole frontend delta is tracker class selection. Baseline/default source
stays7b474021; known80 helper stays06efa027; quota60 source is65954be. Initial
seeding80, FAST20/cache discipline/spacing8/border12, LK/FB<=1/min8/.5ratio,
exact identity adapter,30current/30shared/.05area,8mature LMDB landmarks over3
supported transitions, optimizer/source/clock/revision/loss gates all remain.
No automatic restart, new-world reset or candidate continuation after sticky
loss. Later graph observations do not clear the provider's loss latch.

## Actual reused estimator and source transformations

Use actual built observed Basalt module922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f
and original83,249B host8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223.
JS confirmed this host/ABI supplies all graph/solver/clock fields used by the
current65-tested shared leaf; no new ABI, compiler or bundle is needed. Direct
Node host calls process actual rawIMU→camera→one pump; no numeric stand-in.

Original profiles producer supplies uint16 512x512→float64 INTER_AREA320x240→
floor(/256) gray8. Its independently verified C++ calibration rule is retained:
fx*=320/512, fy*=240/512, cx=(cx+.5)*320/512-.5, cy likewise. DS xi/alpha and
camera0 T_imu_cam stay unchanged; use only camera0 intrinsics/extrinsic and
resolution. Corrected author-export IMU affine calibration is identity, as in
the prior qualified public source path; do not double-correct raw values.
This is provided dataset calibration, never inferred phone calibration.

Reuse original observed producer's exact int64 parser and raw paired IMU batching
through the FIRST strictly-later source row for each target. No interpolation
or host-offset guess. One producer frame is decoded, processed and persisted
before ACK permits decoding the next. Exact rawsource ns, available/ingested
source ns and actual backend consumed ns remain distinct. Enforce matching
consumed output/diagnostic, target<=consumed<=target+10ms, consumed<=available,
maximum consumed raw gap<=20ms, source/frame/handle/revision and receipt order.
Frontend elapsed ms is explicitly synthetic source-replay plumbing; actual
source clocks remain strings/BigInt. Pixel coordinate frame stays stable while
capture_id changes per image. Each independent case has a fresh actual process,
host, estimator and gate; full/prefix declare the same method-specific scope.

## Causality, outcomes and limits

Full601 vs independent301 must match ALL301 raw inputs/current IDs, source/
consumed clocks, poses, frame/world/instance identity, graph/solver metadata and
provider states/candidates exactly. Only named actual host emission/receipt
times are omitted, recursively. Full/prefix counts are checked completely;
truncated matching arrays cannot pass. Reference data is never opened, and no
translation/heading/floor score is computed here.

Report every method's frontend states/reasons, actual observed-packet counts,
top-up additions, original count/area support, nonempty pre/post LMDB graph,
optimizer attempts/convergence, conditional-candidate counts/indices, first
sticky loss and source rejection. Actual observer packets and diagnostic poses
stay external. A larger pool, converged optimizer or candidate count alone is
not physical accuracy, carry heading, verified inliers or same-world recovery.
This study measures offline causal software availability. Direct synchronous
Node calls cannot establish the real browser900/1000ms or250ms UI gates; timing
is reported separately and liveLatencyQualified staysfalse even on completion.

## Bounds, source evidence and next executable commands

One serial Node case+Python producer at a time, CPU2, OpenCV/BLAS threads1. Whole
supervisor<=600s:590s alarm/execution,10s cleanup; external safety timeout610s.
Per nominal90s/prefix60s/negative15s within the same remaining budget. No retry
or budget reset. Incomplete cases remain failed/unknown; no result-based gate
or source changes. Native APK/backend math are not rebuilt. Requires explicit
parent CPU handoff; current source checkpoint grants no execution by itself.

Raw row<=1MiB/file32MiB (inherited OS RLIMIT_FSIZE for Node and producer);
refuse another case if existing attempt files exceed384MiB, reserving room for
at most96MiB of that case's three capped raw/log files plus bounded summaries
and calibration. Thus whole output budget512MiB; no claim of filesystem quota.
one76800B image and bounded reader<=327680B, module64MiB initial/512MiB maximum
memory; Node JS heap cap256MiB (not a whole-process RAM quota). Keep>=2GiB free
before each case, never delete other runs/sessions. Input image file hashes
are checked around decode; existing verified archive is not rehashed. Fresh
per-attempt output, pending/false12-case receipt, preserved timeouts/errors,
source/tool/module/host/calibration/index identities before/after, fresh Linux
subreaper and exact owned-child cleanup. No network, download or new dependency.

First execute new authored source/denominator controls and retained4 quota
controls under a separate bounded source-check slot; do not borrow earlier4
passes for changed driver code. `long-contract.test.mjs` covers unchanged DS
tail/extrinsic and host-time-only parity. `test_long_run.py` covers601/301
denominators, future-tail independence and first mismatch. Original8 legacy
controls remain a pre-public check from protocol.md. They are not claimed run.

Then, only after source checks and CPU handoff, exact comparison command:

```sh
timeout --signal=TERM --kill-after=5s 610s python3 experiments/jsfeat-replenishment-quota/long-run.py --plan-sha256 LONG_PLAN_SHA --output /workspace/scratch/jsfeat-replenishment-quota-external/FRESH_UUID
```

`long-plan.json` supplies the concrete caller hash, exact executable paths and
source/runtime pins; no unspecified module URL or external build step. The
source-only publication records its SHA. No source rows/coordinates/poses/GT,
images, bytecode or binaries enter Git; aggregate metadata/hash evidence only.
TUMVI dataset attribution/CC BY4.0 and pinned original JSfeat/OpenCV/Basalt/WASI
licenses remain as documented in the reused experiments. New orchestration MIT.
