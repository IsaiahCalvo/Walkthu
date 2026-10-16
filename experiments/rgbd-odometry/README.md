# Causal visual/depth odometry pilot

This executes an original OpenCV KLT/depth/PnP estimator on two licensed public
TUM RGB-D sequences. It estimates metric **camera-relative** 3D motion from image
pixels and past depth. It neither relays supplied poses nor uses truth, future
frames, a fitted endpoint or a pretrained model to estimate movement.

The [fixed protocol](protocol.md) was hashed and sent to the parent agent before
this lane downloaded or inspected images/trajectory labels. It specifies both
inputs, feature/depth/PnP gates, clocks, independent scorer and negative controls.
This is a cloud benchmark component, not a shipped mobile camera driver, gravity
solution, floor detector or registration to a provided plan.

Python 3.12, a free external virtual environment, and about 1.2 GB of external
dataset cache are sufficient. No authentication, service, SDK or model payment:

```sh
python -m venv /tmp/walkthu-rgbd-venv
/tmp/walkthu-rgbd-venv/bin/pip install -r experiments/rgbd-odometry/requirements.txt
/tmp/walkthu-rgbd-venv/bin/python -m unittest discover -s experiments/rgbd-odometry -p 'test_*.py' -v
/tmp/walkthu-rgbd-venv/bin/python experiments/rgbd-odometry/replay.py --cache /tmp/walkthu-tum-rgbd --sequence desk --output /tmp/rgbd-desk.json
/tmp/walkthu-rgbd-venv/bin/python experiments/rgbd-odometry/replay.py --cache /tmp/walkthu-tum-rgbd --sequence planar --output /tmp/rgbd-planar.json
```

Each replay runs the unaltered sequence and all three declared controls. Use
`--controls unaltered` for a shorter explicitly partial repeat. Initialization,
unknown and lost outputs remain in query counts; resets create new local frame
segments. No pose is emitted for those states. Segment origins are never joined
by pretending a tracking reset meant zero physical displacement.

`acquire.py` downloads exactly the two declared author TGZs, bounded at
600,000,000 compressed bytes combined. It pins observed SHA-256, re-verifies
cached archives and every extracted regular member, and rejects unsafe paths,
links, devices, duplicate members and extraction bombs. The checksums came from
the initial anonymous download; they are **not** signed publisher checksums.
The source redirects to its author's `webshare.cvg.cit.tum.de` host. Neither
archive contains a README/license notice; the primary dataset page explicitly
grants CC BY 4.0, and no contradictory included notice was found.

Raw archives, RGB/depth images, accelerometer files, timestamps, ground truth and
estimated coordinates stay outside Git. Only derived aggregates and file/code
hashes belong in `results/`. Estimator outputs are hashed without publishing
their coordinates. Raw source RGB/depth timestamp strings, separate clock IDs,
past association age and reference segment are retained in runtime results;
altered control timestamps are separate from original indexed timestamps.

The scorer reads ground truth after estimation. It uses nearest-past reference
poses within 20 ms, with one origin reference per segment and no fitted scale,
later rotation/translation or endpoint constraint. Primary first-segment errors
are separate from all-segment errors that independently re-anchor each restart.
Report their segment spans and loss counts together; short successful segments
are not evidence of continuous building tracking.

Calibration follows the author's explicit recommendation for pre-registered
depth: ROS default 525/525/319.5/239.5, no extra undistortion, depth PNG /5000.
The publisher's separately calibrated RGB distortion table cannot simply be
applied to registered depth. Already-applied depth correction is not repeated.
Asynchronous past pairing and this declared calibration approximation remain
sources of error. A Kinect optical frame does not establish physical up, floor,
walking heading, arbitrary phone carry, live camera compatibility or map pose.

Data attribution: Jürgen Sturm, Nikolas Engelhard, Felix Endres, Wolfram Burgard
and Daniel Cremers, *A Benchmark for the Evaluation of RGB-D SLAM Systems*, IROS
2012, [TUM RGB-D benchmark](https://cvg.cit.tum.de/data/datasets/rgbd-dataset),
CC BY 4.0. Runtime libraries: OpenCV 4.12 (Apache 2.0; retain wheel third-party
notices if redistributing) and NumPy 2.2.6 (BSD). This repository adopts no
upstream odometry source, truth-alignment script, academic-only weights or
proprietary binary. Full licenses remain in the installed dependencies.
