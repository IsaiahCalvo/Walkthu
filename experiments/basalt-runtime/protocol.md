# Frozen established-backend qualification protocol

Before any TUM-VI sensor/image/ground-truth row access: pin original Basalt
0f3b2b52c807f70ff4e2973ce253c73329eea7bc (BSD-3-Clause) and its upstream
basalt-headers dependency aa441ba3e51050c47ba1902537792a2e4db7e43d (BSD-3-Clause).
Do not replace either algorithm with another own VO baseline. External source,
dependencies, binaries, caches and raw data remain outside Git.

Budgets: source/dependency download <=500,000,000 B; build wall time <=900 s
combined and -j1; one optional primary TUM-VI room1 EuRoC export <=2,000,000,000 B
and safe extraction <=6 GiB. First inspect disk, data rights, publisher MD5,
calibration, clock/frame and exposure contracts. No paid tool, proprietary
service, iPhone installation, owner walk or customer input. Dataset download is
conditional on a usable backend executable; do not waste it when build is blocked.

Primary author room1 export has HEAD1707110400 B and published MD5
51d2b8d93ee4ada47ec0b2d10115dcf8. The primary dataset page grants CC BY4.0 and
states calibrated data already has corrected IMU and GT in IMU frame; never
apply raw clock/scale/misalignment corrections twice. Stereo monochrome cameras,
200Hz hardware-synchronized IMU, 16-bit linear images. Native exposure timestamp
semantics and uncertainty remain unknown until inspected in actual export/source;
calibration files are not native-phone qualification.

Build the pinned upstream CMake configuration headlessly where possible. Record
exact missing dependency/configure/compiler diagnostics. When the complete
backend cannot build within the bound, advance an executed minimal established
algorithm component using unchanged upstream headers/tests with audited licensed
Eigen/Sophus/GoogleTest/fmt dependencies. Label component vs full backend exactly;
a component test does not prove full VIO initialization or tracking. Reuse
upstream source and notices outside Git, never silently relicense GPL OpenVINS.

Predeclared synthetic component checks: run the upstream IMU preintegration
Jacobian/covariance tests where buildable. Authored deterministic 200Hz samples
for1s: stationary +9.81m/s² specific force with world gravity -9.81m/s² predicts
zero displacement/velocity; added constant2m/s² body-x acceleration predicts1m
x displacement and2m/s velocity. Record only error norms/counts, never dataset
poses. Exercise duplicate/backward/missing/NaN source handling in an explicit
wrapper before library calls: reject unknown, retain source epoch/watermark,
never pretend upstream unchecked integration alone is a sensor-validity guard.
No learned/tuned thresholds or dataset-dependent parameter changes.

If full backend replay becomes possible, use exact shipped tumvi_512 config and
calibration hashes, show-gui0 and no mapping/post-hoc smoothing. Keep GT excluded
from estimator input, not merely unused in scoring; inspect loader/output code.
Record camera/IMU source clocks and frames, exact calibration/build IDs, emission
receipt monotonic clock, all consumed input watermarks, newest emitted target,
lag and repeated/historical target revisions. A final saved/batch-smoothed
trajectory alone is not causal current pose. If this emission/GT-isolation audit
is incomplete, output only execution/status aggregates, no accuracy claim.

Only after that audit, independently score first emitted valid origin against
nearest past GT <=20ms and each output similarly, no global fit/future origin/
scale or endpoint correction. Unknown initial anchor means unscorable. Preserve
all input queries/loss/restart denominators. No phone, floor, walking heading,
map registration or30-minute building reliability claim from batch success.
All rights/build/source failures remain evidence and a concrete free next task.
