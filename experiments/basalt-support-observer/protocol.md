# Original Basalt support/status metadata observer: fixed authored controls

Freeze source/ABI/method before this stage generates or reads authored event/pose
rows. Existing room1, original/grid11/JSfeat/other results are immutable known
regression evidence. This stage uses no public sensor replay/new data download:
only the existing licensed deterministic authored generator, unchanged source
calibration/noise and original VIO math/config. No required survey, owner walk,
paid tool, AI, app/Expo/QR/production change or customer input.

Goal: implement and execute a metadata-only CPP observer of actual current
landmark graph and optimizer outcome, not turn raw finite states/point counts into
a tracking-health/observability claim. Source already emits finite states with
empty visual input. No current or future provider confidence gate is changed.
All native-qualified counts stay zero; existing loss latches remain unchanged.

Pin original Basalt0f3b2b52c807f70ff4e2973ce253c73329eea7bc and headersaa441ba3e51050c47ba1902537792a2e4db7e43d,
original sqrt_keypoint_vio.cpp SHA141dc9747dfb60e19e8ab93eab3b5600a6bb95fc249afdd5e15f4d844276c5c9.
Read-only original source/cache stays external. Generate a new metadata-only copy
in this stage's external prefix, retain exact patch/reconstruction proof/BSD3
notice. No derived class/header/math/source-cache modification. Reuse original
native archive members unchanged except the one observer CPP object. Prove exact
other-object identities; actual compiler/flags/build/linked source hashes logged.
Original harness only scopedMIT, dependencies keep their terms. No OpenCV required.

ABI v1 uses weak synchronous C callbacks keyed by estimator instance plus exact
source target time; each payload is copied by consumer before callback returns.
No native pointer address is serialized as identity. Consumer assigns an explicit
local instance/session epoch; unknown/missing/order/overflow statuses remain
explicit. Old raw-IMU/emission hooks retain behavior; new owner-keyed variants
preserve actual raw consumed clocks before calibration/retimestamp and emission.
No host-receipt/acquisition mapping is invented.

Graph observations have two distinct phases:
- Existing graph after current landmark observations are registered but BEFORE
  keyframe creation/triangulation/optimization. Actual current observed internal
  lmdb IDs and host(time,camera) links are collected directly.
- Current graph AFTER optimize_and_marg, before output state queue push. It may
  include newly triangulated landmarks and exclude marginalized ones. Do not
  conflate it with pre-existing metric support or recovered world continuity.

Per-camera observation keys are retained, then unique IDs counted once in consumer.
Source frontend IDs must be<=INT32_MAX: original measure narrows size_t→int.
Out-of-range/duplicate/malformed keys are rejected at experiment input boundary;
observer also records invalid/unrepresentable keys fail-closed. Collector explicitly registers at most4 active instances,128 pending frames each,
128 linearizations/frame and4 queued emission revisions/target; draining/joining
and retiring precede address reuse, with a new local source epoch. Graph arrays
are bounded4096 observation keys; overflows explicitly incomplete/unknown, never
silently truncated into complete support. No coordinates are needed in graph ABI.
Do not use out_vis_queue.point_ids: upstream get_current_points pushes1 for every
landmark. Host/ID links are software graph associations, not physical-inlier proof.

Optimizer callbacks expose begin(attempted or warmup-skipped), each actual
linearization numerical-validity/error result, and finish(actual converged,
terminated, iteration/rejection counts and bounded source reason). Warmup or
missing begin/finish is unknown, not success. Actual linearization iteration indices start at0 and then increase strictly
(gaps allowed for backtracking); finish iteration count is greater than the last.
Source convergence implies terminated=true and at least one accepted step. Prior
bridge callback faults are captured at emission, failing metadata complete closed
without allowing later faults to rewrite earlier emitted snapshots. Known solver
failure can still be complete diagnostic data; it is not tracking health.
Convergence is not observability:
Huber weighting is configured, separate hard outlier filtering remains TODO;
prior/IMU/damping can regularize a system without current visual support. No
Hessian/condition/covariance/physical inlier label is fabricated.

Fixed six authored cases, each original6s/121camera/1202IMU schedule with off-grid
camera targets and2.5ms next-IMU lookahead. Original generator/header/calibration
hashes frozen. Nominal stereo and nominal mono; mono empty throughout; mono
observation drop camera indices40..49; mono same drop then disjoint software IDs
for index>=50 (offset1000000); mono same drop then recycled/permuted IDs>=50
(id+97 modulo189). Feature coordinates/source times/IMU stay unchanged by ID controls.
Only cases explicitly declared change these feature observations. These are
controlled synthetic graph counterexamples, not a real-image/phone benchmark.
Never reuse truth as a candidate argument, restart anchor or eligibility input.

Actual tests check metadata lifecycle/order, per-instance epoch separation,
unknown warmup/missing optimizer result, integer-ID bounds, graph duplicate/size
handling, phase distinction and unchanged patch mathematics. Separate malformed-ID/fractional-clock admission probes must fail before any
estimator event, with their actual runtime included in the60s budget. The six
executed cases must retain all outputs/failures and prove that count/solver metadata alone
does not promote empty/drop/false-bridge trajectories. Their original raw
point-based/latch diagnostics are preserved; new graph/status data is diagnostic
only. No false bridge is labeled restored tracking, even if IDs/solver recover.
No tuning loop or gate relaxation after control/pose results.

New tool/data acquisition0B. Source preparation external only; native serial-j1
compile/link cumulative<=900s, six candidate runtime cumulative<=60s, failed
attempts count. Queue behind rootbrowser/incremental/OpenVINS CPU owners per
parent coordination; no shared-cache mutations or mid-orchestrator pause races.
Fresh runID/pending evidence and per-child exit/actual time protect against stale
success. All six candidates exit before any independent truth scorer is opened;
if used, scorer is first-emitted-origin-only, no future/global/scale/endpoint fit.
No raw event/image/IMU/GT/pose/coordinate/host-time rows in Git/messages; external
logs may contain original debug matrices and stay external. Commit only source,
notices, hashes, mechanical tests and derived aggregates, plus independently
reviewed actual results/evidence limits/next task. This stage alone does not
qualify continuous/native physical tracking or walking/floor inference.
