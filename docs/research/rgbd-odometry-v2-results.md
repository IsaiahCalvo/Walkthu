# Causal RGB-D v2: rejecting frozen captures without inventing recovery

On the initially untouched TUM xyz test, v2 tracked 797 of 798 RGB queries in one
source coordinate frame over 26.536 seconds. Independent first-origin scoring gives **0.1278 m
translation RMSE on 794 queries**, maximum 0.1787 m and last error 0.1754 m; three
queries have no eligible past reference. All three declared frozen-first-image
controls produce **zero tracked positions**. These are short calibrated Kinect
benchmark results, not continuous phone or building accuracy.

V2 implements actual KLT/depth/PnP motion, bounded reuse of an older valid 3D
reference, repeated-pixel rejection and historical ORB/3D/PnP diagnostics. It
never automatically creates a new world origin after feature loss. Historical
appearance/geometry candidates always retain unknown/null position: an authored
repeated-scene alias passes two-keyframe consensus, so those checks cannot prove
revisit identity. This is an offline causal estimator implementation; native
capture qualification and continuous phone/building tracking remain unproven.

V1's original code, results and frozen-image failure remain unchanged. The
separate [v2 protocol](../../experiments/rgbd-odometry-v2/protocol.md), SHA-256
`0e6dd23b082a4a711b18caadb3a775e6083adaf7ff50300b4260f8b6aa1e6756`, was frozen
and sent to the parent before any v2 replay or untouched xyz image/trajectory
inspection. Source hashes were frozen before the six declared runs and verified
afterward. No parameter was tuned after seeing v2 benchmark results. The v2
worktree starts from v1 commit `5645427b715101b4534b16efea55104f11d04e6b`.

## Actual results and retained failures

| Unaltered input | Evidence tier | Source RGB queries / span | Tracked queries | Tracked span without origin reset | Primary first-origin translation error |
| --- | --- | ---: | ---: | ---: | --- |
| Freiburg 1 desk | Known v1 regression | 613 / 20.404 s | 179 (29.20%) | 5.936 s | 0.080523 m RMSE on 179 queries; last 0.090693 m |
| Freiburg 3 no-structure textured far | Known v1 regression | 465 / 15.620 s | 404 (86.88%) | 13.576 s | **Unknown on all 404: no eligible first-origin truth** |
| Freiburg 1 xyz | Initially untouched fixed test | 798 / 26.572 s | 797 (99.87%) | 26.536 s | **0.127781 m RMSE on 794 queries**; max 0.178688 m, last 0.175406 m |

Each unaltered stream has one source origin and zero reinitializations. Desk
retains 432 unknown, one initialization and one loss. It does not recover after
its first insufficient-inliers loss; its 8 cm RMSE covers only the same short
179-query stretch as v1, not the route. Planar has 59 unknown, one initialization
and one loss. Thirteen accepted planar poses use an older valid 3D reference
while current depth is absent, with actual reference timestamps/ages retained.
This avoids v1's many local-origin resets without pretending those resets were
global recovery. No candidate passes the historical diagnostic consensus gates on
these public streams; the deliberate synthetic alias does, and remains unknown.

Planar's first reference remains RGB index 1, **83.349 ms before the earliest
truth**. All 404 later poses remain unscorable under the frozen past 20 ms origin
rule; a longer apparently tracked span is not measured accuracy. No future pose
or later oracle origin is substituted. Desk's eligible past origin is 2.29 ms old.
Xyz's first origin is RGB index 0 with an eligible past anchor 9.504 ms old. Xyz
has 3,000 truth rows and a maximum 110.1 ms truth gap; exactly three tracked queries
lack a past truth within 20 ms and are excluded from error statistics, retained in
availability. Its single-origin rotation RMSE is 1.9471° on 794 queries. These are
camera-frame errors under the declared approximate registered-depth calibration.

| Frozen-first-RGB control | Tracked queries | Null/unknown states |
| --- | ---: | --- |
| Desk | **0 / 613** | 613 unknown |
| Planar | **0 / 465** | 465 unknown |
| Xyz | **0 / 798** | 1 null initialization, 797 unknown |

V1's unchanged frozen desk/planar false-availability results remain 594/613 and
429/465 tracked queries, respectively. V2's exact-repeat rejection addresses that
specific control, not general replay/freshness qualification. It can reject a
legitimate motionless camera and cannot detect subtly modified stale pixels.
Initialization never counts as a tracked zero position.

All six cases finish with **zero unprocessed queries**, totaling 309.097 s of
replay/decode/scoring wall time under the 600 s cap. Unaltered desk/planar/xyz wall
times are 91.212 / 54.357 / 92.058 s. Xyz median estimator-only query time is
66.46 ms, excluding decode, versus median source frame spacing 32.107 ms. This
shared CPU cloud measurement does not establish real-time execution or phone
performance. Post-loss ORB diagnostics also consume compute while yielding no
position; a deployed driver must bound that work explicitly.

## Method and runtime contract

The original KLT forward/backward checks, past-depth 40 ms association,
Shi–Tomasi/depth gates, PnP RANSAC and refinement thresholds stay hash-pinned via
the immutable v1 dependency. RGB/depth retain separate raw source timestamps and
clock identities, parsed exactly into nanoseconds. A prior valid RGB+3D reference
may support a distinct new RGB without current depth for at most 250 ms; successive
RGB gaps must remain ≤ 100 ms. Actual used reference RGB/depth times and their ages
are emitted separately from current missing/future/backward depth. A timestamp
is never refreshed merely because a new query arrives.

Decoded grayscale SHA-256 history rejects any exact repeated image in the
current source context even if caller timestamps or claimed capture IDs differ.
History is bounded at 65,536 distinct captures; capacity exhaustion fails closed.
This conservative policy can reject legitimate stationary frames. Changed pixels
still do not prove fresh acquisition or resist modified replay. Native capture
identity/build are explicitly null and uncertainty remains unknown.

Eight past ORB keyframes, added every 15 accepted depth-backed updates, supply
bounded Hamming/reciprocal matches and 3D/PnP geometry candidates. Minimum
support, image spread, 3D covariance and two-keyframe same-origin consensus are
declared in the protocol. Candidates never expose a metric recovery pose. Clock
watermarks survive frame resets, reject raw rollback and permit only 16 clock
epochs; an explicit source epoch change labels a separate origin. An ordinary
loss, browsed page or annotation cannot create one. Camera optical y is not
physical up; no floor/walking heading/page metric registration is inferred.

## Inputs, rights and reproducibility

The single untouched author test archive was anonymously acquired from
[the primary TUM xyz URL](https://cvg.cit.tum.de/rgbd/dataset/freiburg1/rgbd_dataset_freiburg1_xyz.tgz),
redirecting to the author's HTTPS webshare host. Exact compressed size 448,204,271 B
fits the new 500,000,000 B cap. Safe extraction produced 479,252,043 B / 1,603 members,
within 2 GiB / 20,000 limits. Observed archive SHA-256 was pinned before evaluation:
`a0236d97b8c30cd93b653656d2b6c293ff7c982a4130ef2a1a8beecdb124ef98`.
Every extracted regular file has a local manifest hash rechecked before replay.
No publisher signature is claimed and no included README/license/notice member
was found. The [primary dataset page](https://cvg.cit.tum.de/data/datasets/rgbd-dataset)
explicitly grants CC BY 4.0. Attribution: Jürgen Sturm, Nikolas Engelhard, Felix
Endres, Wolfram Burgard and Daniel Cremers, *A Benchmark for the Evaluation of
RGB-D SLAM Systems*, IROS 2012. OpenCV is a separate Apache 2.0 software dependency
with wheel third-party notices; NumPy is BSD.

Desk and planar reuse the exact v1 checksummed archives and are **known
regression data**, not independent validation. Their observed hashes remain
`e983d6830916e66dc4a46a71368046b149b283de87769690e7aa4e0b9483530c` and
`e4a921052d342fd52fac74509bb75f65149acbda3d31b25f36402041625fdba9`.
All three archives and extracted inputs were verified before execution. The
[file-format source](https://cvg.cit.tum.de/data/datasets/rgbd-dataset/file_formats)
recommends registered-depth default intrinsics 525/525/319.5/239.5, no extra
undistortion and uint16 PNG/5000 metres with invalid 0; existing author corrections
are not repeated. This registered Kinect calibration remains an approximation,
not phone camera/depth qualification.

The [runner](../../experiments/rgbd-odometry-v2/replay_v2.py) opens ground truth
only after producing each estimator stream. The unchanged v1 scorer uses nearest
past origin/query truth at most 20 ms old. There is no future anchor, scale fit,
global alignment, endpoint correction or oracle reinitialization after loss.
Every source RGB query remains in availability denominators. A 600 s total replay
wall cap records unprocessed source queries explicitly if exhausted. Raw images,
depth, source timestamp rows, truth and estimated coordinate arrays remain outside
Git; committed JSON contains derived aggregates, source/output digests and
origin-association metadata only.

The actual runtime is Python 3.12.14, NumPy 2.2.6 and
`opencv-python-headless==4.12.0.88` (`cv2.__version__=4.12.0`), one OpenCV thread,
OpenCL disabled. `pip check` passes. App/mobile/browser checks are outside this
isolated Python-only lane, whose Node dependencies are absent; the phone lab,
stable QR, deployments, app/shared core and production are unchanged.

## Synthetic verification and independent audit

The [14-test suite](../../experiments/rgbd-odometry-v2/results/unittest.log)
passes with actual OpenCV feature matching and PnP. It checks repeated pixels
despite changed metadata/time, missing/future/invalid/backward current depth with
a retained valid 3D reference, expiration/gaps, zero-depth startup, clock/frame
epochs and rollback, bounded histories, input/output alias safety, preserved
source indices, missing/duplicate RGB query denominators, compute-budget
unprocessed counts and unavailable origin truth. The two-keyframe repeated-scene
alias test actually satisfies ORB/3D/PnP consensus and asserts null position.
It is an authored counterexample, not an empirical natural false-positive rate.

An independent read-only reviewer reran all 14 tests and checked exact 250 ms
reference / 100 ms gap boundaries (each inclusive, plus 1 ns rejected), invalid clock
forms, map capacity, pose/image immutability and the pinned scorer. Their authored
post-loss example retains its original 2 m error rather than being oracle-reanchored;
an origin preceding truth stays unscorable. The reviewer accessed no dataset
image/depth/ground-truth rows. They found a one-query-late keyframe count, fixed
before benchmark execution; explicit unknown native capture/build fields were
also added before execution. No method threshold changed.

## Next executable task

Keep both v1 and this protocol/results frozen. All three inputs become known
regressions for any later version. Advance a separately versioned capture driver
that supplies qualified native frame identity/build, optical intrinsics, RGB/depth
clock domains and association uncertainty; reject unsupported/unknown depth or
calibration explicitly. Exercise frozen/reordered/modified-replay/gap events
through that driver and the actual runtime, using these exact failures as
regression controls. Do not promote a pose from decoded-image change or historical
keyframe consensus alone. A new relocalization proposal needs an independently
qualified revisit signal and counterexamples from repeated layouts before it can
restore this same world frame. No GT-selected restart or additional survey is
part of this implementation.

## Reviewable artifacts and exact hashes

The [runnable instructions](../../experiments/rgbd-odometry-v2/README.md),
[aggregate JSON](../../experiments/rgbd-odometry-v2/results/aggregates.json),
[14-test log](../../experiments/rgbd-odometry-v2/results/unittest.log) and
[validation manifest](../../experiments/rgbd-odometry-v2/results/validation.json)
contain actual commands, outcomes and exact source/result hashes. No raw source
or estimate coordinate rows are committed.

| Frozen file | SHA-256 |
| --- | --- |
| `candidate.py` | `e2e0ee44fc9000c963f0c94648393e13689bd56695e61f08956d7db0bef1ba51` |
| `replay_v2.py` | `e1d39d630a8bf9e2af160664b2d53fd734b254db93971913d95c7de87cb388a5` |
| `results/aggregates.json` | `d3b52e1c6e987d76962ba7355b814866e7b3bc7c166ac2f497f0632691b2dc31` |

Xyz truth SHA-256 is
`aac0319a6ef4e1cdf61e779d2152b95aa7e9f7b1749d6d18717b43ddabffede2`.
V1 method/acquisition/scorer hashes and all three archive/truth digests are in the
aggregate and validation manifests. No component of the native/runtime indoor
pipeline is qualified by these offline results alone.

## Independent final aggregate audit

A separate read-only final audit verified all source/manifest/report hashes and
reconciled all six cases: 3,752 queries, zero omissions, 1,380 tracked = 973 scored
+ 407 unscorable, combined wall time 309.097230779 s. XYZ has 797 tracked = 794
scored + 3 unscorable in one origin; all three frozen controls remain zero
tracked. It verified first-origin/past-only scorer code and the planar missing
origin reference. It did not rerun images or independently recompute residuals,
RMSE or output digest from raw trajectories; those remain prior execution
outputs. See [exact review](../../experiments/rgbd-odometry-v2/results/independent-final-audit.json),
SHA-256 `8e5f9219e571ba80606b540a6cabe3e53e46b5bf305b03fd7a5e567ec898dbe5`.
