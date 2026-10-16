# Actual causal RGB-only odometry: implemented, not qualified

The new `experiments/monocular-odometry` executes RGB-only essential-matrix
initialization, sparse triangulation, LK tracking, causal PnP and past-anchor map
replenishment. It retains at most 800 features/landmarks and one prior image.
**It is not a usable metric motion provider:** high geometric tracking availability
coexists with severe orientation drift and false translational initialization in
authored rotation-only raster stress fixtures. No app/shared/phone-lab code,
production deployment, stable QR, inbox access or customer document changed.

## Frozen method and evidence boundary

- Original protocol SHA256:
  `2f63c9ef1b3123b52d712482f41464b979fa435e374e0d4dba12e46812e178df`.
- Separate pre-image checksum-transcription correction SHA256:
  `ca3584a6d1c05e9a096d199f2ed59684341db0e0532602bb8ff746c580fb502e`.
  The frozen desk checksum accidentally had 65 hex characters, appending `3`
  from the following byte count. Original bytes remain intact; the amendment
  supplies the independently verified 64-character SHA. No thresholds changed.
- Both were communicated before this lane opened a real RGB index/image or
  ground-truth rows. The separate RGB-D lane acquired the public cache; this
  lane reused it read-only and independently checked archives, selected RGB,
  index and truth-file hashes. No depth images were read/decoded in this lane.
- Inputs are the author's CC BY 4.0 TUM desk and independent planar stress
  sequences, not a phone walk. Publisher RGB calibration is explicit: fr1 RGB
  is undistorted using its RGB table; fr3 RGB is already undistorted. Neither
  calibration nor Kinect timestamps describe an iPhone/Android/Surface camera.
- Estimator receives only past/current image pixels, source timestamp, source
  frame/epoch and calibration. It receives no depth, truth, gravity, user fixes,
  IMU, future frame, page link, annotation, hallway or walking heading.
- Initial baseline length is one **arbitrary unit**. Segment origin and scale
  restart independently after loss. `metric_position` and `walking_heading`
  remain null. Camera orientation is not walking direction.
- Truth parsing starts only after all causal estimator runs finish. Nearest-past
  reference <=20 ms; no future interpolation. Only the first tracking segment
  is scored, with one first-matched origin/orientation alignment. Later segments
  are not stitched, rescaled or silently omitted from availability counts.
- Metre-valued translation numbers below are an **offline oracle scale-aligned
  diagnostic**, one positive scalar fitted against all matched future truth.
  They are not metric accuracy available to Walkthu, user calibration, an
  estimator input, or a confidence bound.

## Actual unchanged public replays

| Result | Freiburg 1 desk | Freiburg 3 nostructure_texture_far |
| --- | ---: | ---: |
| RGB queries | 613 | 465 |
| Geometrically accepted tracking | 600 / 613 (97.88%) | 386 / 465 (83.01%) |
| Initializing / lost queries | 8 / 5 | 75 / 4 |
| Independent segments | 6 | 28 |
| Longest contiguous tracking | 239 queries / 7.936262 s | 271 queries / 9.115750 s |
| First segment initialization latency | 0.100006 s | 0.840117 s |
| First tracking segment matched references | 161 / 161 | 271 / 271 |
| First-segment orientation RMSE | **42.054928 degrees** | **10.404766 degrees** |
| First-segment orientation endpoint error | **87.388331 degrees** | **25.624729 degrees** |
| Offline oracle-scale diagnostic RMSE | 0.769425 m | 0.286277 m |
| Offline oracle-scale diagnostic endpoint | 1.510935 m | 0.599144 m |
| Oracle scalar, m / arbitrary unit | 0.0259275723 | 0.0650627266 |

The scored segments cover only 161/613 and 271/465 total queries respectively;
the table does not claim whole-route accuracy. No scale is returned to the
estimator. Severe drift remains even with future-truth scalar fitting. These
results reject treating `tracking` state or surviving PnP inliers as reliable
physical displacement.

The full desk frozen-first-image, zero-image and duplicate-source-timestamp
controls all return zero tracking poses. Changing future images after the first
100 queries preserves the complete first-100 result fingerprint exactly. These
are useful software controls, not physical validation; they do not detect the
rotation-only counterexample below. The planar replay requests no negative
controls (`controls: {}`, `controls_requested: false`); its control gate is
explicitly null/not-run, not passed.

## Retained rotation and planar counterexamples

`synthetic_controls.py` runs actual image tracking/geometry on fixed authored
fixtures. Corners come from rendered patches, not mocked feature correspondences.
These fixtures use rounded patch centers and fixed patch sizes/orientation;
they are **not physically validated camera simulations or real-world FPRs**.
The control parameters were declared before their first executions. No algorithm
threshold was adjusted after reading real or synthetic results.

- Nonplanar, zero camera translation, Y rotation .0015 rad/frame: 16 initializing,
  **14 tracking**, one false translational bootstrap.
- Nonplanar, zero camera translation, Y rotation .0030 rad/frame: 8 initializing,
  **22 tracking**, one false translational bootstrap.
- Planar, zero camera translation, Y rotation .0030 rad/frame: 10 initializing,
  **20 tracking**, one false translational bootstrap.
- Planar translation .025 authored units/frame: 9 initializing, 21 tracking;
  successful geometric acceptance does not resolve monocular scale/ambiguity.

The rotation-abstention qualification gate **fails** and the command saves the
aggregate before exit 1. That failure is intentional evidence retention, not a
passing quality claim. By contrast, direct noiseless analytic nonplanar
pure-rotation correspondences correctly abstain. The raster/LK counterexample
demonstrates fragility of the bootstrap under this authored image discretization
and appearance, not a proven analytic pose-inversion bug.

## Implementation audits and meaningful checks

Twenty-two Python tests pass. They execute essential recovery, triangulation and
PnP on authored nonplanar geometry, image-to-pose tracking, static/blank/duplicate
abstention, pure analytic rotation, authored planar/rotation stress, prefix
causality, invalid input, gap/epoch/source changes, immutable pose/calibration,
nearest-past-only independent scoring and retained failure output. A CLI
regression injects a failed control only to verify save-before-nonzero behavior;
it is not used as estimator performance evidence.

A separate read-only reviewer confirmed pose inversion and world/camera signs,
past-anchor triangulation, <=800 state bounds, and absence of depth/truth leakage
or hidden per-step rescaling. Review caught and implementation corrected:

- Clock watermark identity follows declared epoch/domain/semantics. A lower
  timestamp in a genuinely new clock epoch can seed a new segment. Image
  dimensions, pixel frame and calibration changes reset the map but cannot
  rebase the same clock. Crop/frame rollback and increasing-clock geometry
  resets have separate regressions. Invalid/duplicate same-source timestamps
  never update accepted image/time.
- Every result copies input epoch, source frame, calibration identity, raw clock
  and explicit unknown native build, even a rejected packet. Calibration arrays
  are defensively copied/read-only.
- Failed negative/causality summaries are written before nonzero exit; source
  hashes are captured before and checked after execution. Unrequested control
  gates remain null/not-run, with a CLI regression for that state.
- `perf_counter` measurements are **wall latency**, including scheduling
  contention. Final aggregates separately record `process_time` process CPU.
  Both cover `accept()` only, excluding image decode and undistortion. Neither
  establishes end-to-end throughput or phone performance. Final commands also
  set OPENBLAS/OMP/MKL/BLIS thread counts to 1; observed replay processes each
  had one OS thread. Earlier precursors only set OpenCV threads and retained
  an unqualified NumPy BLAS pool, so are not the final timing evidence. Earlier precursor
  output named wall timing `estimator_cpu_ms`; that naming was corrected before
  final evidence and is not a CPU claim.

No npm application code changed in this lane; the required monorepo verification
attempt and its unrelated baseline failures remain recorded in the parent runtime
integration evidence. These Python/real-data checks do not claim that full gate
passed, or that physical phone positioning was tested.

## Reproduction and next executable work

See `experiments/monocular-odometry/README.md` for commands. Use the external
pinned free CPU venv and verified public cache; no phone, credentials, customer
plan, AI, paid build/service or new survey. Original code is MIT; NumPy/OpenCV
and TUM data retain separate licenses and notices.

Do not feed these arbitrary translations to the shared metric `xM` provider.
A next estimator experiment should preregister multi-model/rotation-degeneracy
qualification and temporal bootstrap consistency, retain this exact baseline,
and label these two recordings as development evidence after these observations.
Use a separately declared permitted held-out sequence before claiming an
improvement. Gravity/camera-frame calibration, scale, source-clock alignment,
mobile execution and physically defensible carry qualification remain separate
requirements. A future two-fix page-pixel registration could explicitly accept
arbitrary visual units, but would need its own frame/plane/uncertainty contract;
page adjacency does not supply metric registration or solve camera calibration.

## Saved exact evidence

`experiments/monocular-odometry/results/manifest.json` records exact commands,
exit statuses, dependency versions, observed single-thread process count,
execution base and SHA256/bytes of the original source, protocol, reports and
aggregate artifacts. `desk.json` and `planar.json` are the completed final-source
public replays; `synthetic-controls.json` retains the failed rotation gate;
`tests.txt` records the actual 22-test worktree run. Both final real-data scores
and query states exactly reproduce the initial observations after the clock/
provenance/reporting corrections; no algorithm threshold changed. Independent
read-only final review also passed all 22 tests and found no remaining blocker
for this explicitly unqualified research implementation.

The aggregate artifacts were recursively checked for trajectory/pixel/raw-clock/
coordinate-row keys, and every embedded source checksum matches the committed
Python files. No images, binary dependencies, ground-truth pose rows, estimated
trajectory rows or private trace are committed. The failed rotation eligibility
gate and severe real orientation drift remain visible; this result does not
complete or physically qualify Walkthu's tracking MVP.
