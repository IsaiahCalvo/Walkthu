# Frozen v2: conservative temporal and rotation-degeneracy qualification

Declared before running this variant or opening fr1_xyz RGB index/images/truth.
V1, its failures and original MIT code remain unchanged. Desk/planar have already
been observed by this author and are **development regressions**, not holdouts.
No tuning after the following untouched-for-monocular xyz test is permitted.

## Inputs and bounded execution

Reuse read-only existing author TUM CC BY 4.0 public archives/extractions only:
- desk: 344011403 bytes,
  SHA256 e983d6830916e66dc4a46a71368046b149b283de87769690e7aa4e0b9483530c;
- planar: 211008272 bytes,
  SHA256 e4a921052d342fd52fac74509bb75f65149acbda3d31b25f36402041625fdba9;
- **held-out-for-this-monocular-lane fr1_xyz**: 448204271 bytes,
  SHA256 a0236d97b8c30cd93b653656d2b6c293ff7c982a4130ef2a1a8beecdb124ef98.

No download, depth/IMU/truth input, private recording, customer plan, phone walk,
paid tool/service/build, AI, live provider promotion, heading or guessed metres.
Calibration/preprocessing and original frame/clock contracts are unchanged from
v1: publisher fr1 RGB table with RGB-only undistortion; fr3 already undistorted.
These remain nominal dataset assumptions, not phone calibration.

Use the first **180 indexed RGB frames** of each sequence, native cadence and
source order, not a label-selected interval. Verify archive size/SHA, index,
selected RGB hashes and truth-file bytes before replay. Parse truth poses only
after all causal runs. At most 800 features and one previous image, plus bounded
bootstrap state. OpenCV/BLAS/OMP/MKL/BLIS threads=1; pinned v1 NumPy/OpenCV venv.
Combined three real replays have a 300-second monotonic wall budget, checked
between queries. A budget stop saves partial counts, unprocessed counts and
nonzero status; it is not silently counted as an unknown emitted measurement.
No full-sequence or full-walk claim. Run authored controls first and retain any
failure; no post-control constant changes.

## Variant fixed before runs

Reuse v1's exact original MIT core and all its clock/frame/calibration ownership,
source identity and rejected-packet behavior. Original E/LK/PnP/triangulation
thresholds stay fixed, with the following **additional conservative gates**:

1. Bootstrap needs at least 40 current anchor tracks. Fit rotation-only geometry
   by Kabsch/SVD of unit camera rays (current = R * anchor), refining three
   times with the 80% lowest pixel residuals (at least 8 rays). Rotation residual
   projects rays into the current K; invalid or behind-camera rays cannot pass.
   Reject bootstrap when >=80% residuals <=1.5 px AND median residual <=1.0 px.
   This means motion is explainable by rotation, not proof of zero translation.
2. Fit anchor-to-current homography RANSAC, 2 px, 500 iterations, .995 confidence.
   Reject bootstrap if >=85% current anchor tracks are homography inliers.
   A genuinely translating planar scene may therefore abstain; do not replace
   this ambiguity with a depth/translation guess. An unavailable rotation model
   abstains; unavailable homography is recorded, not assumed positive evidence.
3. On an otherwise valid v1 essential bootstrap, require >=40 triangulated
   landmarks, median ray parallax >=2 degrees, and occupancy of >=6 cells in a
   fixed 4x3 source-image grid. Essential rotation must differ from the fitted
   rotation-only model by <=3 degrees. These are engineering gates, not
   calibrated uncertainty. Failed candidates restore the uninitialized state.
4. Successful geometry is **provisional**, never immediately emitted as pose.
   Keep raw clock and frame provenance. Require at least 3 subsequent valid
   PnP frames and >=0.10 seconds of source-clock duration, >=30 original
   bootstrap landmarks still present, and >=70% PnP inliers among mapped tracks.
   PnP angular change per frame must be <=10 degrees. No arbitrary-unit speed
   is interpreted as physical speed. Failed temporal qualification resets the
   map/segment on the current image and emits explicit lost/unknown.
5. After promotion, the same >=30/70% PnP and <=10-degree step gates apply.
   No retroactive poses for initializing/provisional frames, no smoothing,
   loop closure, map stitching, BA, per-step scale fit, future frame or truth.
   Segment scales and gravity alignment remain unknown; metric_position and
   walking_heading are always null. Camera orientation is not walking direction.

## Authored controls, scoring and saved evidence

Before real replay, run v1's fixed authored nonplanar .0015/.003 rad/frame and
planar .003 rad/frame rotation-only raster fixtures, planar translation .025
units/frame, nonplanar translation .025 units/frame, static and blank fixtures,
30 frames at30ms. These rounded/fixed-patch rasters are not a physical simulator
or real-world FPR. Record all outcomes, false translational bootstraps and
accepted poses. Noisy rotation must not authorize translation; qualification
failures save evidence then exit nonzero. Also test noiseless geometry, temporal
promotion without retroactive poses, same-clock rollback across image changes,
new epochs, source gaps, source mutation checks and failed-output retention.

Real-data scoring remains v1's independent nearest-past <=20ms scorer, first
tracking segment only, one first-matched orientation/origin alignment. Report
coverage, every abstention reason, segments and orientation errors. Any one
positive scalar fitted against future truth is explicitly **offline oracle
scale-aligned diagnostic**, never app metric accuracy or estimator input.
Do not substitute later segments or globally fit rotation to hide drift.
Compare development availability to retained v1 only on the same first180 input
queries, label v1 full-sequence metrics incomparable. Holdout xyz gets unchanged
constants once; no v2.1 retune on that result within this experiment.

Save protocol/source/dependency/runtime/input SHA/bytes and aggregate outputs
only; no pixels, binary, estimated/GT coordinate rows or private traces in Git.
Record wall latency and process CPU separately, both excluding image decode and
undistort. Failure/nonexecution remains explicit. Request independent read-only
code/results audit before commit/handoff; preserve original failed v1 evidence.
