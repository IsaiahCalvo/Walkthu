# Basalt: executed upstream IMU algorithm, bounded headless VIO build

Original Basalt IMU preintegration now compiles and executes in this free Linux
cloud environment. **All nine unchanged upstream tests pass**, covering prediction,
residual/bias Jacobians, covariance, random walk and covariance inverses. A
separate authored wrapper passes 432 assertions: two 200 Hz, one-second analytic
motion cases and invalid-clock/frame/finite-input failure cases. This qualifies
an executed upstream math component; it does not establish phone positioning or
a working full image/IMU VIO pipeline.

The original estimator/linearization sources also **build and link as a headless
subset**, with TBB/fmt and no GUI/rosbag/OpenCV/GT runner. The executed unsupported-
visual control emits **20 finite states with zero camera observations**. The
consumer reports **zero qualified positions**. This is a concrete counterexample
to treating finite state output or `out_state_queue` availability as tracking.
A nominal calibrated feature+IMU trajectory remains a separately declared next
execution task; this checkpoint does not claim successful visual tracking.

The worktree starts at Walkthu `94e776495c6a31dda998493a637e9529823c7274`.
Only this report and `experiments/basalt-runtime` change. No app/shared/lab,
production, phone QR, native install or backend access settings change.

## Pinned source and actual build

[Basalt upstream](https://gitlab.com/VladyslavUsenko/basalt) commit
`0f3b2b52c807f70ff4e2973ce253c73329eea7bc` and its actual overlay-pinned
[basalt-headers](https://gitlab.com/VladyslavUsenko/basalt-headers) commit
`aa441ba3e51050c47ba1902537792a2e4db7e43d` are unchanged clean external checkouts.
Both actual license files grant BSD-3-Clause. The main source's vcpkg submodule
is `1e199d32ad53aab1defda61ce41c380302e3f95c`; its registry baseline is
`05442024c3fda64320bd25d2251cc9807b84fb6f`. That complete vcpkg dependency graph
has not been built or audited as a redistributable application.

The separately [frozen protocol](../../experiments/basalt-runtime/protocol.md),
SHA-256 `693c1d471dd8ff7d68bee54596fe612e5c5d08758fb38b273e454bd7f5b5491e`,
was saved and sent to the parent before any sensor/image/GT data access. No
TUM-VI sensor/image/GT rows have been downloaded or accessed in this lane.

The local runtime initially has GCC 14.2 and Make, with no CMake/Ninja/native
Eigen/TBB. External CMake 3.31.6 and Ninja 1.11.1.4 were installed for this lane.
The first stock CMake configure fails on missing Eigen3. After external Eigen 5.0.1
configuration/installation it advances to a precise **missing TBBConfig.cmake**
error (exit 1). Stock upstream additionally requires Pangolin, native OpenCV and
rosbag unconditionally at configure, despite non-GUI runtime options. This is a
concrete dependency/build boundary, not a product or mobile impossibility claim.

The small component target compiles original upstream tests unchanged with
Eigen 5.0.1, Sophus 1.24.6 and GoogleTest 1.15.2. It builds headlessly, one compiler
job, in 111.876 seconds. Upstream tests pass in approximately 0.5 seconds. Its
authored guard rejects duplicate/backward timestamps, a source gap, NaN,
wrong frame and wrong epoch; returned source target timestamps are explicit and
tested rather than relying on `predictState` to set them. Later valid packets
cannot silently resume a lost
reference. The ideal stationary/+constant acceleration cases have maximum
position/velocity error norms of 5.55e-15 m / 8.98e-15 m/s. Those are synthetic
floating-point checks with known gravity/frame, not sensor accuracy or a usable
IMU-only position estimate. Upstream stochastic covariance checks use their
original random generator; no deterministic replay claim is made for those tests.

## Concrete timing and provenance finding

Original `src/vi_estimator/sqrt_keypoint_vio.cpp` reads the first IMU sample at or
after the first image to initialize gravity. For later images (lines 242–255), it
uses the first later IMU sample's acceleration/gyro values **when the last
integrated IMU time remains before the image target**, temporarily changing that
later sample's timestamp to the target, integrating, then restoring its raw time.
An exact IMU/image-time match does not require that value substitution. This can be **online delayed causal output after waiting for that sample**.
It cannot be labeled target-time-only input or zero-delay current pose. A driver
must retain the actual consumed raw IMU acquisition watermark and the temporary
integration target separately. Unknown sensor-to-host mappings cannot produce
invented acquisition/receipt age.

State output is copied from the latest state after optimization (lines 484–492).
Visualization contains additionally revised older window states (lines 495–510).
The stock saved trajectory uses copied emitted states, not that entire revised
window, but has no receipt clock, consumed-watermark record or revision
qualification. This is source review, not a measured emission-lag result.

The batch runner loads ground truth before processing and unconditionally calls
`alignSVD` at the end (`src/vio.cpp:630`). Its printed fitted ATE is excluded.
No GT initialization of estimator state was found in this source review; startup
uses zero bias/velocity and accelerometer-derived gravity. A separate headless
loader must keep GT unavailable to the estimator process before any accuracy
claim. The [delayed-emission contract](../../experiments/basalt-runtime/delayed-emission-contract.md)
records exact required fields and distinguishes ingestion from consumption and
historical revision from current emission. It is not falsely reported as runtime
instrumentation already delivered.

## Data rights and unspent download

The [primary TUM-VI page](https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset)
explicitly licenses data CC BY 4.0 and accompanying source BSD-2-Clause. Attribution:
David Schubert, Thore Goll, Nikolaus Demmel, Vladyslav Usenko, Jörg Stückler and
Daniel Cremers, *The TUM VI Benchmark for Evaluating Visual-Inertial Odometry*,
IROS 2018. Stereo monochrome images have 16-bit **intensity**, not depth distance;
IMU is hardware synchronized at 200 Hz. The calibrated export already corrects
IMU scale/misalignment and time-aligned GT into IMU frame. Raw sequence offsets
and scale corrections must not be applied a second time.

The [room1 author export](https://cdn2.vision.in.tum.de/tumvi/exported/euroc/512_16/dataset-room1_512_16.tar)
has HEAD 1,707,110,400 bytes and publisher MD5
`51d2b8d93ee4ada47ec0b2d10115dcf8`; sidecar SHA-256
`6babb7839bb9dde0f47b8b1e68085761c9e43e2dcfbb876efcdbfb9e598bbb7c`.
The primary page snapshot SHA-256 is
`ba8f6566abaa746a7e1be54612ea4350e8f699a1ad0df564d2b7118766d77152`.
The loader uses nanosecond source timestamps and separately loads exposure.csv
nanoseconds as seconds. The original [TUM-VI paper](https://arxiv.org/abs/1804.06120), section III-B/page 3,
explicitly defines the image timestamp as the **center of exposure** shared by the
two corresponding stereo images. Paper SHA-256:
`aba8e5054e8caeac0505372e832df35851f4ef0790d97bca270204c93ba0c6b6`.
This resolves the dataset exposure unknown recorded in the frozen protocol.
Native phone exposure/build qualification and timing-error bounds remain unknown.
Archive-internal notices are still uninspected because no archive was acquired;
inspect them before any later sensor replay. Camera
extrinsics/configuration are pinned by shipped-file hashes, not printed pose rows.
No dataset bytes were downloaded while a full qualified image driver is absent.

## Rights of executed dependencies

| Component | Version/reference | Actual license evidence |
| --- | --- | --- |
| Basalt and basalt-headers | Exact commits above | BSD-3-Clause license files, retained externally |
| Eigen | 5.0.1 / `bc3b39870ecb690a623a3f49149a358b95c5781d` | Primarily MPL-2.0; additional BSD/Apache/MINPACK notices retained; unchanged headers |
| Sophus | 1.24.6 / `d0b7315a0d90fc6143defa54596a3a95d9fa10ec` | MIT license file |
| GoogleTest | 1.15.2 / `b514bdc898e2951020cbdca1304b75f5950d1f59` | BSD-3-Clause license file |
| Build tools | CMake 3.31.6 / Ninja 1.11.1.4 | CMake BSD 3-Clause and wrapper Apache 2.0 notices; Ninja Apache 2.0 |

The experimental estimator-subset attempt additionally pins oneTBB 2022.0.0
(Apache 2.0 plus bundled ITT BSD notices), cereal 1.3.2 (BSD 3-Clause), fmt 11.1.4 (MIT),
nlohmann JSON 3.11.3 (MIT) and magic_enum 0.9.7 (MIT). Full archive hashes and actual
license-file hashes are retained. Those selected subset versions are explicit
compatibility probes, not a claim that all upstream vcpkg transitive versions
or redistribution obligations are audited. No OpenVINS GPL code is imported or
silently relabeled as Walkthu's license. No compiled binary is committed.


## Executed headless checkpoint and bounded failure history

The experimental subset compiles original estimator/linearization sources with
oneTBB, cereal, fmt, JSON and magic_enum from the pinned archives, `-O1 -DNDEBUG`,
double only, no fast-math. This is an explicit build variant, not the stock vcpkg
binary. Both original Git trees remain clean. It excludes the image frontend,
decoding, calibration tools and GT-loaded batch executable.

The final main build completes in 536.772 s. A prior 71.709 s attempt was deliberately
interrupted to replace single-parent timeout handling with whole-process-group
termination; cached completed objects were reused. A 20.021 s provenance-probe
rebuild was interrupted to restore serial compiler execution; final serial probe
builds complete successfully in 45.919 s. Alongside the initial 111.876 s component
build, recorded build attempts total 786.298 s, within the original 900 s bound
(including small configure/install setup still leaves margin). The timeout
controller kills the complete compiler process group. There is no hidden
unbounded retry or claim the interrupted attempts passed.

The empty-observation run finishes with exit 0 in 0.276 s: 20 state outputs, 20 finite,
zero visual observations and **zero qualified positions**. Exit0 proves execution,
not visual observability. Raw synthetic debug logs stay external; only counts,
error norms, exit codes and digests are committed. No emission consumed-watermark
instrumentation or physical/native timing qualification is claimed for this run.

[Build/test/source manifests](../../experiments/basalt-runtime/results/validation.json)
and [runnable source](../../experiments/basalt-runtime/README.md) record exact
commands, artifact hashes, source/rights evidence and the nine-test summary.
Three authored acquisition tests also pass: path/link/device rejection, cleanup,
refusal to overwrite an existing destination, and content verification on reuse.
No app/mobile/browser checks were run for this isolated C++/Python-only lane;
Node dependencies are absent and no application code changes.

## Next executable task

Keep this checkpoint and its empty-visual counterexample unchanged. Before the
next build/run, declare a separate authored calibrated trajectory protocol and
budget. Feed consistent generated image features plus IMU into this actual
estimator, with no truth in the candidate process; score only afterward. Include
stereo and explicit monocamera+IMU cases so a known metric stereo baseline cannot
be mistaken for stock mobile monocamera evidence. Record calibration inverse,
IMU/body/camera conventions, raw source clocks and the real consumed later-IMU
watermark at emission. Add support/staleness/loss consumer gates; finite states
alone never authorize position. Only then consider the still-unspent author
room1 download with MD5/SHA, notices and safe extraction before real replay.
