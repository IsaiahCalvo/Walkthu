# Frozen causal RGB-D odometry pilot v1

This protocol is declared before this lane acquires or reads RGB/depth images or
trajectory labels. Method parameters stay fixed for both sequences and controls.
No model, weights, customer documents, owner walk or paid service is involved.

## Inputs and rights

Use the author's TUM RGB-D archive `freiburg1_desk` as the ordinary primary
sequence (344,011,403 compressed bytes) and, if bounded network/disk acquisition
succeeds, `freiburg3_nostructure_texture_far` as an independent planar stress
sequence (211,008,272 bytes). These choices follow primary HEAD sizes and scene
descriptions, not observed estimator performance. No sequence-specific tuning or
subject/data fitting. Combined downloads are capped at 600,000,000 bytes, each
archive at 400,000,000 bytes, extraction at 2 GiB/20,000 regular members per
archive. Acquisition is anonymous HTTPS from the author's domain, rejects unsafe
archive paths/links/devices, and records observed SHA-256 for repeat verification.
No author-published archive checksum has been identified; observed integrity is
not an independently authenticated publisher checksum. Raw archives, images,
timestamps, ground truth and trajectories remain outside Git.

The primary dataset page explicitly licenses the data CC BY 4.0. Attribution:
Jürgen Sturm, Nikolas Engelhard, Felix Endres, Wolfram Burgard, Daniel Cremers,
*A Benchmark for the Evaluation of RGB-D SLAM Systems*, IROS 2012, TUM RGB-D
benchmark, https://cvg.cit.tum.de/data/datasets/rgbd-dataset . The dataset and
OpenCV software licenses are separate; use pinned OpenCV headless 4.12.0.88
(OpenCV Apache 2.0, wheel includes its third-party notices) and NumPy 2.2.6.
No upstream odometry code, evaluation alignment script or pretrained model is
copied. The algorithm below is original composition of documented OpenCV APIs.

## Source time and geometry

Parse source Unix-second timestamp strings with Decimal into integer nanoseconds;
retain their stream identity and original strings. Follow increasing RGB source
time. Associate each RGB only with the nearest **past** depth timestamp at most
40 ms old; never the nearest future depth or interpolated depth. Require valid
current RGB and depth to initialize/update the reference. A nonincreasing RGB
timestamp, source gap over 100 ms, missing pairing or invalid image clears
continuity and emits unknown/lost. No receipt/acquisition latency is invented.

The primary file-format page specifies registered 640×480 RGB/depth pixels,
16-bit PNG depth /5000 in metres, zero invalid. It explicitly recommends ROS
default `fx=fy=525, cx=319.5, cy=239.5`, without additional undistortion, because
undistorting pre-registered depth is not trivial. Use that declared recommendation
for **both** sequences; do not blindly mix computed RGB distortion tables with
registered depth or reapply depth correction factors already applied by authors.
This is a declared calibration approximation, not camera-device qualification.
Optical camera axes are x right, y down, z forward; segment coordinates are the
first camera frame. No gravity, physical-up, building-floor, walking-heading or
map registration is inferred.

## Fixed estimator

For each reference RGB, detect up to 800 Shi–Tomasi corners (`qualityLevel=.01`,
`minDistance=8`, `blockSize=7`, no Harris). Track reference→current and backward
with pyramidal KLT (`winSize=21×21`, `maxLevel=3`, 30 iterations/.01 epsilon).
Require both statuses, forward photometric error ≤30, finite coordinates, image
interior and forward/backward discrepancy ≤1 pixel. Use the previous associated
depth only: median of valid 3×3 samples in [.3,5] m, at least 3 valid samples and
patch spread ≤.05 m. Unproject with the declared K into previous optical 3D.

At least 20 3D→current-2D pairs are required. Run PnP RANSAC with 200 iterations,
2-pixel reprojection threshold, .999 confidence, `SOLVEPNP_ITERATIVE`, fixed RNG
seed 0, one OpenCV thread and OpenCL off. Require ≥20 inliers and inlier ratio ≥.5.
Refine using inlier-only `solvePnPRefineLM`; require finite proper rotation,
positive current-camera depth for inliers, median inlier reprojection error ≤2.5
pixels, translation norm ≤.5 m and rotation ≤30 degrees per update. No IMU, truth,
future frame, loop closure, endpoint constraint or smoothing enters estimation.
Compose previous-to-current inverse transforms into the local segment frame.

On failure, emit null pose and invalidate continuity. If the current RGB/depth
still supports ≥20 corners, initialize a **new** origin for the next update;
never bridge the gap or claim the new local origin is the old physical position.
Redetect reference corners each accepted current frame. Initialization is unknown,
not a successful zero-displacement localization. Every result retains source RGB/
depth identity/time, pairing age and segment; output coordinates stay local only.

## Independent scorer and controls

Ground truth is loaded only by the scorer after the estimator run. Match both
query and segment-origin timestamps to nearest **past** ground truth ≤20 ms old.
Use only the origin reference pose to express that segment's local estimates in
the mocap frame; do not fit scale/rotation/translation using later truth, optimize
endpoints, interpolate future labels or feed any reference into the estimator.
Report the first segment's origin-aligned translation RMSE/median/p90/max and
last matched error as the primary error tier. Report all-segment errors separately
with explicit per-segment reference anchoring; they do not demonstrate recovered
global continuity. Count every RGB query, unknown/lost/init, resets, pairing gaps,
scorable/unscorable outputs, segment lengths, inlier/reprojection diagnostics,
source deltas and processing time. Exclude no failure from availability denominators.

Fixed controls on each successfully acquired sequence: zero all depth (must emit
no tracked poses); freeze the first RGB while retaining later depth/time (can
produce false stationary motion, score and retain that limitation); inject one
duplicate RGB timestamp mid-sequence (must break continuity). Synthetic tests
also cover known metric 3D→2D transforms, inversion/composition, outliers, missing
depth, blank images, malformed clocks, no-future pairing and scorer isolation.
Controls are labeled altered inputs, not claims of real false-positive rates.

This proves execution of a causal visual/depth estimator, not deployability on
arbitrary phones, Kinect-to-iPhone transfer, handheld walking accuracy, continuous
30-minute indoor tracking, calibrated uncertainty, physical floor or map position.
