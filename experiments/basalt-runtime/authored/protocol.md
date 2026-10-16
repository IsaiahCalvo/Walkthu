# Authored calibrated Basalt trajectory: separately frozen stage

This is a new bounded task after checkpoint548490ff39d1ce569c78c0c0d99c95a6a6af8993,
not a retroactive extension of its900s build budget. Before generating/reading any
trajectory rows: at most900s additional serial -j1 build,120s total executed
candidate runs, no public sensor/GT dataset acquisition. Preserve the initial
empty-visual failure and all source/license/build history unchanged.

Use the same pinned original Basalt/header/dependency commits. The estimator
math remains unchanged. An auditable source observer records actual raw IMU
sample time immediately after pop, before calibration/temporary retimestamping,
and a metadata emission hook immediately before state queue push. Keep source
Git trees unchanged: produce a hash-verified instrumented copy and retain its
small patch/hash. No optimizer threshold tuning.

Generate input and truth in a separate process. The candidate executable takes
only event input, calibration and config paths; it contains no truth-reader or
analytic path function. Score output in a separate later process. Source/inputs,
outputs/truth/binaries/config/calibration all get hashes; only derived aggregates
and code are committed, no feature/pose/time-series rows.

Three cases, fixed before results: stereo+IMU, explicit one-camera+IMU with first
camera intrinsics/extrinsic only, and stereo with all visual observations empty.
The last retains the same consistent moving IMU and must have zero consumer
support-eligible poses even if the backend emits finite states. Stereo has a known
metric baseline; it cannot establish monocamera behavior. All real native/phone
qualification stays unknown and native-qualified-position count stays zero.

Authored shared source clock: integer nanoseconds, IMU200Hz from1e9ns; cameras20Hz
at1e9+2.5ms+i*50ms, i=0..120 (6s). Include IMU through the first sample beyond the
last camera target. Raw later IMU lookahead is expected2.5ms; observe it rather
than inventing same-target acquisition. Sensor-to-host clock mapping is null;
record host steady emission/receipt separately, no cross-domain age subtraction.

World is the authored initial IMU body frame with g=(0,0,-9.81)m/s². First1s is
stationary. For u=max(t-1,0): position=(.2*(u-sin(u)),.1*(1-cos(u))²,
.05*(u-sin(u))); yaw=.05*(u-sin(u)); use analytic derivatives for velocity,
acceleration and body gyro. IMU specific force=R_world_bodyᵀ*(a_world-g).
Generate raw IMU by inverting the supplied calibration's affine getCalibrated
map, not by applying an unexplained duplicate correction. Intrinsics/extrinsics
use exact shipped tumvi_512_ds_calib.json, configuration exact tumvi_512_config.json.
The synthetic world/camera/IMU calibration is known by construction; nothing here
establishes stock Go's unknown intrinsics/exposure/frame-clock/extrinsics.

Static landmarks:189 points from camera0's initial optical frame: depth2.5/4/6m,
9x7 grid x/z=.2*(ix-4), y/z=.2*(iy-3). Transform into world through exact T_i_c0.
Project each through actual upstream camera model and T_world_imu*T_imu_camera,
keep image margin12px. Stable exact landmark IDs and noiseless subpixel tracks
are ideal simulated frontend input, not evidence that a phone/image frontend
can detect or associate them. No pose/velocity/truth enters candidate API.

Consumer mechanical support gates, not calibrated confidence: finite output;
monotonic target/capture identities/frame epoch; >=30 current observations and
>=30 IDs shared with prior frame; current pixel bounding-box area>=.05 of image;
image gap<=100ms; actually consumed IMU watermark>=target and <=target+10ms.
Unknown/failure invalidates eligibility; none of these gates prove full
observability or native capture freshness. Preserve all source query/status
counts, empty inputs, rejected outputs and no silent world restart.

Independent scoring: first emitted origin only, exact matching authored truth
at that source target, no fitted scale/global rotation/translation/endpoints or
later restart anchors. For each mechanically eligible pose, compose the single
first-origin transform and report translation/rotation/step errors. Retain
unscorable/lost/unsupported counts; no predetermined performance threshold or
post-result tuning. Known initial calibration/gravity/noise-free IDs make this
an algorithm smoke, not real-data positioning accuracy or walking heading.
