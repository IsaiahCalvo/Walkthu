# Sealed public candidate translation assessment

Frozen before opening candidate or reference rows, 2026-10-16. Original MIT
scorer; no estimator, runtime, calibration or eligibility modifications.

Inputs are the already terminated room1 prefix from publication b8d00ab, not a
new replay or heldout method comparison. All 60 packets completed; only the
already published 26 conditional candidates at indices 34..59 are assessed.
The upstream attempt remains FAILED: nominal deadline, prefix UI heartbeat
450.9ms, incomplete full/prefix comparison and unknown frozen control. No
translation result changes that status or establishes device accuracy.

## Source semantics and permissions

Cached author page https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset
(SHA256 ba8f6566abaa746a7e1be54612ea4350e8f699a1ad0df564d2b7118766d77152)
says processed timestamps are consistent between cameras, IMU and GT; corrected
GT is already in the IMU frame. Room sequences have trajectory-wide 120Hz MoCap.
Do not apply an additional marker transform, camera extrinsic or time offset.
Original Basalt `dataset_io_euroc.h::read_gt_data_pose` reads timestamp ns,
position metres and WXYZ quaternion into T_world_IMU. This matches the emitted
`Basalt-local-world-from-IMU-body-T_world_imu`. The provided dataset is CC BY 4.0:
David Schubert, Thore Goll, Nikolaus Demmel, Vladyslav Usenko, Joerg Stueckler and
Daniel Cremers, *The TUM VI Benchmark for Evaluating Visual-Inertial Odometry*,
IROS 2018. No reference or source sensor rows are redistributed.

## Fixed association and alignment

- Exact canonical nonnegative int64 source ns throughout; no absolute-clock
  floating point conversion. Candidate target must equal raw source and output
  target. Exactly one candidate world/profile/instance and the pinned module.
- Reference exact timestamp, or its immediate bracketing rows with total span
  <=20,000,000ns inclusive. Linear position and shortest-arc SLERP orientation;
  quaternion norm tolerance .001 permits numeric normalization only. No endpoint
  extrapolation, clock offset estimation, reference selection or gap bridging.
- The FIRST candidate is the sole alignment anchor. Use its query-time GT and
  candidate T_world_IMU to form one fixed SE(3) transform. If its reference is
  unavailable, the entire assessment is unscorable; never move the anchor later.
  Scale is exactly 1. No trajectory fit, future endpoint/scale/rotation fitting,
  seed search, tuning or error-based pass threshold. GT interpolation can use
  its bounded later bracket solely in the independent scorer; none reaches the
  previously terminated estimator.
- Report coverage, candidate span, reference bracket widths, translation error
  including the forced zero anchor and excluding it, adjacent matched step
  error, reference and estimated path, endpoint displacement/error. A path
  ratio is reported only with complete coverage and reference path >=.01m.
  Missing observations interrupt step/path accumulation. Small spans and low
  excitation constrain interpretation; no phone, floor or heading inference.

## Execution and provenance

`inputs.json` pins the sealed prefix, independent GT, upstream aggregate
publication and author/loader source. Candidate hash
033c196bf1c035f4d00438b1cca643b84033796f587485733b4539fb5e1d952a,
reference hash 24c577e2dcddcd54a4b5d9d988277d00b3b1b64785033bce93775da75eb95fa5.
No archive rehash, image decode, new data/dependencies or replay.

Run authored geometric/negative controls first, then verify all pins, read sealed
candidate rows and GT once, assess, and verify pins/source again. Standard Python
3.12.14 only. One process pinned to CPU2; <=170s execution deadline plus <=10s
cleanup, <=180s whole. A failed control prevents GT access; retain failed phase,
unknown/unexecuted denominator and sanitized exception type. Source is immutable
during execution. Per-file size/row caps are enforced. No subprocess estimator,
network, app builds, source timing claims or device qualification.

Only aggregate values, hashes, counts and code enter Git. Raw rows, features,
poses, coordinates, absolute timestamps and alignment transform remain local and
are never printed. No physical accuracy or live one-fix registration claim:
the evaluation uses full reference orientation at its first anchor.
