# Android camera–IMU binding from source metadata

Android exposes useful camera/device-axis rotation, sensor placement and clock metadata. It does **not** universally expose a complete, accurate camera↔the particular streamed IMU rigid transform. Collect the raw fields now; derive each supported component separately and keep the rest unknown. Neither a plausible quaternion, a default sensor, nor a zero translation is a calibration certificate.

This is source research at root base `bddc3b7ea050c89089341f756950a7222de659d1`, not an implementation or phone result. No app/native/browser execution, test, dataset access or numerical fitting was performed. Six bounded Android 16 primary-source requests fetched 539,748 wire / 404,807 decoded bytes; existing Camera2 and CameraX 1.5.1 source caches were reused. No library installation, Survey access or paid service was used.

## What the APIs actually establish

| Component | Exact API and interpretation | Availability and limit |
| --- | --- | --- |
| Camera/device rotation | `CaptureResult.LENS_POSE_ROTATION` or explicitly identified characteristics fallback, four coefficients `(x,y,z,w)`. The documented matrix maps Android device sensor coordinates **into** camera-aligned coordinates: `v_C = R_CD v_D`. | Nullable. With `LENS_POSE_REFERENCE=UNDEFINED`, the reported default-facing quaternion is explicitly not an accurate pose. This is API-reported calibration, not a new measurement or known error bound. |
| Camera origin | `LENS_POSE_TRANSLATION`, three metres expressed along Android device axes; `LENS_POSE_REFERENCE` supplies its origin. `GYROSCOPE` means the centre of the **primary gyroscope**. `PRIMARY_CAMERA` means the largest same-facing camera's optical centre, not an IMU. `UNDEFINED` reports zero without an accurate position. Preserve unknown/new enums. | Pose reference is optional and introduced in Android P/API 28. Missing/pre-P reference must not be silently upgraded to `GYROSCOPE`. Automotive is a different origin and outside this phone contract. |
| Actual streamed sensor | Retain the actual `Sensor` object selected at registration and require `event.sensor` to match it. Record recording-local slot/generation, `type`, `stringType`, `name`, `vendor`, `version`, `getId()`, wake-up/dynamic flags and registration outcome. | `getId()==0` means unsupported; `-1` means type+name identification. Do not invent a globally unique hardware identity or use hidden `getHandle()/getUuid()`. `getDefaultSensor` can return a composite/filtered sensor; its public contract does not bind it to Camera2's primary gyro. |
| Sensor placement | On API 24+, register a `SensorEventCallback` and collect `onSensorAdditionalInfo`. For the same registered `info.sensor`, `TYPE_SENSOR_PLACEMENT` (`0x10003`) supplies 12 floats, row-major `3×4`: rotation in columns 0–2, position at indices **3,7,11** in **millimetres**. | Check `sensor.isAdditionalInfoSupported()`, but that flag does not promise a placement packet. Preserve `TYPE_FRAME_BEGIN/END`, `type`, `serial`, payload and receipt order. No portable force-placement request was found in the reviewed public `SensorManager` interface. Missing/incomplete data remains unknown. |
| Streamed vector axes | `TYPE_ACCELEROMETER` and `TYPE_GYROSCOPE` already report Android device axes: +X right, +Y up, +Z out of the screen in the device's default orientation. Display rotation does not change them. Accel includes gravity, m/s²; gyro is right-handed rad/s. | `SENSOR_ORIENTATION`, front/back facing, preview mirroring and display rotation are not camera–IMU extrinsics. Do not apply UI rotation to IMU values. |
| Uncalibrated streams | `TYPE_GYROSCOPE_UNCALIBRATED`: first three rad/s without drift compensation, next three estimated drift. `TYPE_ACCELEROMETER_UNCALIBRATED`: first three m/s² without bias compensation, next three estimated bias; factory/temperature corrections can still apply. | “Uncalibrated” does not mean raw ADC, different axes or known noise. It does not prove a calibrated and uncalibrated sensor are the same physical element. Preserve bias estimates separately; do not subtract them again from an already calibrated stream. |
| Camera clock | Matched `CaptureResult.SENSOR_TIMESTAMP`, exact native `long` ns: exposure start of the first active-array row. `SENSOR_INFO_TIMESTAMP_SOURCE=REALTIME` (`1`) uses `elapsedRealtimeNanos`; `UNKNOWN` (`0`) is not accurately comparable to IMU clocks. | This establishes an API clock family, not measured zero offset/drift, a maximum synchronization error, an exposure midpoint or a JS/performance clock mapping. |
| IMU clock | `SensorEvent.timestamp`, exact native `long` ns, same timebase as `SystemClock.elapsedRealtimeNanos`; monotonic for a given sensor. Record callback `elapsedRealtimeNanos` separately as receipt. | Receipt is not acquisition. Requested sampling period is a hint, not observed cadence, raw support or a delay bound. `TYPE_UNTRACKED_DELAY` reports a processing-delay estimate and standard deviation in seconds, not a hard uncertainty bound or permission to rewrite timestamps. |

The placement rotation is particularly easy to misuse. Its `R_SD` expresses **device axes in the sensor element's local frame**; it is the inverse of the rotation used to turn raw element samples into Android representation. `SensorEvent` has already undergone that representation conversion. **Do not apply placement rotation again to SensorEvent vectors.** The placement's position `p_DS` is the physical sensor centre in device coordinates. Although packed as `3×4`, it is not directly the homogeneous transform `p_S = R_SD p_D + t`: the corresponding point transform is `p_S = R_SD (p_D - p_DS)` after converting position mm→m.

## A conditional transform without guessed identity

Let `D` denote Android device axes, `C` the exact captured camera's native optical axes, `G` the camera metadata's primary gyro centre, and `A` the actual streamed accelerometer centre. Use `B` as axes parallel to `D`, anchored at `A`; this avoids silently relocating the accelerometer measurement to another origin.

If independent identity evidence establishes which placement belongs to `G`, the same rigid device has valid placements for `G` and `A`, and the exact current camera has a valid `GYROSCOPE` pose:

```text
R_CD = Camera2 quaternion matrix                 // device → camera
p_DC = placement(G).position_mm / 1000 + lensPoseTranslation_m
R_BC = transpose(R_CD)
t_BC = p_DC - placement(A).position_mm / 1000
p_B  = R_BC p_C + t_BC                           // camera → accel-centred body
```

For a backend expecting `T_imu_cam`, check its actual operation before serialization; the expression above maps camera coordinates into the selected body coordinates. Never copy `[R_CD, lensTranslation]` into that field without inversion/reference handling. Known raster/crop/rotation/mirror maps belong to the separately validated projection adapter; they must not be folded into a proper physical rotation by guesswork, especially a reflection. A body change also needs an explicit gravity, bias and noise convention.

The reviewed public Camera2 pose keys do not expose a `Sensor` ID for `G`. The source implementation of `getDefaultSensor` choosing a first non-wake-up entry is **not** that cross-API identity guarantee. Selecting the first sensor or matching vendor/name is insufficient. A documented device/OEM identity binding or independently calibrated extrinsic could fill this field later, with its real provenance. This gap must not block capturing raw image/IMU/placement measurements; it blocks claiming a source-qualified full transform.

Useful outcomes exist before that join:

- Valid, current, non-`UNDEFINED` camera pose can expose `apiReportedDeviceToCameraRotation`; complete `T_imu_cam` remains null when its origin/translation is unresolved.
- Valid `GYROSCOPE` pose can expose `apiReportedCameraPositionRelativeToPrimaryGyro` in metres and device axes, without calling it relative to the selected gyro/accelerometer.
- `PRIMARY_CAMERA`, unknown enums, absent placement, dynamic/foldable geometry or unknown primary-gyro identity retain their raw fields and explicit reasons. A zero primary-camera/undefined position never becomes zero camera–IMU translation.
- If a later local experiment permits an explicit rotation/translation/noise/time assumption, store it under **declared prior**, separately from API-reported components. It must not set `sourceQualified`, manufacture an error bound, or promote metric positions/physical accuracy.

Angular velocity is spatially shared only under the rigid-body model; specific force at separated accelerometers is not. Do not average/swap multiple sensors or translate accelerometer measurements to a different point without an explicit model. Placement availability alone does not supply noise density, bias stability, synchronization accuracy or a physical rigidity certificate.

## Producer fields and a pure admission boundary

Extend capture metadata independently of estimator eligibility. The current frozen producer (`IndoorCaptureView.kt`, SHA `fe4eae4cb26eec69af2e53054c7af0035c38b689c332c3cebb0dee26480d0cab`) emits exact acquisition/receipt clocks, raw K/distortion and crop but no lens-pose/placement/actual sensor identity binding. Its `cameraImuExtrinsics` and mapping stay null. Do not change that old evidence by this document.

Proposed pure API, requiring no Android object, I/O, receipt-time fit or estimator call:

```ts
deriveCameraImuBinding(snapshot: Readonly<RawBindingSnapshot>): BindingDecision
// Returns API-reported components + exact provenance/reasons;
// complete source-qualified T_imu_cam only when all required joins are established.
// Assumption-based experimental priors use a separate explicit API/field.
```

`RawBindingSnapshot` should contain:

1. **Ownership:** recording/session, camera-binding and optical epochs; selected CameraX camera ID and actual physical/active camera provenance; exact result frame number/timestamp and image timestamp join; callback generation/ordinal. Rebind, stop, sensor replacement or optical identity/placement changes invalidate derived bindings. A static logical-camera default must not stand in for the exact physical lens, or for blended/stabilized output with unresolved geometry.
2. **Camera:** raw characteristics/result pose reference, quaternion, translation with source key/API level and explicit result-vs-characteristics fallback; timestamp-source raw enum, exposure duration and rolling-shutter skew; current distortion/OIS/EIS/pixel/zoom/crop modes and the already reviewed sensor→buffer/sampling transform. Fields absent on older SDKs remain absent. Do not infer a camera frame from display/facing defaults.
3. **Sensors:** local registration identities/descriptors for the actual accel and gyro; exact event type, copied full selected values and optional estimated biases, source ns string, receipt ns string, accuracy enum, callback ordinal and losses. Additional-info batches carry the same sensor identity/generation, raw type/serial, copied arrays, begin/end completeness and receipt ordering. They have no acquisition timestamp in the Java object; do not assign one from receipt. Never retroactively claim placement was observed for an earlier frame.
4. **Independent results:** `axisRepresentation`, `rotationProvenance`, `originBinding`, `translationProvenance`, `apiClockFamily`, `timestampReference`, unknown physical error bounds and reasons. Keep camera→native sensor-clock linkage separate from any mapping into JS/session/host time.

The function must not mutate input or retain callback-owned arrays. Check exact tuple lengths, finite values, proper rotation/unit conventions under a declared arithmetic tolerance, metadata ownership and raw enum validity. That tolerance is a numerical consistency check, not physical calibration accuracy. Bound metadata storage (for example eight registered slots, 16 additional-info frames per batch, 64 values per payload); mark missing/overflow/truncated metadata unknown and retain loss counters rather than evicting old identities and reusing their authority. Camera/IMU capture can continue diagnostically when these checks fail.

CameraX 1.5.1 offers `Camera2CameraInfo.from(...).getCameraCharacteristic(...)`, `getCameraId()` and `Camera2Interop.Extender.setSessionCaptureCallback(...)` for read-only request/result access. Its ID can change with the active camera configuration. `ImageInfo.getTimestamp()` alone leaves details to the producer; `ImageAnalysis.Analyzer` guarantees comparability within a camera instance, not arbitrary IMU comparability. Join image and **same-session, exact-timestamp** TotalCaptureResult and identify the camera before interpreting the Camera2 clock/pose. Preserve unmatched image/result records as unknown; do not nearest-neighbour-match or borrow later metadata. Do not submit/stop requests or close CameraX-owned sessions through the callback.

Even with shared API timebase, VIO must explicitly choose its exposure/readout timestamp model and actual raw-IMU support/availability rule. Neither `SENSOR_TIMESTAMP` nor `exposure/2 + skew/2` is universally an instantaneous mid-frame measurement. No fabricated midpoint, zero time offset, receipt interpolation or future-data fit belongs in this metadata adapter.

## Small negative controls for the future implementation

These are proposed cases, **not executed tests or a phone acceptance claim**:

| Input | Required outcome |
| --- | --- |
| Valid quaternion, zero translation, `poseReference=UNDEFINED` | Keep raw values; rotation/full extrinsic unknown, not identity-qualified. |
| `PRIMARY_CAMERA` plus perfectly valid selected-gyro placement | No camera–IMU translation; origins differ. |
| `GYROSCOPE` plus default selected gyro, but no primary-gyro identity evidence | Expose primary-gyro-relative camera position; selected-IMU origin binding/full transform unknown. |
| Placement example position `(0,10,-2.5)` with nonidentity `R_SD` | Position becomes `(0,.010,-.0025)` m in device axes; reported SensorEvent vector is unchanged, not rotated a second time. |
| Complete matched `G/A` placements and camera pose in one rigid optical epoch | Compose only the stated conditional camera→body operation; attach actual source evidence; retain unknown physical accuracy/noise/time bounds. |
| Placement packet for a different sensor, incomplete begin/end set, changed serial/epoch or late old callback | No reuse/retroactive promotion; keep raw diagnostic metadata and explicit mismatch/unknown reason. |
| Camera `UNKNOWN` timestamps look close to IMU receipts | No cross-clock mapping or inferred offset; numerical proximity is not provenance. |
| REALTIME result does not exactly match current ImageProxy/session/physical camera | No borrowed pose/K/time family for that frame. |
| Calibrated gyro and uncalibrated gyro have matching names; accelerometer is absent | No identity/colocation inference and no substitute gravity/rotation-vector data. |
| New camera/placement/registration or fold state after an accepted binding | New epoch and revalidation; never restore the previous live transform automatically. |

## Primary evidence and reproducibility

All new framework reads use AOSP tag **`android-16.0.0_r1`** under the [official frameworks/base tree](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/). These sources describe API contracts, not the installed phone implementation. External cache and six-request receipt: `/workspace/scratch/android-camera-imu-binding-sources/` (`acquisition.json`). No raw source/library blobs were added to Git.

| Source under `core/java/android/hardware/` | Decoded bytes | SHA256 |
| --- | ---: | --- |
| [SensorAdditionalInfo.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/SensorAdditionalInfo.java) — placement 126–177, delay 97–105 | 10,502 | `ca50576d261fcebccb33f85556b11d8d0d54f168b3da65d181ca68ada6f5441c` |
| [SensorEvent.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/SensorEvent.java) — axes 29–46, gyro 155–168, uncalibrated 462–485/620–645, timestamp 832–838 | 39,033 | `a8fae9e17c93c6463eefa0429cca4d6e1ef6e14225f8c8549a66a8d78c7baf67` |
| [Sensor.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/Sensor.java) — ID 1168–1175, additional-info support 1258–1266 | 54,734 | `f4e2b61ce40188772da9105acc679b20d2ec3a0c26acc5083ab61b77175b9829` |
| [SensorManager.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/SensorManager.java) — default/composite/selection 510–580 | 83,442 | `c0f0fd123a640597bf415d0ff9b5ce1f4f6987c97cc1e131112be2a0fcab5bfa` |
| [SensorEventCallback.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/SensorEventCallback.java) — public additional-info callback | 1,767 | `f60ef692fe278d40e7617fd765dd4c6460e068d63506af62cd0812d5a5fedeb9` |
| [camera2/CameraMetadata.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/camera2/CameraMetadata.java) — reference enums 383–416, timestamp enums 1586–1619 | 215,329 | `b6d61d8f13b306f96378123535ebf40a656761d4e7ef813b4f98fd25ad1d25f7` |

Previously cached same-tag [CameraCharacteristics.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/camera2/CameraCharacteristics.java) (366,896 B, SHA `13e2a9285f9ce10cd158b3d64952b3fc86cc43e51faec7b26d686693c7e40288`) documents pose at 1850–1938 and clock family at 4185–4203. [CaptureResult.java](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/camera2/CaptureResult.java) (365,187 B, SHA `f79ec345a9ad16f42aecbd5b97685e37bd1357d7be3c80570d11de79dede2f8a`) documents matching dynamic pose at 3610–3698 and first-row timestamp at 4436–4467.

CameraX sources are exact Google Maven **1.5.1** source JARs in `/tmp/walkthu-android-capture-source/`, with its retained acquisition/member receipts: [camera-core](https://dl.google.com/dl/android/maven2/androidx/camera/camera-core/1.5.1/camera-core-1.5.1-sources.jar) 802,272 B / SHA `0179da2456215e4b82ba5305bc9aaa2979685d3a4e40635cf7288d974754ec16`; [camera-camera2](https://dl.google.com/dl/android/maven2/androidx/camera/camera-camera2/1.5.1/camera-camera2-1.5.1-sources.jar) 424,923 B / SHA `ff070a388f1c20c98751d2121bd26dce3e49646221247c0d6c61e6c40e307a27`. Selected members inspected: `ImageInfo.java` (SHA `f50941921a52077b23583c6644c53b4a9c84f92fc34deb863d2a4cd2f5c4c206`), `ImageAnalysis.java` (`f1fb29d47dff538918472f99bfc3acea62227757a06d5bda84ef5b23019aea89`), `Camera2Interop.java` (`23f1568c7a1cf35c5bbf9882b90d3849d0e540528831e0585608dbc070d24d51`) and `Camera2CameraInfo.java` (`02e6cecf322bb1e6e2db6d7d8c2f611c5fc5888456551fa6c8a0c6fb8b1b3a58`). All framework/CameraX source is Apache-2.0; this document cites it without distributing those bodies.
