# Causal monocular odometry experiment

This is an actual RGB-only estimator: Shi-Tomasi/LK tracks, essential-matrix
initialization, triangulated sparse landmarks, causal PnP and map replenishment.
It does not consume depth or truth and does not return metric position or walking
heading. The first baseline is one **arbitrary unit**, with independent origin
and scale after every loss. Camera attitude is not pedestrian heading.

Read `protocol.md` and the retained checksum transcription correction in
`protocol-amendment.md` before interpreting results. They were frozen before
real imagery/ground-truth access. Thresholds are engineering gates, not calibrated
confidence. Source image timestamps have unqualified acquisition error; this
pilot does not establish a browser/Expo source-clock mapping.

Use an external free CPU venv with the pinned `requirements.txt`. No application
or phone-lab dependencies change:

```sh
python -m venv /tmp/walkthu-monocular-venv
/tmp/walkthu-monocular-venv/bin/pip install -r experiments/monocular-odometry/requirements.txt
/tmp/walkthu-monocular-venv/bin/python -m unittest discover -s experiments/monocular-odometry -v
```

This lane reuses the sibling RGB-D acquisition's **public** verified cache,
read-only. Its layout is `{desk,planar}.tgz`, `{desk,planar}-manifest.json` and
`{desk,planar}-extracted/<publisher-directory>`. Manifests hold per-file SHA256
and bytes. The runner independently verifies both archive bytes/hashes, RGB
index, all selected RGB frames and truth-file bytes. It does not open depth
images or parse truth coordinates until all causal generation is finished.
The archive checksums identify observed author downloads, not publisher-signed
checksums. No private recording or customer plan is needed.

```sh
/tmp/walkthu-monocular-venv/bin/python experiments/monocular-odometry/replay.py \
  --cache /absolute/path/to/tum-rgbd-data --sequence desk --controls \
  --output /tmp/walkthu-monocular/desk.json
/tmp/walkthu-monocular-venv/bin/python experiments/monocular-odometry/replay.py \
  --cache /absolute/path/to/tum-rgbd-data --sequence planar \
  --output /tmp/walkthu-monocular/planar.json
```

The output contains aggregate availability, explicit unknown reasons, segment
lengths, CPU timing, input/source hashes and independent diagnostics. It contains
no pixels or trajectory rows. During execution, pose arrays exist only in local
memory for scoring and causal-prefix hashing; no trajectory is written. Outputs
must be outside the Git checkout; review aggregate content before copying a
report into Git. State is bounded to 800 features/anchors/landmarks and one
previous image; offline evaluator records are bounded to 5000 source queries.

Truth scoring aligns orientation and origin once at the first matched emitted
pose in the **first tracking segment**. Only nearest-past references <=20 ms
are accepted. Other segments receive availability statistics, never a stitched
path. The optional metre-valued position result is explicitly an **offline
oracle scale-aligned diagnostic**, with one scalar fitted against all matched
future truth. It is not metre accuracy available to the app, a user fix, a
calibration procedure or an estimator input. No metric provider integration is
authorized by a successful replay.

TUM measurement data: CC BY 4.0, Sturm, Engelhard, Endres, Burgard and Cremers,
“A Benchmark for the Evaluation of RGB-D SLAM Systems,” IROS 2012.
Publisher: https://cvg.cit.tum.de/data/datasets/rgbd-dataset.
Calibration: https://cvg.cit.tum.de/data/datasets/rgbd-dataset/file_formats.
OpenCV 4.12 is Apache-2.0; the wheel includes its third-party notices. NumPy 2.2.6
is BSD-3-Clause with bundled component notices. They are dependencies, not
relicensed by the original-code MIT license in this directory. No upstream
source/binary, dataset image or ground-truth pose is copied into this repository.

This experiment is not physically qualified on iPhone, Android or Surface,
and Python/OpenCV does not execute inside Expo Go. The separate typed-array
visual frontend and pixel capture paths require their own mobile integration,
calibration, timing and scale qualification. Failed/degenerate segments remain
failed; the runner never fills them using annotations, page links or guessed
walking direction.

Run the retained rotation/planar image stress fixtures separately:

```sh
/tmp/walkthu-monocular-venv/bin/python experiments/monocular-odometry/synthetic_controls.py \
  --output /tmp/walkthu-monocular/synthetic-controls.json
```

For this frozen baseline, this command **exits 1 after saving evidence** because
all three authored rotation-only fixtures falsely bootstrap translational
geometry. See `results/synthetic-controls.json`; this is a failed qualification
gate, not a physically validated simulator or real-world FPR. Unit tests still
pass because they verify correct failure retention and unknown metric/heading
outputs; they do not assert that noisy rotation is reliably rejected.
The independent planar replay requests no negative controls (`controls: {}`,
`controls_requested: false`); its `negative_and_causality_controls_pass` value
is null/not-run. The desk controls were not rerun on the planar sequence.

For the frozen single-thread replay, prefix commands with
`OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 BLIS_NUM_THREADS=1`;
OpenCV is also configured to one thread by the runner. CPU timing uses
`process_time`; wall timing uses `perf_counter` and includes scheduling contention.
Both exclude image decode/undistortion and are not mobile throughput evidence.
