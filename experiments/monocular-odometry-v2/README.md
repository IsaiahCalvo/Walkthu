# Conservative causal monocular geometry v2

This is a runnable variant of the retained v1 RGB-only estimator, not a metric
provider. Rotation explanation, homography dominance, parallax/coverage and
multi-frame provisional gates reduce false translation authorization while
allowing explicit abstention. Read the frozen `protocol.md` before interpreting
availability or comparing results. Metric position, physical floor and walking
heading remain unknown; camera yaw is not walking direction.

The original v1 MIT core/scorer are imported read-only with fixed SHA checks.
No v1 files or application/phone-lab code change. OpenCV/NumPy remain separately
licensed free dependencies, pinned by `requirements.txt`. The sibling v1 folder
must exist. Use an external venv, never alter phone-lab dependencies.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 BLIS_NUM_THREADS=1 \
  /path/to/venv/bin/python -m unittest discover -s experiments/monocular-odometry-v2 -v
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 BLIS_NUM_THREADS=1 \
  /path/to/venv/bin/python experiments/monocular-odometry-v2/controls.py \
  --output /tmp/walkthu-monocular-v2/controls.json
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 BLIS_NUM_THREADS=1 \
  /path/to/venv/bin/python experiments/monocular-odometry-v2/replay.py \
  --cache /absolute/public/tum-rgbd-data --xyz-cache /absolute/public/tum-rgbd-v2-data \
  --output /tmp/walkthu-monocular-v2/real.json
```

The cache layout/observed author checksums are recorded in the protocol and
v1 acquisition helper. This lane downloads nothing. RGB-only first180 native
queries of desk/planar are **known development** regressions; first180 fr1_xyz
queries are held out for this monocular variant, not a new phone/device. All
three variants and two matched development v1 prefixes share a 300-second
monotonic wall budget. A partial stop records unprocessed counts and exits2;
it does not fabricate emitted unknown events or successful complete replay.

A bootstrap is provisional until three subsequent accepted PnP frames and at
least100ms source-clock duration pass. No initializing pose is backfilled.
Every emitted pose belongs to the latest consumed frame, with a defensive raw
clock/epoch/frame/calibration watermark and zero future-input lookahead.
Acquisition-to-publication latency and session clock mapping remain explicitly
unknown. This is not zero physical latency. Invalid/duplicate packets cannot
advance that watermark or promote the provisional map.

Source hashes are captured before and checked after execution. Save all output
outside Git first; failure summaries are written before nonzero exit. Output
contains aggregate states/segments/errors/hashes only, not pixels or trajectory
rows. Authored rounded/fixed-size patch rasters are not physical camera
simulations or real-world false-positive rates. Heldout truth is parsed only
after all causal estimator/baseline runs finish, and never reaches the estimator.
A one-scalar future-truth position fit is explicitly an **offline oracle
scale-aligned diagnostic**, not metric accuracy available to Walkthu.

TUM measurement data is CC BY4.0, Sturm, Engelhard, Endres, Burgard and Cremers,
“A Benchmark for the Evaluation of RGB-D SLAM Systems,” IROS2012.
https://cvg.cit.tum.de/data/datasets/rgbd-dataset
Calibration: https://cvg.cit.tum.de/data/datasets/rgbd-dataset/file_formats
OpenCV4.12 is Apache2.0, NumPy2.2.6 BSD3 with bundled component notices. Original
new code and reused v1 helpers retain MIT notices. No upstream binary, RGB/depth
image, coordinate row, private trace or customer document is committed.
