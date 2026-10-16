# Frozen bounded full Basalt WASM port attempt

Declared before reading authored event/output rows, compiling, or executing this
port. Base f3408aa. Allowed paths: this experiment and its separate result report.
No downloads, new datasets, customer/private traces, hardware tests, publication,
phone/QR/native/source-cache mutation, or paid tools. Original MIT harness and
serial adapters; retain Basalt BSD-3-Clause and existing dependency notices.

Inputs are the pinned read-only source/cache in basalt-runtime-external:
Basalt0f3b2b52c807f70ff4e2973ce253c73329eea7bc;
headersaa441ba3e51050c47ba1902537792a2e4db7e43d; exact existing Eigen5.0.1,
Sophus1.24.6, cereal1.3.2, fmt11.1.4, json3.11.3, magic_enum0.9.7 archives and
extractions. Verify archive digest and extracted regular-file digests. Reuse
read-only WASI SDK27 archive b7d4d944c88503e4f21d84af07ac293e3440b1b6210bfd7fe78e0afd92c23bc2,
and the already built original native authored estimator's outputs. No native
backend rebuild or dependency acquisition. All binary/data/build output stays in
/workspace/scratch/basalt-vio-wasm-external, outside Git.

## Scheduling adaptation, without changing estimator equations

Patch only an external verified copy. Replace the SqrtKeypointVioEstimator worker
launch with storing that same complete lambda in std::function; maybe_join moves
and executes it once synchronously. No std::thread emulation. Leave the lambda's
initialization, calibration, preintegration, measure, optimization, triangulation,
robust loss, keyframes, square-root marginalization and thresholds unchanged.
Retain the raw-IMU-pop and pre-state-push metadata observer hooks exactly in effect.
Hash and save original/patched files and unified patch. Assert the complete
measure-and-later source suffix is byte-identical except the observer hook.

Original MIT serial TBB compatibility adapters execute each original range body
once over its complete ordered range, with the original initial value/reducer.
No observations/iterations are dropped and no numerical return value is faked.
This is a legal serial partition of the existing range algorithms, not a promise
of bitwise equivalence to every parallel reduction tree. Queue operations use
FIFO ownership; hard cap2048 objects, enforced capacity, overflow and underflow
abort explicitly. The authored harness raises its input/output capacity to2048
before loading at most2048 events and defers output draining until batch finish.
It removes only receiver-thread/mutex/atomic plumbing; input validation, support
gates, calibrated data, numerical inputs and outputs stay unchanged.

This is bounded offline batch scheduling, not incremental/live VIO. Queued future
rows do not authorize future consumption: record exact raw consumed-IMU time at
actual pop and target at actual state emission. Emitted state is a copy at that
point, never a revised/future-backfilled pose. Sensor/host mapping remains null;
record actual host steady emission/receipt, explicitly including deferred drain.
Logical IDs and calibration are the existing ideal authored fixture only.

## Tools, caps and failure policy

One compiler at a time, after tracking_core_review's frontend and
activity_replay_review's component build release. Additional total compiler/link
wall budget900s; each process <=150s, final link <=90s, cheap shim controls <=10s.
Use existing WASI clang++, C++17, -O1 -g0 -DNDEBUG,
BASALT_INSTANTIATIONS_DOUBLE and EIGEN_DONT_PARALLELIZE, -fwasm-exceptions;
compile the exact fourteen headless source units and fmt format.cc plus adapted
authored driver. Initial64MiB/max512MiB WASM memory,8MiB stack; module<=64MiB,
all experiment artifacts<=512MiB, selected input files<=32MiB, each output/log
file<=16MiB. No browser, extra SDK/libc++ build, threads or shared-memory feature.
Run actual compiled command modules with Node24 built-in WASI preview1 and empty
WASI environment. Preopen only each staged event/calibration/config directory;
never mount truth or native output into the estimator runtime.

The cached SDK lacks normal C++ throw/unwind support. Compilation may name only
an explicit checked exception ABI allowlist. Host implementations of those names
must hard-fail if invoked; they never supply a value, fake unwind/catch or replace
math. Reject every other unresolved/unknown import. An authored throw control
must abort through that path. SDK stdlib fail-fast paths may abort too; neither
counts as estimator success. Initial exception/serial controls <=30s compile
inside900s; no full estimator result may be inferred from them. First failed
stage is retained and exits nonzero. At most three mechanical compiler-driven
compatibility amendments, frozen/hashed before each retry, reuse only objects
with unchanged full build-input identity. No equation, calibration, data,
threshold or parity-tolerance tuning. If nontrivial dependency/runtime support is
missing, stop and preserve the executable next task instead of faking it.

## Fixed authored executions and comparisons, only if build succeeds

Total actual WASM runtime120s, each case<=30s; five cases only:
1 existing stereo+IMU events; 2 existing mono+IMU events; 3 existing empty-visual
stereo+IMU events. Each has121 camera queries over6s at20Hz and200Hz IMU, using
exact existing tumvi_512_ds_calib.json/config. No truth reader in candidate.
4 stereo prefix through first61 camera queries, retaining exactly the first IMU
strictly beyond its final target (expected raw lookahead2.5ms).
5 full stereo events with only camera observations after query61 removed and
only IMU after that prefix consumed watermark changed by +0.25 x acceleration.
Past inputs and raw times remain byte-equivalent values. These are explicit
future-input causal controls, not new device/dataset validation.

Compare unmodified three cases to existing original native outputs at exact
integer source targets; require identical target/count/consumed-watermark/
revision/finite/support-eligibility categories. Report numeric differences;
authored cross-runtime parity tolerance1e-3m translation and0.01degree rotation,
never physical positioning accuracy. Quaternion scoring is sign invariant.
For both prefix controls compare first61 emitted states to unmodified stereo:
exact target/consumption/support/revision categories and max absolute position
and sign-invariant quaternion component difference<=1e-10. Ignore unrelated
host clocks for numeric parity; keep and report their provenance. No future truth
fit, scale/origin adjustment or last-state anchoring. Empty visuals must produce
zero mechanically eligible positions even if finite states emerge.

Retain build/exception/queue/import/runtime/causal/parity failures and all missing
outputs; no post-result tuning or silent subset pass. Derived aggregates, source/
patch/runtime/input/output hashes only in Git. No raw image, feature, pose or
trajectory rows, binaries or GT. Native/Go/camera/walking/metric provider
qualification remains false/unknown regardless successful authored WASM math.
