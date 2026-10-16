# Frozen real-image original Basalt room1 protocol

Before any room1 sensor/GT rows or replay errors are opened. This implements the
unchanged predeclared next public protocol a5348f38ed057cd0a3c9e9078a8283358c8b4162582fc5050d64a73f2767eb9e
and acquisition protocol160c049e2817b884a9f502d05349579ece35d5f29fd5a0825939842eeeb92075.
No new sessions, source math/config/threshold tuning, GT initialization, trajectory
fit or error-selected change. Preserve actual failures even if no usable pose.

Use fixed author TUM-VI room1 EuRoC512_16, expected1707110400B, author MD5
51d2b8d93ee4ada47ec0b2d10115dcf8, CC BY4 author data grant. Pin observed SHA256,
metadata/header/internal notices before replay. No third-party/customer uploads.
Sensor archive<=2GB, safe extraction<=6GiB; new tools<=500MB/2GiB extracted;
serial native build<=900s across all attempts. Candidate runs<=600s total including
pre-data authored native fixture runs. No native phone qualification is claimed.

Unchanged Basalt0f3b2b52c807f70ff4e2973ce253c73329eea7bc,
headersaa441ba3e51050c47ba1902537792a2e4db7e43d. Reuse exact existing original
VIO estimator/linearization static archive with only two audited metadata hooks.
Instantiate unchanged FrameToFrameOpticalFlow<float,Pattern51>, exactly the shipped
factory/config branch. Compile unchanged utils/keypoints.cpp. Retain original
optical-flow detection grid40, pattern51, levels3, skip1, thresholds and VIO config;
no parameter change to compensate for low resolution. Existing GNU14/Eigen5/TBB/fmt
pins remain explicit. New signed Debian trixie OpenCV4.10 dev headers match existing
4.10 runtimes; OpenGV1.0 Debian binary headers/runtime have separate BSD notices.

Use exact shipped tumvi_512_ds_calib.json for camera model/extrinsics/noise. Author
calibrated export already corrects IMU affine scale/misalignment/fixed bias and
places/aligned GT in IMU frame. Set ONLY calib_accel_bias/calib_gyro_bias parameter
vectors to zero(identity map) at input boundary to avoid applying raw corrections
twice; preserve incoming IMU values/times and source body axes. Online estimated
bias state remains original. No raw camera/mocap time or marker transform applied
again. Source image time is center-of-exposure per original TUM-VI paper; exposure
duration is unknown/unprovided to frontend (source tracker does not use it).

Five fixed executed cases from this one sequence:

- Entire original stereo+IMU at original timestamps/resolution.
- Entire camera0+IMU at original timestamps/resolution.
- Entire camera0+IMU causal<=8Hz160x120 case: first image then retain only if source
  time is >=125000000ns after last retained image; actual rate may be below8Hz.
- Empty-pixel control: original camera0+IMU first121 source images, replace pixels
  by zeros, preserve all original selected source times/IMU.
- Frozen-pixel control: original camera0+IMU first121 source images, repeat first
  image bytes under later source identities. Must stay diagnostically unsupported.

Lowres exact transform: original512x512 uint16 intensity converted to float64;
OpenCV INTER_AREA resize to160x120; clip(floor(value/256),0,255)*256 into uint16
for original frontend. Pixel centers map x'=(x+.5)*160/512-.5, y'=(y+.5)*120/512-.5;
scale fx/fy separately and transform cx/cy by same rule, retain DS xi/alpha and
extrinsics unchanged. Authored projection and identity-IMU tests pass31 assertions.
This is controlled normalized-UV/aspect/quantization stress, not native Go K,
photometry, exposure, acquisition identity or hardware calibration evidence.

Candidate input root exposes source camera/IMU paths, no GT parameter, loader or
analytic motion function. Preserve source int64 nanoseconds, filename/index,
exact stereo timestamp pairing, source initial-world frame and epochs. Dataset
reference files never enter candidate API. All five candidate processes finish
before independent scorer opens GT. No future image used for a past feature;
actual frontend is previous-to-current. Queue ingestion is not acquisition.

Each raw popped IMU source time is observed before original calibration/temporary
retimestamping; each output logs actual consumed-source watermark and host steady
emission/receipt separately. First later raw IMU sample may be consumed to estimate
an older image-time state: delayed-output causality only, no target-time-only,
current-phone-position or zero-lag claim. No sensor/host mapping or native timing
uncertainty is invented. Output target order/revisions remain explicit.

Wrapper support is a provisional SOURCE DIAGNOSTIC, not confidence/observability
or native qualification. Gates fixed now: finite pose; source/pixel validity;
>=30 unique landmark IDs (one ID across stereo counted once), >=30 shared prior
IDs; bbox area>=.05 of image; source camera gap<=250ms; strictly monotonic targets;
actual consumed IMU source watermark>=target and<=target+10ms; emission<=receipt;
revision0; maximum observed consecutive consumed-IMU source gap<=20ms. Output
clock/nonfinite/revision/source failures latch unknown in receiver even when
frontend runs ahead. Missing/unsafe image or missing later IMU stops acquisition, preserves
remaining unknown query count, never fabricates a frame. Identical transformed
pixel bytes or all-zero image makes source invalid; invalid source or loss after
support latches diagnostic unknown until new source epoch, without creating a new
world origin. Original grid40 may prevent lowres from reaching30 IDs; do not relax
that gate or tune source to force availability. All native-qualified counts zero.

Independent scoring: int64 raw GT times monotonic, T_world_imu quaternions wxyz,
source references nearest past within20ms(inclusive), no interpolation/future GT. Use
first existing author-export path in original loader order: state_groundtruth_estimate0,
gt, then mocap0 (each mav0/<name>/data.csv). No file read until all candidates exit;
preserve chosen relative path/hash and author calibrated IMU-frame contract rather
than applying raw marker/time corrections.
Keep original reference time; association lag separately reported. Only FIRST
emitted finite source pose may anchor; if first emitted is invalid or lacks past
truth within20ms, all pose errors remain unscorable (never borrow later origin).
First emission must match explicit source clock/frame/unit/epoch and consumed
clock/revision contract even when initialization has insufficient shared IDs.
Single first-origin SE3 composition only, no global/scale/endpoint fit. Score only
contract-valid diagnostic support; unknown breaks step scoring. Preserve errors,
missing/unsafe/unsupported/revised/failed counts even if integrity gates fail.
The20ms reference association itself limits claimed temporal accuracy.

At run start, create a new run ID and pending/fail-closed result before long work;
outputs live in a fresh external per-run folder, never cached success.
Record source/selected/skipped queries and actual retained intervals; source and
candidate/binary/config/dependency/tool/protocol hashes; actual command, exits,
wall time, build attempts, malformed/partial outputs. Full raw imagery, IMU, GT,
poses and upstream runtime logs stay outside Git; only derived aggregates/checks
and exact source metadata are committed. Unknown Go K/extrinsics/capture clocks
remain a concrete next self-calibration/acquisition task, not impossibility.
