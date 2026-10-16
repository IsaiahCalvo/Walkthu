# Free camera tracking beyond WebXR: executable next paths

Source investigation: October 15, 2026 ET / October 16 UTC. **Lack of WebXR does
not end free iPhone camera tracking.** Safari exposes ordinary camera frames;
an original or suitably licensed browser VO backend can process them locally.
The remaining work is estimator implementation and qualification, rather than
an unavailable camera API or a mandatory paid service. Browser monocular VO does
not automatically provide metric scale, gravity, a floor or pedestrian heading.

This audit inspected existing device/runtime and executed OSS reports first.
It adds primary-code findings, actual publisher archive sizes and a bounded
independent pose-reference audit. No camera imagery/archive, model, customer
document, proprietary source or native build was downloaded; no estimator or
phone-accuracy result is claimed here. One public ground-truth text file was
read under an explicit 1,000,000-byte cap for timing/format metadata only. Its
coordinate rows are not reproduced or committed.

## Browser frame path is real, separately from native Expo Go

[WebKit's Safari 11 announcement](https://webkit.org/blog/7763/a-closer-look-into-webrtc/)
documents camera capture on iOS 11 through `navigator.mediaDevices.getUserMedia`.
[Safari 15.4's release](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/)
explicitly adds `requestVideoFrameCallback` to video elements, including the
iOS/iPadOS release. This is stronger evidence than inferring Safari camera
capability from its WebXR support. Installed device/runtime behavior still
requires capability probing and permission; this audit used no physical phone.

Smallest local capture adapter:

1. In HTTPS/localhost and an explicit camera action, request `video` only with
   environment-facing camera, modest ideal dimensions/frame rate, and `audio:
   false`. Attach the returned stream to a muted `playsInline` video, call
   `play()`, and retain the actual negotiated `MediaStreamTrack.getSettings()`.
   Camera denial, missing hardware and unsatisfied constraints are states.
2. Use video-frame callbacks to draw the current frame into a Canvas 2D buffer
   and obtain grayscale bytes for the local estimator. Never upload pixels.
   Runtime-probe `requestVideoFrameCallback`; an animation-frame fallback must
   detect repeated `mediaTime` and must not invent new captured frames.
3. Preserve callback receipt `performance.now()`, raw `mediaTime`,
   `presentedFrames`, optional `captureTime`, dimensions, crop/rotation and
   camera identity. The [rVFC draft](https://wicg.github.io/video-rvfc/) defines
   `captureTime` for local capture and says it **SHOULD** be present for
   getUserMedia/WebRTC, rather than guaranteeing it. Missing capture time stays
   unknown; media presentation time and nominal FPS are not acquisition time.
4. Stop tracks, cancel callbacks and dispose buffers on stop/unmount; handle
   mute/end, hidden-page delivery and camera/dimension changes as loss or new
   frame epochs. Browser IMU, if separately permitted, retains its own source
   clocks until synchronization is demonstrated. A Surface's browser can take
   the same frame route without pretending every Surface has an IMU/barometer.

Use single-thread JS/WASM first: browser `WebAssembly` is a distinct capability
from React Native Hermes, and a pthread build would add cross-origin-isolation
and deployment requirements. The parallel Expo investigation found a separate
potential stock-Go camera-texture path and a native timestamp limitation; see
`expo-camera-motion-next.md`. Neither path justifies requiring a paid build.

## What the actual OSS code permits and does

| Candidate and inspected revision | License and concrete entry point | Executable value and actual limit |
| --- | --- | --- |
| [**OpenCV 4.12.0**](https://github.com/opencv/opencv/tree/49486f61fb25722cbcf586b7f4320921d46fb38e), commit `49486f61fb25722cbcf586b7f4320921d46fb38e` | Apache-2.0; `platforms/js/build_js.py`, `platforms/js/opencv_js.config.py` | Maintained native/browser primitives. Default JS whitelist includes LK/feature tools and `solvePnP`, `solvePnPRansac`, `Rodrigues`. It **does not include** `findEssentialMat`, `recoverPose` or `triangulatePoints`. A tutorial assuming those APIs exist in an arbitrary stock `opencv.js` is incomplete. Add audited bindings/C++ wrappers and build with free Emscripten, or implement a separate minimal backend. No such build ran here. |
| [**Basalt**](https://github.com/VladyslavUsenko/basalt/tree/0f3b2b52c807f70ff4e2973ce253c73329eea7bc), `0f3b2b52c807f70ff4e2973ce253c73329eea7bc`, last commit inspected March 22, 2026 | BSD-3-Clause; `src/vio.cpp`, `include/basalt/vi_estimator/vio_estimator.h` | Real VO/VIO with input vision/IMU queues. Native CMake requires Eigen, TBB, OpenCV, Boost, lz4, fmt, CLI11, magic_enum, JSON, opengv, rosbag, Pangolin, basalt-headers and GTest. It is a strong free offline/reference candidate; there is no verified drop-in Safari build in this audit. Removing desktop UI/I/O and threading for WASM is implementation work, not proof of impossibility. Audit transitive notices before redistribution. |
| [**OpenVINS**](https://github.com/rpng/open_vins/tree/69488123ed9362dd44b6f28e7f4680abbff1442b), `69488123ed9362dd44b6f28e7f4680abbff1442b`, last commit inspected November 30, 2025 | **GPLv3**, not permissive; `ov_msckf/src/core/VioManager.h:75–81` exposes `feed_measurement_imu`/`feed_measurement_camera` | Real visual-inertial reference. CMake needs Eigen, OpenCV, Boost and Ceres, with ROS variants detected separately. Free research use is available; adopting/distributing it is a copyleft integration choice, not a fee. Do not silently call GPL permissive or mistake a native build for a stock Expo Go module. |
| [**AlvaAR**](https://github.com/alanross/AlvaAR/tree/7796af500ee92001ac2a9888363ff64d7a3bee75), `7796af500ee92001ac2a9888363ff64d7a3bee75`, last commit inspected July 3, 2023 | GPLv3; `src/system.js` and `src/slam/src/embind.cpp` expose `findCameraPose(ImageData)` | A concrete existing browser SLAM reference, including a 4,330,870-byte `dist/alva_ar.js` blob listed by its source tree; no binary was fetched/executed here. `src/libs/build.sh` includes a default non-pthread build. It is stale compared with the maintained native candidates and not a permissive dependency. See important code failures below. |
| [**JSfeat**](https://github.com/inspirit/jsfeat/tree/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3), `4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3`, 2018 | Root MIT with embedded third-party provenance/notices; FAST/LK/linear algebra | Small pure typed-array frontend, useful where Hermes WASM is absent. It is not a calibrated essential-pose or VIO backend. Parallel lane executed its LK call on an authored translation fixture; that result belongs to its report, not a real-camera accuracy claim here. Preserve upstream notices, including historical OpenCV-derived parts. |

AlvaAR's apparent VIO method is particularly unsafe to adopt from its API name.
In pinned [`src/slam/src/system.cpp`](https://github.com/alanross/AlvaAR/blob/7796af500ee92001ac2a9888363ff64d7a3bee75/src/slam/src/system.cpp):

- Lines 75–81 parse gyro/acceleration/timestamp into local variables and never
  integrate or use them. Line 83 substitutes `system_clock::now()`.
- Lines 85–103 combine visual translation with the supplied orientation; the
  function returns `1` even when visual tracking did not succeed. This is not
  independently verified, synchronized inertial metric VIO.
- `src/system.js:47,84–139` defaults to a guessed 45-degree FOV and zero
  distortion, rather than calibrated phone intrinsics. A matrix returned by
  that path is not proof of metres or correct scale.

This is an actionable source failure to preserve in a standalone comparison,
not a reason to stop implementing camera tracking. Browser-only essential
geometry also has a fundamental scale ambiguity: setting every recovered
translation vector to one metre would fabricate speed. A usable monocular VO
backend needs a maintained triangulated map/PnP track or an equivalent scale
state, appropriate calibration and explicit loss/initialization behavior.

## Permitted dense pose reference, with actual byte limits

The [TUM RGB-D publisher](https://cvg.cit.tum.de/data/datasets/rgbd-dataset)
explicitly grants measurement data **CC BY 4.0**, with accompanying code under
separate BSD-2-Clause terms. Cite Jürgen Sturm, Nikolas Engelhard, Felix Endres,
Wolfram Burgard and Daniel Cremers, *A Benchmark for the Evaluation of RGB-D
SLAM Systems*, IROS 2012. The source is recorded indoor RGB/depth and independent
motion capture, not a mandatory building survey or a customer's drawing.

Anonymous publisher HEAD requests returned HTTP 200 and exact Content-Length:

| Publisher archive under `https://cvg.cit.tum.de/rgbd/dataset/` | Observed bytes | Role |
| --- | ---: | --- |
| `freiburg1/rgbd_dataset_freiburg1_desk.tgz` | **344,011,403** | Preferred ordinary handheld scene for the first metric RGB-D replay; 23.40 s publisher duration. |
| `freiburg1/rgbd_dataset_freiburg1_xyz.tgz` | 448,204,271 | Controlled mainly translational debug sequence; not falsely described as a general building walk. |
| `freiburg1/rgbd_dataset_freiburg1_rpy.tgz` | 410,268,381 | Mainly rotational motion control. |
| `freiburg3/rgbd_dataset_freiburg3_nostructure_texture_far.tgz` | 211,008,272 | Smaller explicit low-structure/planar stress case, not a substitute for ordinary-scene qualification. |

No archive was downloaded by this lane. No publisher content hash for these
TGZs was verified here; Content-Length/ETag are not content checksums. Before a
replay, freeze a protocol, acquire one selected archive with a **400,000,000-byte
network cap for desk** (512,000,000 if explicitly choosing xyz), compute and
reverify SHA-256, enforce a separate extracted/cache byte cap, inspect included
README/license notices for contradictions, and reject traversal/link members.
Do not download both 300+ MB ordinary archives under a claimed 300 MiB total.
The executable agent is selecting its final bounded subset before prediction.

The separate publisher
[`desk-groundtruth.txt`](https://cvg.cit.tum.de/rgbd/dataset/freiburg1/rgbd_dataset_freiburg1_desk-groundtruth.txt)
was read under the 1 MB metadata cap: **158,143 bytes**, SHA-256
`48c4fa61f5d78310ea579f404d31d296738c4210c19c2bdac4a5cdf6bff50831`.
It has **2,335 eight-field poses**, no malformed/nonincreasing timestamps,
23.3995 s duration, median interval approximately 10 ms and maximum 50 ms.
These are reference-density checks only; no coordinate/pose error or estimator
score was calculated. Ground truth remains evaluator-only.

[Publisher file formats/calibration](https://cvg.cit.tum.de/data/datasets/rgbd-dataset/file_formats)
settle important traps before implementation:

- RGB and depth have **separate Unix-second source timestamps**; pre-registered
  pixels correspond spatially 1:1, not a guarantee of simultaneous exposures.
- PNG RGB is 640×480; PNG depth is uint16 with metres = value / **5000** and
  **zero missing**. Published per-camera depth scale corrections were already
  applied. Do not multiply Freiburg 1 by 1.035 again.
- The publisher explicitly recommends **ROS default K = (525,525,319.5,239.5),
  zero distortion, without additional undistortion** for the pre-registered
  images. Its separately measured Freiburg 1 RGB calibration table is not a
  license to independently warp depth and assume correspondence survives.
- Ground truth describes the RGB optical centre's translation and quaternion
  relative to motion-capture world, with timestamps in Unix seconds. Camera
  coordinate axes do not by themselves establish physical up or a plan floor.

TUM VI is also explicitly CC BY 4.0, has synchronized camera/IMU and dense
120 Hz motion-capture truth throughout its **room** sequences (other scenes
often have start/end truth only). However publisher
`exported/euroc/512_16/dataset-room1_512_16.tar` is **1,707,110,400 bytes**, with
published MD5 `51d2b8d93ee4ada47ec0b2d10115dcf8`. It is a later VIO lane, not a
small first acquisition or justification to claim dense truth for every scene.

## Smallest next executed comparison

The parent assigned `experiments/rgbd-odometry/**` to a separate isolated agent.
The actionable baseline is original causal feature tracking + **PnP RANSAC**
using independently timestamped **past depth**, not a new SDK survey:

1. Freeze thresholds, source choice, frame/calibration/clock contract, maximum
   RGB/depth age and scoring before inspecting predictions. Select/decode rows
   in source-time order; no GT initialization, parameter tuning or future RGB.
2. Track features from previous to current RGB. Build previous-camera 3D
   points using only depth whose source time is **no later than that previous
   RGB**, with declared bounded age; missing/stale depth is unavailable. Record
   the time offset and avoid nearest-neighbor association that borrows future
   depth. Spatial pre-registration does not eliminate temporal mismatch.
3. Estimate current/previous relative pose from 3D-to-2D matches, preserve raw
   output before later frames, and fail unknown on inadequate tracks/inliers,
   invalid depth/geometry or source gaps. Accumulate transforms with the stated
   camera convention. Keep the 3D camera frame and physical up unknown until
   an independent frame adapter exists; do not manufacture floor-plan poses.
4. Score independently against dense mocap with explicitly bounded timestamp
   association. Any reference interpolation/alignment belongs to the evaluator;
   no full-trajectory Sim(3) fit may silently create estimator metric scale.
   Preserve failure/unknown denominators, startup, drift and degenerate controls.
5. Reuse the same accepted feature/PnP interface for a browser camera-only
   backend, adding triangulated scale state and browser calibration/timing
   qualification separately. A successful RGB-D dataset run does not qualify
   ordinary iPhone browser depth, Hermes, handheld scale or real building drift.

The still-open constraints are metric scale without depth/synchronized IMU,
camera calibration/crop changes, source clock pairing, texture/lighting,
rolling shutter and computational budget. They are engineering/observability
constraints to test. Missing WebXR, a missing implementation or an unrun phone
test is not by itself a genuine blocker to these cloud-executable lanes.

## Source integrity ledger

All fetches used free publisher/GitHub URLs, no research connector or account.
Observed SHA-256 values identify inspected text, not a claim about untouched
upstream binary builds:

| Source | SHA-256 |
| --- | --- |
| Safari 15.4 release page | `403138bc1922a9c35966111fbeeb5d8d8aa5982a27d31c95b574988bdeef16bf` |
| WebKit Safari 11 WebRTC article | `0a6cd67de38d4a8405e19d3f119f76607d20b4f1f083795be210d9b5033aaa64` |
| W3C Media Capture Streams | `a5b825c2f691cb776575a25eddf24c78aa43b93d32c5eff1a749fff798383a27` |
| rVFC draft | `ab99d1d44947e99488c862a1efafe35cd8071d34db62964a32c15f185ec52979` |
| TUM RGB-D rights page | `914e6184989984790ded21891107d2fd29bb54e7f5e0997ca0eaab77361e1b41` |
| TUM formats/calibration page | `681d86289b87fc7965abd155a75ad27e4a7779fdb0c80379652f80605ded1d07` |
| TUM VI rights/semantics page | `e2a15855e9570c8f4ed3a6ae1a6a1536e0400f515692be80a6da50f0f2d94772` |
| OpenCV 4.12.0 LICENSE | `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30` |
| OpenCV default JS whitelist | `448d0edf5caf4900feb94b1bbf215fe2fd7665035d56a6c26352fe9fd1be9aab` |
| OpenCV JS build helper | `4d330037ae47d4d971728d45a89fc58c3107f713d84034fade3fbaa7bd5393fb` |
| Basalt BSD license | `8abbeeb535841bbf306a006b54b5829974156abd98a68f6398558db43a51dd0c` |
| Basalt CMake | `a33c58fc1753185a6fd963abf67212ea8ae0ed803a299b4327185cb581fe88ea` |
| OpenVINS GPL license | `3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986` |
| AlvaAR system.cpp | `fa09e7b241d5a5d9d2684403baed39efcc15500ca1e5d0e1a18db7903d20374c` |
| AlvaAR system.js | `ac2ed8846d3029513e8b7a0c5b3c7ca2cf32623a3009be96dc5c4288272b9fd5` |
| AlvaAR build helper | `db39acf5b605ca19b8c45a42b8be6f4941543aa62eb90aea54f99db3bdc05d62` |

Applicable verification for this documentation-only lane: source links/declared
hashes inspected, bounded GT metadata audit completed, `git diff --check`.
No application/source/test/phone-lab change, install, push, merge or deployment
was performed by this lane.
