# Executed causal RGB-D odometry: useful motion, unqualified continuity

An actual image/depth estimator now runs on two free licensed public sequences.
It derives metric camera motion with OpenCV KLT, past depth and PnP RANSAC; it
does not consume supplied poses. The v1 output is **not a qualified indoor pose
provider**. Frozen RGB frames still pass its tracking gates, loss creates new
local origins, and one sequence's first origin has no eligible reference truth.

The original [protocol](../../experiments/rgbd-odometry/protocol.md) was frozen
and its SHA-256 `a60edfb8d7ade83a0860555c4fe4d6afb27608166972b9ce897890694cb966a9`
sent to the parent before this lane acquired/read images or trajectory labels.
The parent requested no commit until this report; no fictitious pre-data commit
is claimed. The experiment worktree began at `ce40de8dcb462a301129b9f2a596ad5b64b951ee`.
Results record that base plus exact uncommitted source hashes. Parameters were
not fitted or changed after inspecting benchmark performance.

## Actual results and their limits

| Unaltered input | All RGB queries | Tracked queries | Local origins / reference reinitializations | First-segment tracking span | Primary first-origin translation RMSE |
| --- | ---: | ---: | ---: | ---: | --- |
| Freiburg 1 desk | 613 / 20.404 s | 589 (96.08%) | 6 / 5 | 5.936 s | **0.0805 m over 179 scored queries**, last error 0.0907 m |
| Freiburg 3 no-structure textured far | 465 / 15.620 s | 406 (87.31%) | 34 / 33 | 5.096 s | **Unknown: no eligible first-origin ground truth** |

The desk run has 18 unknown, 1 initialization and 5 lost queries; there are two
transitions from tracking to nontracking. Consecutive lost queries can create
multiple new references, so five losses are not five independently successful
recovered stretches. Planar has 20 unknown, 25 initialization and 14 lost queries,
with 19 transitions from tracking to nontracking. These denominators retain every
RGB query and do not silently count an initialized zero origin as localization.

The independent scorer uses only the ground-truth pose at each segment's first
reference as an origin transform. It never fits later scale, rotation,
translation or endpoints. All later errors are measured against nearest **past**
ground truth within 20 ms. The primary desk figure covers only its 5.936-second
first tracked segment; it is not 8 cm accuracy for the whole route or a building.

The planar first reference is source RGB index 1. The earliest ground truth is
**83.349 ms after** that reference: no past origin exists. Substituting that future
pose would invent an anchor, so all 153 tracking queries in this first segment
remain unscorable. Desk's first reference is index 18 with a past origin truth
2.29 ms old. See the separate [origin-qualification audit](../../experiments/rgbd-odometry/results/origin-qualification.json),
which publishes only association/count facts, not timestamp/pose rows.

For diagnostic comparison only, independently **oracle-anchoring every restarted
segment** gives translation RMSE 0.0802 m on 588 desk queries and 0.0851 m on 253
planar queries. One desk and 153 planar tracking outputs are unscorable. Those
figures use additional reference origins unavailable to an autonomous tracker;
they establish neither global recovery nor continuous-route accuracy. Some
planar segments have a single tracked query and zero tracked span. Full segment
counts/spans and independent rotation/step errors remain in the aggregate JSON.

## Fixed failure controls

| Altered input | Desk | Planar | Meaning |
| --- | --- | --- | --- |
| All depth zero | 0/613 tracked; all unknown | 0/465 tracked; all unknown | Missing depth never fabricates metric translation |
| First RGB frozen for the entire sequence | **594/613 tracked (96.90%)**, first-origin RMSE **1.3976 m**, maximum **2.1809 m** | **429/465 tracked (92.26%)**; first-origin error still unknown; separately oracle-anchored RMSE **0.2568 m**, max **0.6480 m** | Stale image data can appear more available than real data while being wrong |
| One duplicate RGB source timestamp | 587/613 tracked; 7 origins; 3 tracking→nontracking transitions | 404/465 tracked; 35 origins; 20 tracking→nontracking transitions | Duplicate input breaks continuity; it is not silently bridged |

These are declared synthetic changes to public inputs, not a measured natural
false-positive rate. Frozen-image failures remain unchanged in v1. No image
freshness threshold was retrofitted to remove this result. A later version needs
an independently declared capture/frame-freshness contract and adversarial
frozen/repeated/blank/missing-frame checks before pose promotion.

On this CPU cloud run, unaltered estimator-only median processing was 53.10 ms
per desk query and 40.96 ms per planar query, excluding image decoding. Median
source frame spacing was about 33 ms. These are cloud wall-time measurements
under concurrent work, not phone timing or a real-time guarantee. Complete
unaltered wall times including decode/scoring were 57.41 s and 31.95 s.

## Exact inputs, rights and provenance

| Author archive | Compressed bytes | Observed pinned SHA-256 |
| --- | ---: | --- |
| `rgbd_dataset_freiburg1_desk.tgz` | 344,011,403 | `e983d6830916e66dc4a46a71368046b149b283de87769690e7aa4e0b9483530c` |
| `rgbd_dataset_freiburg3_nostructure_texture_far.tgz` | 211,008,272 | `e4a921052d342fd52fac74509bb75f65149acbda3d31b25f36402041625fdba9` |

Both were anonymously downloaded from TUM's author URLs, which redirect to
`webshare.cvg.cit.tum.de`. The combined 555,019,675 bytes fit the declared
600,000,000-byte budget. Extraction produced 367,285,514 / 233,021,759 bytes and
1,215 / 926 members. Every extracted regular file has a cache manifest SHA-256;
both archives and all files were verified again before replay. These are observed
download checksums, not independently authenticated publisher signatures.

Neither archive includes a README/license/copyright file. The primary
[TUM dataset page](https://cvg.cit.tum.de/data/datasets/rgbd-dataset) explicitly
grants CC BY 4.0; no contrary included notice was found. Attribution: Jürgen
Sturm, Nikolas Engelhard, Felix Endres, Wolfram Burgard and Daniel Cremers,
*A Benchmark for the Evaluation of RGB-D SLAM Systems*, IROS 2012. OpenCV software
is a separate Apache 2.0 dependency with wheel third-party notices; NumPy is BSD.
No upstream odometry/evaluation source or model is copied or vendored.

The [primary file-format source](https://cvg.cit.tum.de/data/datasets/rgbd-dataset/file_formats)
defines separate RGB/depth Unix timestamps and registered 640×480 pixels, uint16
depth /5000 in metres, zero invalid. It explicitly recommends ROS-default
525/525/319.5/239.5 with no extra undistortion for pre-registered depth. The already
applied author depth corrections are not applied twice. That recommendation is
an explicit approximation; the separately computed RGB distortion table is not
silently mixed with registered depth.

Depth association is nearest **past** at most 40 ms old; no future frame/depth,
truth, endpoint or smoothing enters estimation. Source strings are parsed with
Decimal into exact integer nanoseconds. Runtime records retain stream identities,
RGB/depth timestamps, association age and local frame segment. The duplicate
control retains original source RGB index/timestamp separately from the altered
timestamp supplied to the estimator. No acquisition/receipt mapping is invented.
Ground-truth files are hashed independently: desk
`48c4fa61f5d78310ea579f404d31d296738c4210c19c2bdac4a5cdf6bff50831`, planar
`29ea902ab62866c77f510b672c32dc1d71c94541836528cde48aae8845904d7e`.

## Implementation and verification

[Runnable code/instructions](../../experiments/rgbd-odometry/README.md),
[desk aggregates](../../experiments/rgbd-odometry/results/desk.json),
[planar aggregates](../../experiments/rgbd-odometry/results/planar.json),
[16-test log](../../experiments/rgbd-odometry/results/unittest.log) and
[hash/validation manifest](../../experiments/rgbd-odometry/results/validation.json)
are reviewable. Raw images, source timestamp rows, accelerometer files, ground
truth and estimated coordinate rows remain outside Git in an external cache.

The exact runtime was Python 3.12.14, NumPy 2.2.6 and
`opencv-python-headless==4.12.0.88` (`cv2.__version__=4.12.0`), one OpenCV thread,
OpenCL disabled. `pip check` passed. The runner freezes implementation hashes
before execution and refuses output if any method/runner source changes mid-run.

Sixteen meaningful synthetic tests pass: real OpenCV PnP with known metric
transform/outliers, KLT+PnP sign/scale, null loss/reset behavior, source clocks and
past pairing, zero/invalid depth, no truth input, independent scorer anchoring,
safe bounded extraction, caller/prefix immutability, missing/backward source
queries and exact inclusive depth-spread boundaries. Independent read-only review
also exercised clocks, extraction, scorer orientation and future-prefix behavior.
It found the .05 m floating boundary inconsistency; comparison now uses the exact
250 PNG-unit boundary without changing that threshold. A caller-pose alias was
fixed with a defensive copy and regression before the final runs. The two
interim runs were stopped and discarded; no mixed-source result is claimed.

| File | SHA-256 used by final replay |
| --- | --- |
| `odometry.py` | `43691101c595f9483696201e5b4cfe28b017eeb59398655f34617c6810498728` |
| `replay.py` | `ab9ee57714642e28d2343d7de51f2c3ead47f7ffe0d20b773379788fae1942e5` |
| `acquire.py` | `682bfefd87753a793949f5da54377914ac42f4fe0310b324d954047336115719` |

Final aggregate JSON SHA-256: desk
`1b7abb611f2eba138cf696f14c311c6e99d6ff43e7ebf95e404cc00f4e8c8732`, planar
`944f1545e6ebb0bcb09dcb62c30583b310f3ada2e6ce56727ab1383d3163ef7c`.
Application/mobile/browser checks were not rerun for this isolated Python lane;
no existing app, shared tracking core, deployment, phone lab or QR was changed.

## Next executable task

Keep v1 frozen. Declare a separate v2 capture/frame-freshness and origin-truth
qualification protocol before using more reference-selected data. Retain these
frozen/zero-depth/clock failures and the same unchanged v1 comparator. Require
independent motion/observable-geometry evidence before calling availability a
usable pose. A future driver must supply qualified optical calibration, native
RGB/depth timing, capture identity, reset epochs and gravity alignment; camera
optical y is not physical up. No physical floor, walking heading, linked-page
metric transform, phone accuracy, global restart recovery or 30-minute reliable
indoor tracking has been established by this pilot.
