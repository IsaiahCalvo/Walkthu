# Actual original Basalt image + IMU replay: room1

The original licensed Basalt image frontend and VIO backend now execute together
on a complete public recording. This is an executed source qualification step,
not a usable phone tracking qualification. Full-resolution stereo and one-camera
runs each passed the conservative source diagnostic for only **513/2,821 queries
(18.19%), a 25.601 s prefix of 141.004 s**. The fixed low-resolution camera envelope
passed **0/941** queries. Empty and frozen images passed **0/121 each**, although
all emitted finite states. Finite state output alone must never authorize a dot.

## Fixed experiment and actual results

Protocol was fixed before reading this session's sensor/reference rows. No
algorithm, frontend grid, support gate or scorer changed after results. Five
candidate processes all exited0, then the independent scorer opened reference.
All207 frozen runtime hashes remained unchanged. No missing outputs, malformed
rows, unexpected targets, revised targets, clock failures or reported-support
contract violations occurred. Execution success does not mean continuity passed.

| Fixed case | Emitted / selected | Diagnostic supported | Supported span | Translation RMSE / max | Rotation RMSE | Candidate wall |
|---|---:|---:|---:|---:|---:|---:|
| Stereo512×512 + original IMU | 2,821 / 2,821 | 513 | 25.601s | 0.01232 / 0.04058m | 0.5102° | 131.576s |
| Camera0 512×512 + original IMU | 2,821 / 2,821 | 513 | 25.601s | 0.01502 / 0.06402m | 0.5421° | 67.024s |
| Camera0 ≤8Hz,160×120 + original IMU | 941 / 941 | 0 | unknown | unknown | unknown | 21.915s |
| Camera0 empty pixels, first121 | 121 / 121 | 0 | unknown | unknown | unknown | 2.969s |
| Camera0 frozen pixels, first121 | 121 / 121 | 0 | unknown | unknown | unknown | 4.451s |

The reported errors concern only the supported prefix; **they are not whole-run
accuracy**. A single first-emitted-origin SE3 alignment was used, with no scale,
endpoint, trajectory fit or later restart anchor. Ground truth was nearest past
within20ms, unchanged raw source time. First reference lag was1.435275ms; supported
reference lag maximum2.911433ms. Native phone accuracy/physical-up qualification,
camera-to-phone calibration and source-to-host clock mapping remain unknown.
All native-qualified counts are zero.

Post-run descriptive analysis, explicitly separate from the frozen scorer,
explains the limits without changing eligibility:

- At elapsed25.701s, shared landmark IDs dropped below30: stereo26 and mono22.
  The fixed conservative continuity latch then held the remaining run unknown.
  Later2,287 stereo /2,272 mono queries recovered the mechanical feature gates,
  but no same-world relocalization/continuity qualification exists here. These
  are not reported as resumed tracking. This is a wrapper continuity failure;
  it does not establish that the raw Basalt backend permanently lost its state.
- Lowres retained every roughly150ms (median150.005ms;941/2,821 source images,
  1,880 skipped). This causal upper-rate cap is about6.67Hz here, not exactly8Hz.
  Original grid40/config produced only7–19 current IDs and0–16 shared IDs,
  below the fixed30-ID gates. The recording ran to completion; no qualified
  position resulted. Resolution/rate effects were bundled, not isolated.
- Empty/frozen controls each emitted121 finite states over6.0003s. Frozen frames
  even retained high feature counts. Exact transformed pixel comparison rejected
  the repeated bytes before they could imply motion. This is not an exhaustive
  spoof/partial-stereo-freeze detector or native capture-identity proof.

The calibrated recording uses about200Hz IMU. The full nominal image interval
median was50.002ms. Consumed-source IMU lookahead was median2.558141ms,
maximum5.011579ms; maximum observed consecutive consumed IMU gap5.036ms.
These are delayed image-target estimates **at the observed consumed-source
watermark**, not target-time-only/current-position/zero-lag estimates. Same-host
emission-to-receipt maxima were33.510ms stereo and97.233ms mono; the source-to-host
mapping is unknown, so neither is an end-to-end native sensor latency measurement.
No final smoother or original GT-loading/alignment executable was used.

## Actual original implementation

`experiments/basalt-public-replay/public_vio.cpp` directly instantiates unchanged
`FrameToFrameOpticalFlow<float, Pattern51>`, exactly the shipped factory/config
branch, and the original `SqrtKeypointVioEstimator<double>`/linearization archive.
Original `utils/keypoints.cpp` is compiled unchanged. Estimator/frontend math,
shipped thresholds/grid/pattern and VIO config are unchanged; parallelism is
bounded to one TBB/OpenCV worker. Prior audited hooks only observe raw popped IMU
and state-emission metadata. Candidate input has no GT argument or GT loader.

For the author's corrected export, only the offline affine IMU correction is
made identity to avoid applying calibration twice; raw corrected measurements,
source timestamps, axes and online bias estimation remain intact. Author image
times are center-of-exposure; exposure duration is unknown/not used by frontend.
The original calibrated IMU-frame GT export needs no extra raw marker/time shift.

Lowres uses causal source timestamp retention and exact declared INTER_AREA
160×120 resampling/8bit quantization. Double-sphere focal lengths and principal
points use the same pixel-center anisotropic transform; xi/alpha/extrinsics are
unchanged. This known calibration transform is not evidence that native Go
intrinsics/aspect/exposure, IMU extrinsics or acquisition mapping are known.

The binary preserves source int64ns, clock/frame epochs, original camera index,
actual consumed watermark, emission/receipt clocks, revisions, losses and null
native fields. Wrapper feature/clock/source gates are diagnostics, not calibrated
uncertainty or observability. Phone pose still does not identify walking direction.
This experiment does not identify floors, constrain noisy plan walls, or turn page
adjacency into metric registration. No application/Expo/QR changes were made.

## Build, tests, acquisition and licensing

- Basalt0f3b2b52c807f70ff4e2973ce253c73329eea7bc and
  headersaa441ba3e51050c47ba1902537792a2e4db7e43d, upstream clean, BSD3.
  Original Eigen/MPL2 and other pinned dependency terms remain separate.
- New Debian tools were selected from signature-verified trixie metadata:
  OpenCV4.10.0+dfsg-5 dev headers matching installed runtime and
  OpenGV1.0+1git91f4b1-8+b2. New transfer15,980,865B; regular extraction45,469,356B,
  under500MB/2GiB. Initial incorrect sqv CLI option failure is retained.
- Three actual serial `-j1` build attempts succeeded:92.690s,46.419s,43.527s;
  total182.635s within900s. Later two were pre-data acquisition/clock safety
  fixes, not estimator tuning. Source/binary/dependency hashes are retained.
  Cross-agent compiler overlap uncertainty was reported by the other owner;
  these wall times are not a controlled throughput benchmark.
- Native31 projection/identity-IMU assertions pass. Four authored queue/image/
  raw-IMU-gap probes pass, including explicit missing-image exit3/unknown and
  a consumed45ms gap latching unknown. Initial and final test history retained.
  Manual selftest command/exit/duration is explicitly attributed in its receipt.
- Ten pre-data Python scorer/harness tests passed; final12 pass including two
  additive post-run descriptive-span/latch tests. Future reference, unsafe first
  origin, wrong clock/frame/epoch/revision, losses and interrupted stale-success
  behavior have regression checks. No app tests are claimed by this lane.
- Five real candidate wall times total227.935s; including4.198s of all authored
  native checks,232.133s stays within the predeclared600s budget. No replay rerun.
- One author room1 transfer1,707,110,400B, publisherMD5 verified, SHA below;
  1,702,770,172 regular extracted bytes within2GB/6GiB budgets. Initial strict
  extractor rejected archive symlinks and cleaned partial output. Root authorized
  a separate mechanical amendment that skips exactly two unused DSO image aliases,
  creates/follows no links, rejects any other link/type/path issue, and adds no
  transfer or method change. Amendment source/allowlist existed before extraction;
  checksum receipt was captured during extraction, not falsely dated prelaunch.
  Both strict failure and successful amendment evidence remain.
- Dataset grant is explicitly **CC BY4.0** on the TUM-VI author page. No internal
  README/LICENSE/COPYING was found among5,671 members. Attribution: David Schubert,
  Thore Goll, Nikolaus Demmel, Vladyslav Usenko, Joerg Stueckler, Daniel Cremers,
  *The TUM VI Benchmark for Evaluating Visual-Inertial Odometry*, IROS2018.
  [Dataset and license](https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset).
- **Actual local native dependency closure is not wholly permissive.**169 observed
  loaded libraries and127 copyright notice hashes include OpenCV imgcodecs→GDAL→
  Poppler with GPL2/GPL3 notices. This is a local undistributed source experiment;
  no such binary/dependency was added to Walkthu/app/browser bundles. Scoped MIT
  applies only to original harness code. Future distributed native builds need a
  separate actual-closure license assessment; no project relicensing is implied.

Raw imagery/IMU/reference/poses and upstream logs containing matrices remain external.
Committed artifacts contain code, hashes, notices/metadata and derived aggregates.
The dataset archive is licensed public input, not an owner/customer upload.

## Exact evidence and next executable work

Input author URL:
https://cdn2.vision.in.tum.de/tumvi/exported/euroc/512_16/dataset-room1_512_16.tar

| Artifact | SHA256 |
|---|---|
| Author room1 archive | 20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f |
| Public protocol | 34a0df6297cb32485bd2b911e4fdb6c5acafb237f398c3df927e679460202fc2 |
| 207-input runtime freeze | 4decd2de006b6567a13405f471bae49df5af7d985b0d74e820194a8ef15c0501 |
| Executed binary | 725d8f173399d252c192d0a8f11b8e02bc2f56823331dab15ea02d8c24a78255 |
| Original VIO static archive | 5ff6f9a77d93598cbf8e8ca6301dc4f888217ae204e78a683caf8223ba3a08c6 |
| Actual five-case replay aggregate | eb5f70539135bb846e5749df62dee5ad40de95ee120953cc5233c2471efc95c3 |
| Reference file, scorer-only | 24c577e2dcddcd54a4b5d9d988277d00b3b1b64785033bce93775da75eb95fa5 |
| Pre-data independent audit | b57a1db3493ca30018676a52966f0128210d02b587e8a23b49630273f4eefb27 |

Run identity96bd99335e3b46dc94559b45d5b45b9b. Exact commands, exits, budgets,
versions, output hashes and selected intervals are in `results/replay.json` and
`results/execution-before-truth.json`. Frozen sources/inputs can be verified
without opening raw rows using `runtime-freeze.json`. Post-run relative spans/
gate counts are in `results/support-description.json`; they never amend scores.
Final independent aggregate/report audit and noncircular final manifest verify
publication consistency, not independent recalculation of raw coordinate RMSE.

Concrete next work is saved in `experiments/basalt-public-replay/next-tasks.md`:
measured sparse-IMU envelope; independently versioned lowres detection/continuity
qualification with adversarial controls; same-walk calibration sensitivity and
online observability. Room1 is now known regression data, not a new held-out
benchmark for later adaptations. None requires another owner walk, paid service,
mandatory pre-survey or invented phone calibration.
