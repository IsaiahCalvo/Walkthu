# JSfeat current identities into original Basalt: pre-data protocol

Frozen before this lane reads sensor rows or executes public data. This is an
additive integration variant of the already known room1 regression, never an
untouched accuracy benchmark. No original baseline file or configuration changes.

Reuse the CC BY 4.0 TUM-VI room1 calibrated EuRoC 512_16 export at
/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16.
Archive SHA256 20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f.
No acquisition, installation, customer input, app release or phone execution.
Only our wrapper source and derived aggregate counts/hashes enter Git. Original
images, index/IMU/GT rows, feature coordinates, poses and runtime logs stay external.

Use ACTUAL unchanged experiments/visual-features/tracker.js and
feature-observations.js, with their pinned JSfeat code. Their thresholds, max80
current IDs, reseed/loss and repeated-pixel behavior stay unchanged. Use original
Basalt0f3b2b52c807f70ff4e2973ce253c73329eea7bc and headers
aa441ba3e51050c47ba1902537792a2e4db7e43d; reuse existing instrumented static
backend with only original raw-consumed-IMU/emission metadata observers. A small
new native wrapper receives exactly current JS adapter IDs/coordinates and feeds
OpticalFlowResult into SqrtKeypointVioEstimator<double>. No replacement frontend,
stub estimator, changed solver or tuned threshold. Source hashes are frozen in
source-pins.json before any sensor execution; runtime hashes added before run.

Three cases fixed now: entire camera0 sequence causally retain first image, then
only when raw source time minus last retained time >=125000000ns; nominal whole
sequence, empty pixels first121 retained images, repeated first-image pixels
first121 retained images. No result-selected prefix/retry. All cases use160x120.
Decode uint16 512x512 PNG using existing OpenCV4.12 Python; convert float64,
INTER_AREA resize160x120; clip(floor(value/256),0,255) into uint8. Pixel centers:
x'=(x+.5)*160/512-.5,y'=(y+.5)*120/512-.5. Shipped DS fx/fy scale separately,
cx/cy use same pixel-center map; xi/alpha and extrinsics unchanged. This differs
only in decoder version from original C++ OpenCV4.10 baseline and must be stated.
No future image for a past feature; frame processing remains source order.

JS receipt/presentation envelopes are SYNTHETIC source-replay plumbing: source
elapsed ms +1, explicit synthetic semantics, stable source scope/frameId, separate
callback ordinal, no nativeFrameId, captureClock or mediaClock. Never label them
native or host acquisition. Full raw source ns stays decimal text/BigInt until
native int64; relative float ms is only frontend synthetic plumbing. Preserve
adapter-ingestion readAttempt separately from actual backend consumed raw IMU ns.

Read author-calibrated exported gyro/accel/source timestamps unchanged. Zero only
shipped calib_accel_bias/calib_gyro_bias affine parameter vectors to identity to
avoid double correction; original online estimated biases remain enabled. Known
K/extrinsics are dataset-only, never phone calibration. Release actual first later
raw IMU to backend unchanged, retaining <=10ms lookahead and <=20ms maximum popped
IMU gap gates. No target-time-only/current-position claim or sensor/host map.

Support gates unchanged: >=30 current unique IDs, >=30 shared previous IDs,
bbox ratio>=.05, source camera gaps<=250ms, finite pose, monotonic target,
revision0, actual consumed IMU target..target+10ms, popped IMU gaps<=20ms,
steady emission<=receipt. Empty/repeated transformed pixels are invalid. Source
invalidity or support loss after initial support latches unknown; no new origin.
Native-qualified counts always0. Integration execution is not observability or
phone accuracy. Preserve all failed/missing/revised/nonfinite/unsupported counts.

Candidate API sees staged camera/features and original IMU only, no truth path.
All candidates must exit before independent original evaluate.py scorer opens
truth. Reuse exact frozen evaluator hash and its authored dependency, nearest
past<=20ms, first-emitted-origin only, no scale/trajectory/endpoint fit; invalid
first origin means all residuals unscorable. No retuning after results.

Budgets: external disk<=128MiB new staged/runtime artifacts (existing data/build
excluded); no new dependencies. JS/preprocessing<=120s total; new native compile
ONE attempt<=180s, one compiler job, only after compiler owner explicitly releases
full WASM attempt; candidates<=180s total. No original backend rebuild. Exceeding
caps records failure and leaves work reviewable, never silently raises a cap.
Authored unit tests before public data; fresh external run directory, pending
receipt before execution, source/runtime verification and hashes; scorer after
all exits. Local undistributed native dependency closure may contain GPL Poppler;
no native binary or dependency is shipped into product.

Pre-data audit amendment (still no sensor rows read): failed build/contract actions
exit nonzero and replace pending receipts with explicit failed status; exhausted
budgets cannot spawn children. Enforce32MiB per child-written file using RLIMIT_FSIZE
and reserve32MiB before each runtime child,64MiB before a compile phase, within
128MiB aggregate new disk. Whole source index<=20000 and selected camera<=1500;
excess fails the whole sequence without truncation. Verify every207 original
runtime-freeze leaf and exact clean original source/header Git pins before and
after compilation/replay. Initial sourcefreeze and audit findings are retained.
