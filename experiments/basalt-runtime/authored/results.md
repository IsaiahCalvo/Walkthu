# Executed Basalt calibrated feature+IMU smoke

The pinned original Basalt visual-inertial estimator now executes a consistent
calibrated authored trajectory with stereo+IMU and explicit monocamera+IMU. This
advances beyond a component compile and the previous empty-input probe. It does
not establish phone positioning, visual frontend performance or observability.
The empty-feature control still emits finite states; consumer eligibility must
remain separate from the presence of a state.

Initial stageA commit548490ff39d1ce569c78c0c0d99c95a6a6af8993 and its report,
source pins, failed stock builds and validation artifacts remain unchanged.
Scoped MIT licensing is additive for original Walkthu wrapper/harness code only;
BSD Basalt, MPL Eigen and other dependency/data notices remain separate.

## Frozen method and actual execution

Protocol SHA256 `cdd6a061e0978a8de63b3da03c058347bb0ce77e55ec9597433d51b4f1bc6b91`
was saved before authored sensor/truth generation. No public sensor dataset was
acquired. All three cases use6s,121 image targets and1202 IMU events: images20Hz,
IMU200Hz, explicit off-grid2.5ms image times. The first1s is stationary, then the
fixed analytic translation/yaw excitation begins. Raw simulated IMU is generated
by inverting the shipped affine calibration, with reconstruction checks.

Use original Basalt0f3b2b52c807f70ff4e2973ce253c73329eea7bc and basalt-headers
aa441ba3e51050c47ba1902537792a2e4db7e43d. Exact shipped tumvi_512_ds_calib.json
and tumvi_512_config.json hashes are in results/replay.json. Mono truncates the
camera calibration to camera0 only; it has no stereo observations/baseline.
The known189 static landmarks produce378 stereo observation keys or189 mono
observation keys per image. A support key is (camera index,landmark ID); stereo
may count the same landmark twice. These are exact noiseless projected pixels
and perfect persistent IDs, not an executed image detector/tracker.

Generator, actual estimator driver and independent scorer are separate. Only
input events/calibration/config/output paths reach the estimator executable;
it contains no motion/GT function or truth reader. The scorer opens truth only
after the candidate exits. It uses the first emitted state as the sole origin
anchor, never a later finite state/restart, and no trajectory/scale/endpoint fit.
Unsupported outputs break consecutive-step scoring. Clock/revision/target-order
violations are excluded even if an output reports support eligibility.

The instantiated library includes the original estimator and linearization code,
double precision, -O1 -DNDEBUG, no fast-math, one TBB thread and no Eigen internal
parallelism. The existing subset still excludes image frontend, GUI/rosbag and
the GT-loaded upstream runner. GNU C++14.2.0,CMake3.31.6,Ninja1.11.1 build
commands and their full51-entry compilation database are retained.

## Actual results

| Case | Emitted / finite | Mechanically supported | Translation RMSE / max (m) | Rotation RMSE (deg) |
|---|---:|---:|---:|---:|
| Stereo+IMU |121 /121|120|0.000034876 /0.000064659|0.0026934|
| Camera0+IMU |121 /121|120|0.000224729 /0.000664740|0.0109319|
| Empty features+same moving IMU |121 /121|0|unscored|unscored|

The120 supported nominal outputs span5.95s of this6s ideal-source fixture.
First nominal output lacks prior-frame shared IDs and remains unsupported. No
source query is missing; target order is strict. No revised target, malformed
output or clock-contract violation was observed. All three cases have **zero
native-qualified positions**. Tiny nominal errors are ideal calibrated simulation
results; they must not be advertised as real-phone or building accuracy.

All363 emitted states consumed an actual raw IMU sample **2.5ms later than the
image target**. The observer records the popped source time before calibration
or upstream temporary timestamp substitution, and records emission immediately
before queue push. This is delayed online causality at the observed consumed-source
watermark, not target-time-only/current-time or zero-delay positioning. Original
IMU source timestamps are untouched. Sensor-to-host mapping and native capture
build/exposure/frame-clock/extrinsic qualification remain null. T_world_imu maps
IMU-body coordinates INTO the local world; output metadata says world-from-IMU.
Host emission→receipt maxima were1.823ms stereo,5.176ms mono,1.018ms empty; these
queue intervals exclude algorithm processing and are not sensor/phone latency.

The empty-feature counterexample matters:121 finite states still do not prove
visual support, full observability, a current physical location or indoor
reliability. The fixed consumer gates are deliberately only synthetic mechanical
support. There is no native provider integration or walking/up/floor claim.

## Budgets, failures, checks and exact artifacts

The separate authored build stage had its own900s serial budget after the earlier
checkpoint; this did not retroactively extend stageA. Initial complete build
succeeded in705.362361s. Independent review caught inverse/ambiguous frame wording
in our metadata only. The original successful snapshot remains in build-outcome;
a separately logged one-object correction took29.301865s using the same remaining
budget. Total734.664226s, both builds exit0; no math/threshold change.

The first replay invocation failed preflight before generating inputs: a repository
parent-depth mistake rejected an external sibling prefix. Its exact traceback is
retained in replay-preflight-failure.log. The guard was fixed and regression-tested
before any authored generation; it now accepts the external sibling and rejects
repository/descendant paths. Final generation and candidate exits are all0.
Combined candidate execution2.685109s of the separately declared120s replay budget
(stereo1.226847s,mono1.425810s,empty0.032452s). No parameter tuning or nominal replay
rerun followed the result.

Ten scorer/harness tests pass. They cover first-origin nonfinite/missing truth,
known first-origin rotation composition, retained error after unsupported input,
invalid native qualification, retrograde/duplicate/delayed outputs, incomplete
killed output retention, nonzero child/source-integrity failure status and external
prefix isolation. Independent read-only review verified the observer against the
exact original, source/header cleanliness, analytic acceleration, integer timing
and scoring fixes before replay. Final aggregate review is recorded separately.
No app checks ran: only isolated experiment files changed and app dependencies
are absent here. This is not a replacement for actual viewer/phone integration.

- `results/replay.json` SHA256 `f801700ea50533c03fc8a8a4824b504489b380b6a0301f3c48f38c62ff33baa3` contains input/output/truth/binary/config hashes, source query/error/status aggregates and actual commands/exits.
- `results/build-outcome.json` and `results/ready-build-outcome.json` preserve both compiled source snapshots and bounded build history.
- `results/compiled-commands.json` preserves exact commands/compiler/tool/source commits; original external Git trees are clean.
- Metadata-only `consumption-observer.patch` SHA256 `1ab03481c744af16a823317ba4eb0e6339aac61c8fe023b4005660df76ef5df2`; original sqrt source SHA256 `141dc9747dfb60e19e8ab93eab3b5600a6bb95fc249afdd5e15f4d844276c5c9`; external instrumented copy SHA256 `7ecdcf51646b59d31b9553f9ae31077b2cdde43be7f73c5171120c492e7a3b3c`.
- External raw event/truth/output/upstream runtime stdout files stay outside Git. No image/sensor/pose/time-series rows are committed or uploaded.

## Reproduce and next executable task

With stageA's pinned external dependencies present, prepare the instrumented copy,
run authored/build.py, then use that successful final-source build-outcome as
ready-build-outcome before running replay.py with the external prefix. The
correct_frame_label.py command is retained only to document this execution's
historical old-label→correct-label transition; a fresh build of the final source
already has the correct label and does not require that incremental transition.
Use /workspace/scratch/rgbd-odometry-venv/bin/python for the recorded NumPy2.2.6
scorer or an equivalently pinned external environment. Inspect commands in the
manifests rather than importing truth into a general dataset runner.

The next task is actual image-frontend execution on a licensed public sequence,
including mono at original source times and separately fixed <=8Hz160x120 input.
The untouched-room1 source/budget/causal transform/scoring plan is persisted in
next-public-replay-protocol.md SHA256
a5348f38ed057cd0a3c9e9078a8283358c8b4162582fc5050d64a73f2767eb9e.
Freeze final frontend code/support gates before acquiring/opening sensor rows.
Known dataset intrinsics/extrinsics/exposure remain conditional assumptions;
stock Go's native camera/IMU provenance is a separate acquisition dependency.

Primary-source inspection narrows the frontend build task: original optical_flow.cpp
instantiates frame-to-frame/pattern51 under the shipped config, and its tracking
headers reuse current Eigen/Sophus/TBB dependencies. Original utils/keypoints.cpp
adds OpenCV features2d/imgproc and OpenGV includes. Resolve/pin/license-audit that
free native dependency subset (or explicitly declare a separately versioned
frontend variant) before claiming the real upstream frontend built. Do not use
the full stock GT-loaded dataset runner just to obtain image loading.
