# Frozen causal RGB-only odometry pilot

This protocol is frozen before this lane opens any real RGB image, RGB index,
depth data or ground-truth pose. It is not a positioning qualification.

## Inputs, rights and separation

- Author TUM RGB-D CC BY 4.0 measurement data, credited to J. Sturm,
  N. Engelhard, F. Endres, W. Burgard and D. Cremers, IROS 2012.
- First ordinary sequence: Freiburg 1 `desk`, archive 344011403 bytes,
  SHA256 e983d6830916e66dc4a46a71368046b149b283de87769690e7aa4e0b9483530c3.
- Unchanged independent stress sequence: Freiburg 3
  `nostructure_texture_far`, archive 211008272 bytes,
  SHA256 e4a921052d342fd52fac74509bb75f65149acbda3d31b25f36402041625fdba9.
- Reuse the already checksummed/extracted external cache read-only. No download
  or cache modification in this lane. Independently verify archive hashes and
  RGB/ground-truth input hashes before replay. No binary, pixels, trajectories,
  ground-truth coordinate rows or private recording in Git/output summaries.
- Estimator receives only each past/current grayscale RGB frame, raw source
  timestamp string and immutable calibration/frame/epoch identity. No depth,
  IMU, gravity, pressure, annotations, future frame or truth input.
- RGB-only calibration uses the publisher's RGB table (not depth registration):
  fr1 fx=517.3 fy=516.5 cx=318.6 cy=255.3, distortion
  [0.2624,-0.9531,-0.0054,0.0026,1.1633]; RGB alone is undistorted into this K.
  fr3 fx=535.4 fy=539.2 cx=320.1 cy=247.6, distortion zero (already undistorted).
  No inference that these values describe any phone.
  Source https://cvg.cit.tum.de/data/datasets/rgbd-dataset/file_formats.

## Fixed estimator, all sequences and controls

OpenCV 4.12.0.88 / NumPy 2.2.6; one CPU thread, OpenCV RNG seed 504.
At most 800 Shi-Tomasi corners, quality .01, minimum distance 8 px, block size 7.
Forward/backward pyramidal LK: 21x21 window, max level 3, 30 iterations/.01
termination, finite/in-bounds points and forward-backward distance <=1 px.
No future smoothing, loop closure, wall constraint, neural model or tuning.

Initialization keeps an initial frame's corner tracks, detects essential
geometry by RANSAC (.999 probability, 1 px), recovers a cheirality-consistent
R,t and triangulates. Require >=30 valid landmarks and >=50% surviving
correspondences. A valid point has positive depth in both cameras, depth
between .05 and 100 **arbitrary baseline units**, reprojection error <=2 px
in both views, and ray parallax >=1 degree. Initial translation norm is one
arbitrary unit, not one metre. Initialization emits no retroactive pose.

Subsequent frames track mapped and unmapped features. PnP RANSAC uses EPNP,
200 iterations, 2 px, .999 confidence, >=20 inliers and >=50% mapped-track
inliers, then iterative PnP refinement. Reject nonfinite results. Use only
inlier map tracks; reject points with refined reprojection error >2 px or
negative depth. Require >=20 survivors. There is no hidden per-step rescaling.

Replenish corners to 800 with existing points masked by 8 px. New features
are anchored at the current accepted camera pose. On later frames triangulate
against those past anchors only when baseline >=.2 arbitrary units, parallax
>=1 degree and the same depth/reprojection gates pass. At most 800 features /
landmarks and one prior grayscale frame retained; per-feature anchor poses
are bounded by that count. No bundle adjustment / global reoptimization.

Source clocks are timestamp strings in Unix seconds. Strictly increasing
finite timestamps required; raw strings retained in local result objects.
Duplicate/backward/nonfinite input emits unknown, does not update the last
accepted frame/time or invent a new time. Gaps >100 ms, image-dimension/frame/
epoch/calibration changes or failed geometry terminate the old segment and
seed a new one. Each new segment has its own unrelated scale and origin.
Blank/low-texture/initializing/degenerate/lost/invalid states are explicit.
The first seed may anchor a later segment but is not an emitted pose.

## Frozen independent scoring and controls

Finish causal pose generation before opening truth. Score only nearest-past
truth within 20 ms; never interpolate using future truth. First segment is
primary; do not realign every pose. Orientation aligns once using the first
matched pose; report geodesic degree error, count and coverage. For an explicitly
named **offline scale-aligned diagnostic**, align first camera origin and
orientation once, then fit one positive scalar over first-segment translations
by least squares using all matched truth. This is oracle/future evaluation,
not metric positioning accuracy, app calibration or estimator input. Report
scale and metre-valued diagnostic errors only with that label. Later segments
get lengths/availability only; no stitched path or per-segment fitted total.
No two-initial-fix claim: known absolute positions alone would still leave the
camera-world alignment and first monocular segment scale underqualified.

Run unchanged full desk and planar sequences. Report all input queries,
unknown reasons, segment lengths, initialization latency, longest contiguous
tracking period, bounded-state/CPU metrics, and first-segment score coverage.
Run full desk controls: frozen first RGB at original timestamps (no movement
must initialize), zero RGB (no texture), duplicate every timestamp (must not
track), and future-image mutation prefix causality. The last control runs
an identical prefix then changes suffix image content and must produce exactly
identical prefix states/poses. Tests also exercise actual essential/PnP/
triangulation geometry with synthetic nonplanar scenes, pure-rotation and
planar/static negatives, clock resets, frame changes and error paths.

These are engineering gates and two Kinect recordings, not arbitrary-carry
phone, calibrated uncertainty, floor, walking-heading or mobile-speed proof.
The algorithm can fail on texture, blur, planar motion or scale drift; retain
failed replay metrics unchanged. Browser/Expo pixel capture clock gaps remain
separate. No app integration or promotion into a metric provider in this lane.
