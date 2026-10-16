# Stock Expo Go camera clocks: exact interface gap and inline candidates

The pinned Expo57 CameraView→GL API exposes pixels and a texture-object handle,
**not acquired frame time or native frame identity**, on either inspected
platform. A free online delay-estimation experiment is feasible; source code
alone cannot turn its fitted delay into a measured acquisition uncertainty.
This is a narrow interface finding, not a claim that free iPhone/Go tracking or
camera–IMU self-calibration is impossible. The existing QR/lab/app remain unchanged.

## Public source checked

Package pins are expo-gl57.0.2 (`b9503d06b8e130abfca1bc16f671dbefb41ad709`),
expo-camera57.0.6 (`ad1efa3fa5802156660198ba5d787f91014d8df3`), and the existing
lab's Expo57.0.30 source identity. These package/source versions **do not
fingerprint an installed Go binary**. Three freshly fetched Android files match
the cached package bytes exactly. [Source pins](../../experiments/go-camera-clock-contract/source-pins.json)
retain URLs, commits, SHA256, sizes, license findings and reused sources.
Eight successful free primary requests total138,990 bytes, below1MiB; no binary,
dataset, customer input, vendor contact or billed research service was used.
Primary bodies remain outside Git.

| Boundary | Actual code behavior | Consequence |
| --- | --- | --- |
| [JS GLView](https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/src/GLView.tsx#L167) | `createCameraTextureAsync` returns `{id: exglObjId}`. | This is an allocated GL-object handle, not a new sensor-frame ID. No capture-time/sequence event is returned. |
| [Android GLModule](https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/android/src/main/java/expo/modules/gl/GLModule.kt#L48) and [GLCameraObject](https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/android/src/main/java/expo/modules/gl/GLCameraObject.java) | Private native `onFrameAvailable` schedules GL work; `updateTexImage` and `getTransformMatrix` are used. `getTimestamp` is never called, and no frame metadata is exported. | A native frame notification exists internally; JS readback callback count is not that notification or an acquisition counter. The internal transform matrix is also not a JS calibration result. |
| [Android CameraView](https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/android/src/main/java/expo/modules/camera/ExpoCameraView.kt#L822) | The GL SurfaceTexture is attached through a CameraX preview Surface. `getPreviewSizeAsArray()` returns PreviewView width/height. | Preview dimensions/default buffer sizing do not establish physical source dimensions, lens K or capture time. |
| [iOS camera object](https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/ios/EXGLCameraObject.mm#L56) and [manager](https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/ios/EXGLObjectManager.mm#L120) | The callback receives a CMSampleBuffer, reads its pixel buffer and maps a texture. It does not forward CMSampleBuffer timing or frame identity; the manager resolves only exglObjId. | CoreMedia timing exists inside native code but is absent from this public JS interface. Its requested portrait/mirrored settings do not attest every installed output/lens transform. |
| [Current lab sampler](../../experiments/iphone-motion-check/camera-observations/pipeline.js) | JS receipts bracket GL readback. Capture timestamp/native frame ID are null; read ordinals are software identities. A once-per-second summary records quality/counts, not independent camera SO3 rotation. | Readback brackets are not exposure brackets. Repeated bytes could be a static scene or stale capture. Existing summaries are insufficient input for the lag experiment below. |

Android's [actual SurfaceTexture API source](https://android.googlesource.com/platform/frameworks/base/+/refs/tags/android-16.0.0_r1/graphics/java/android/graphics/SurfaceTexture.java#397)
adds an important limit: getTimestamp is nanoseconds for the most recent
updateTexImage, but meaning/zero depend on the producer and timestamps are not
generally comparable across instances. Thus even a future native bridge of that
field would still need source clock/epoch/Camera2 timing qualification. The
already implemented custom free Android source is a separate route; no change
to stock Go's native binary is claimed or required by this research slice.

Photo EXIF is an optional, device-dependent dictionary in CameraCapturedPicture,
not a documented streaming exposure clock or camera–IMU mapping. onCameraReady
and the GL surface-created event are not per-image capture notifications.
GPU/readback timing likewise cannot name the sensor exposure. No public Go API
for these private native camera objects was identified in the inspected sources.
The existing Expo DOM/browser route remains a candidate: optional rVFC captureTime
is source-reported and must be measured/qualified in the installed runtime,
separately from native CoreMotion time. Existing receipt-roundtrip logic is
reused, not promoted to sensor synchronization.

## Free calibration techniques we can reuse carefully

[Kalibr's time-shift bootstrap](https://github.com/ethz-asl/kalibr/blob/1f60227442d25e36365ef5f72cd80b9666d73467/aslam_offline_calibration/kalibr/python/kalibr_imu_camera_calibration/IccSensors.py#L211)
compares camera-predicted angular-rate norms with gyro norms. Rotation-rate norm
is independent of a fixed rigid sensor-axis rotation, assuming sufficiently
small gyro bias and a valid independent visual rotation estimate. This is a
useful technique for an optional inline initializer during ordinary motion.

The inspected Kalibr routine fits an offline camera pose spline using target
observations and all available data, then cross-correlates and derives a shift
from average IMU spacing. Directly running that routine would neither be causal
current-state estimation nor satisfy the no-mandatory-survey design. Its
[actual LICENSE](https://github.com/ethz-asl/kalibr/blob/1f60227442d25e36365ef5f72cd80b9666d73467/LICENSE)
has **four BSD-style clauses, including advertising acknowledgment**; it must
not be summarized as BSD-3 or silently relicensed. No Kalibr source code was
copied or installed here.

[OpenVINS](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/State.h#L155)
has an actual online time-offset state, with `t_imu = t_cam + t_off` used in
[IMU propagation](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/Propagator.cpp#L63).
It is a meaningful existing implementation, already investigated in a separate
lane, not a magic permission/receipt conversion. A constant-offset model,
measurement timestamps, calibration/excitation and actual estimation quality
still matter. Its GPL-3.0-or-later source was inspected, not copied into this
MIT helper or linked into a new application.

## Executable diagnostic and actual checks

[Original `score_offsets`](../../experiments/go-camera-clock-contract/lag_hypothesis.py)
implements a bounded causal **lag-hypothesis scorer**, with no third-party
runtime dependency. It accepts an independent camera-only angular-speed stream
and gyro norms, each with raw time units, clock/frame epochs and explicit common
receipt-clock observations. A gyro-fused VIO rotation is rejected as circular
visual evidence. A caller declaration is not source/hardware attestation.

Only data already delivered by the query are read. Linear gyro interpolation
uses already-delivered brackets with a declared maximum gap; it is a historical
window fit at the actual receipt watermark, not target-time-only acquisition.
All offsets use exactly the same visual rows, avoiding unequal-overlap scoring.
Storage is bounded at512 observations/stream and201 offsets. Source/receipt
rollbacks, mixed epochs/frames, gaps, malformed/overflow numbers, missing overlap,
constant/periodic signals and future-arrival prefix behavior have explicit states.
No timestamps are converted into invented native nanoseconds or origins shifted
away. Scores retain the supplied source contexts; raw streams remain owned by
the caller.

Even a perfect unique fit returns only `hypothesis-only`. Camera-to-IMU acquisition
mapping and error bound are **always null**, native qualification false, and
position/walking heading absent. Variable delay, hidden repeated captures,
unknown lens model, exposure convention and common timing precision remain
unsolved by a correlation peak. The norm also does not determine camera–IMU
axis rotation or pedestrian direction.

Actual authored controls: initial15/15 passed (1.035 s whole). A source review
then added the necessary common receipt-clock and frame-epoch contract; amended
**16/16 passed** (0.423 s whole), with exact source hashes unchanged in each run.
Both logs/receipts are retained under
[results](../../experiments/go-camera-clock-contract/results/). Tests recover an
authored70ms hypothesis without granting timing authority; preserve periodic
ambiguity, constant/stale unidentifiability, gaps, raw units, future-prefix
invariance, independent-input requirement and finite overflow/unknown states.
They are software conformance tests under shared cloud load, not physical
sensor, actual Go, timing accuracy or recording-replay results.

## Falsifiable next experiment with existing data

[The saved protocol](../../experiments/go-camera-clock-contract/protocol.md)
predeclares a public TUMVIroom1 **known-regression** experiment using the already
verified, licensed local archive/calibration: no new recording/download/walk.
First freeze a camera-only bearing/rotation frontend with exact source lens
projection and pixel transform. Do not feed groundtruth or gyro-fused Basalt
rotations into the visual side. The current lab's quality/count summaries cannot
replace these missing independent rotations; no private trace was read here.

Mask reference camera times with authored70ms latency, then separately add
+/-40ms jitter, repeats, periodic/stationary motion and prefix truncation. Sweep
fixed-250..250ms/10ms, maximum gyro bracket100ms and minimum8 shared pairs;
compare source200Hz and causal20Hz retention. Preserve exact delivered-source
identities and clocks. Only after hypotheses are sealed may reference timestamps
assess the induced relation. Failure to recover the fixed delay, ambiguous peaks,
variable-delay mismatch or disagreement across causal prefixes falsifies that
candidate; success still cannot qualify unknown stock-Go capture metadata.
No real public/private rows or truth labels were opened for this new method.

This work supplies a reusable diagnostic and concrete free experiment, not a
finished phone estimator. It leaves the current lab/QR, app/native paths, raw
sensor data, page topology and physical position/floor state untouched. Actual
cloud Android execution takes priority as soon as the current APK is available.
