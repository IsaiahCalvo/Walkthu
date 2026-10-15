# IPIN attitude, gravity and clock source audit

Audit date: October 15, 2026. Scope: establish the source contract needed by the
real causal axis-replay adapter, without inferring axes from plausible-looking
values or fitting any convention to held-out position labels. No phone walk,
paid tool, customer upload, contact or new native build was used.

**A documented conditional adapter is now possible.** The actual public logger
source identifies every relevant field and the Android calls that generate it.
The source and redundant logged fields agree numerically. This does not prove
APK identity, physical sensor accuracy or correct pedestrian heading. The
machine-readable [source profile](../../experiments/ipin-axis-replay/source-profile.json)
keeps the strict default unavailable and permits a separately named hypothesis
replay. That distinction must survive through result files and app integration.

## Inputs inspected and reproducibility

- Existing free [IPIN 2025 Track 3 archive](https://zenodo.org/records/17087349),
  148,299,059 bytes, archive SHA-256
  `120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77`.
  The archive was already acquired and checksummed; it was read locally.
- Included `IPIN2025_-_track_3_technical_annex_v2.pdf`, PDF pages 5–6 for
  format/clocks and page 12 for the logger repository. SHA-256
  `80212d7f60f6c49ccc4f96cbcece2d2a4ce8f90e42a515cc927953f34e8c2912`.
  Page numbers here are PDF pages, matching printed page numbers in these
  sections. Extracted text SHA-256
  `d9215b501f21533ea6a48732e7536c290038683b4687fabd66ccda4265e8aa08`.
- Included `ReadLogFile2025_tables.m`, SHA-256
  `b7d07af1029980f325d68cbed91b7fa322b7fcd2e60261fb58205a3200789618`.
  Lines 93–99 parse AHRS; lines 207–208 name its fields. Its loose `Quat1/2/3`
  names alone are insufficient to identify quaternion scalar/vector semantics.
- The annex explicitly points to the public GetSensorData repository. Read
  [MainActivity.java at revision c7042f7bd6aa56524b4a45602a60cc3ddd206821](https://gitlab.com/getsensordatatools/getsensordata_android/-/blob/c7042f7bd6aa56524b4a45602a60cc3ddd206821/app/src/main/java/es/csic/getsensordata/MainActivity.java).
  Downloaded file SHA-256:
  `c9b384aa239bfd66a24ec9e981793cd0ac1d2b18577e68a24096e2291fed297c`.
  Public source was inspected; it was not vendored. No reuse license is assumed
  merely from public visibility.
- First-party AOSP Android 8 source at frameworks/base commit
  `899eecd41a6bf506766dfa64f9f17173add74cbc`, resolved from
  `android-8.0.0_r1`. Individual source hashes/line anchors are in the profile.
  This matches trial03's declared Android major version; it does not establish
  the exact Samsung framework/firmware build.

Source files were fetched with Python `urllib.request`, using the public GitLab
repository-files API at the full revision, and Android Gitiles `?format=TEXT`
(base64 decoded). Local checks used `sha256sum`, `nl -ba`, `rg`, `pdftotext` and
Python standard-library arithmetic/ZIP parsing. These are free source reads,
not billed research connector calls. No downloaded source is committed here.

## Exact payload and transform

The annex page 6 says:

```text
AHRS;AppTS(s);SensorTS(s);PitchX(deg);RollY(deg);YawZ(deg);
RotVecX();RotVecY();RotVecZ();Accuracy(int)
```

MainActivity lines 412 and 422 register `TYPE_ACCELEROMETER` and
`TYPE_ROTATION_VECTOR`. Lines 3223–3289 show the actual transformation:

1. `AHRS_data = event.values`.
2. Android `getRotationMatrixFromVector(R, AHRS_data)` builds a row-major
   device-to-world rotation matrix. No display-axis remapping occurs here.
3. `getOrientation(R)` returns Android azimuth, pitch and roll. The logger
   negates azimuth and pitch, keeps roll, converts radians to degrees, then
   writes **pitch X, roll Y, yaw Z** in that order.
4. It writes only `event.values[0:3]` as the three rotation-vector components.
   The fourth quaternion/scalar component and fifth heading-accuracy component
   are **not logged**. The final field is `event.accuracy`, not heading error
   in radians or a calibrated probability.

Android's [rotation-vector source contract](https://android.googlesource.com/platform/frameworks/base/+/899eecd41a6bf506766dfa64f9f17173add74cbc/core/java/android/hardware/SensorEvent.java#258)
defines the three fields as `x*sin(theta/2), y*sin(theta/2), z*sin(theta/2)`.
The reference is approximately east, **magnetic north**, up. It is neither
true north nor a registration to a PDF. Android's natural device axes are right,
top and out of screen; landscape UI display rotation does not change them.

Android [getOrientation source lines 1482–1485](https://android.googlesource.com/platform/frameworks/base/+/899eecd41a6bf506766dfa64f9f17173add74cbc/core/java/android/hardware/SensorManager.java#1482)
returns, for a 3×3 row-major matrix:

```text
azimuth = atan2(R01, R11)
pitch   = asin(-R21)
roll    = atan2(-R20, R22)
```

After the logger's explicit signs, the reconstruction is therefore:

```text
R_device_to_ENU = Rz(logged_yaw_Z) * Rx(logged_pitch_X) * Ry(logged_roll_Y)
```

Use right-handed active elementary matrices and column-vector multiplication.
Angles are converted from degrees once. Do not substitute an aerospace
`Rz*Ry*Rx` Euler convention because the columns look familiar. Near the pitch
gimbal singularity the redundant angles are ill-conditioned: the replay should
declare its exclusion threshold and produce unknown instead of trusting an
unstable decomposition. No endpoint label may choose the order or sign.

Using logged Euler avoids guessing the missing quaternion scalar's sign.
Android's [matrix implementation lines 1642–1677](https://android.googlesource.com/platform/frameworks/base/+/899eecd41a6bf506766dfa64f9f17173add74cbc/core/java/android/hardware/SensorManager.java#1642)
uses an explicitly provided fourth component when available, otherwise
`sqrt(max(0,1-x*x-y*y-z*z))`. The logger computes its Euler values before
discarding that component. Three vector components alone need not recover the
original full quaternion representation; choose the documented Euler path,
not a quaternion permutation based on favorable results.

## Gravity inclusion and analytic predictions

MainActivity lines 2964–2988 write `TYPE_ACCELEROMETER` values directly.
Android's [accelerometer contract lines 65–102](https://android.googlesource.com/platform/frameworks/base/+/899eecd41a6bf506766dfa64f9f17173add74cbc/core/java/android/hardware/SensorEvent.java#65)
is SI m/s² **including the gravity-related specific-force component**. A
stationary screen-up device reads positive g on device Z; this is not
gravity-free acceleration. Android's
[matrix definition](https://android.googlesource.com/platform/frameworks/base/+/899eecd41a6bf506766dfa64f9f17173add74cbc/core/java/android/hardware/SensorManager.java#1065)
states `R * gravity_device = [0,0,g]`.

For logged pitch `p` and roll `r`, the stationary device prediction is:

```text
gravity_device = g * [-cos(p)*sin(r), sin(p), cos(p)*cos(r)]
linear_world   = R_device_to_ENU * ACCE_device - [0,0,g]
```

The nominal g value is an explicit physical model parameter, not proof of local
gravity, bias calibration or zero dynamic acceleration. World horizontal output
uses the first two rotated components; a tilt error leaks gravity into those
components. Applying only a yaw rotation to raw XYZ would fail tilted-device
fixtures and is not an acceptable adapter.

Six independent analytic checks executed successfully: identity, +90° pitch,
+90° roll, +90° yaw and two mixed rotations. Forming the predicted device
gravity above and multiplying by the three elementary matrices yielded
`[0,0,9.80665]` within `1e-12 m/s²`. These are mathematical checks, not physical
device qualifications; primary implementation owns reusable adapter tests.

## Source clocks and causal joins

Annex page 5 distinguishes acquisition time from application read time and says
rows are stored in received sequence. MainActivity lines 2948–2959 implement:

```text
SensorTimestamp = event.timestamp * 1e-9
AppTimestamp    = (System.nanoTime() - start_System.nanoTime()) * 1e-9
```

The source writes both with `%.3f`, losing sub-millisecond precision.
ACCE and AHRS share Android SensorEvent acquisition-clock semantics. Android 8
[sensor HAL Event, line 1208](https://android.googlesource.com/platform/hardware/interfaces/+/android-8.0.0_r1/sensors/1.0/types.hal#1208)
explicitly defines the timestamp as nanoseconds in `elapsedRealtimeNano()`'s
timebase. This supports comparing native ACCE/AHRS timestamps within one device
boot under the documented API contract.

It does **not** equate that domain to AppTimestamp. Android 8
[SystemClock lines 46–62](https://android.googlesource.com/platform/frameworks/base/+/899eecd41a6bf506766dfa64f9f17173add74cbc/core/java/android/os/SystemClock.java#46)
places `System.nanoTime()` with uptime timing that stops in deep sleep, whereas
elapsed realtime includes deep sleep. A fixed offset across suspend is not
justified. Do not subtract the first callback's clocks and call that a measured
latency or clock calibration.

Use latest **already received** AHRS with native timestamp no later than the
ACCE acquisition timestamp, a declared age limit, native monotonicity checks
and explicit frame/gap resets. Preserve row identity for ties after timestamp
quantization. Receipt order prevents borrowing a later-delivered orientation;
native eligibility prevents using a future-acquired orientation. Neither test
alone is sufficient. Trial04 is distributed as a sorted file, so reconstruction
cannot recover the original within-timestamp callback order; mark that limit.

## Actual numerical consistency audit, without position labels

The existing archive's two long scoring logs were parsed locally, inspecting
headers, AHRS orientation payloads and AHRS/ACCE timestamps. Each AHRS Euler matrix was compared to
the two matrices from the logged rotation-vector XYZ and scalar
`+/-sqrt(max(0,1-|XYZ|²))`. The smaller Frobenius residual is an internal
redundancy diagnostic. No POSI/coordinate field was parsed or used, and no GT CSV
was opened. Raw logfile bytes were read to stream records and compute hashes.

| Aggregate | Trial03 | Trial04sorted |
| --- | ---: | ---: |
| AHRS records | 86,988 | 82,779 |
| Positive scalar gives closer matrix | 86,988 | 82,779 |
| Median best matrix residual | 1.4191e-7 | 1.1248e-7 |
| 99th percentile residual | 2.2466e-5 | 3.8580e-6 |
| Maximum residual | 0.00112514 | 0.000592718 |
| Residual > predeclared diagnostic 0.001 | 3 | 0 |
| Rotation-vector XYZ squared norm > 1 | 36 | 7 |
| AHRS/ACCE backward or duplicate native times | 0 / 0 | 0 / 0 |
| Absolute cosine pitch < 0.01 | 0 | 0 |

Squared norms above one and larger near-boundary residuals show why the rounded
three-component vector must not be blindly normalized into a supposedly exact
quaternion. These numerical results support consistency with the reviewed
logger convention; they do not independently prove sensor orientation or
constitute positional accuracy. All 169,767 samples were used only for this
orientation redundancy check. The analytic convention was derived from source
before inspecting these residuals, not selected by them.

Exact uncompressed input hashes:

- `IPIN2025_T3_ScoringTrial03.txt`:
  `8dedddc57c07cf8858813cdb77f9407649c60e037a9608c4e05dc19b66a39d4a`.
- `IPIN2025_T3_ScoringTrial04sorted.txt`:
  `d4fbabefad9e693bffe95b88099554206decf7621d73764bf4772fc3049b3e28`.

Trial03 declares Samsung SM-A520F / Android 8.0.0 / API 26 and version
`2.6.0 June 2025`. The inspected logger source line 1750 emits that exact version
header; its `build.gradle` versionName is separately `2.5.5`. This is a build
metadata inconsistency, not evidence that the logged columns are a different
format. **Trial04sorted contains no device/version header**, so its device/API
identity remains unknown. Do not inherit trial03's model automatically.

No APK/hash/firmware-to-source binding is available for either log. Therefore
source evidence plus internal numerical consistency remains distinct from
verified binary identity and physical qualification. The strict adapter default
stays unavailable. Hypothesis-mode results must identify
`getsensordata-2.6-euler-device-to-magnetic-enu`, retain the assumed clock/frame
provenance and keep signed walking heading and plan x/y unknown.

## Concrete next task

Run the parent's source-gated causal adapter with two explicit modes: strict
unknown and documented hypothesis, using these exact checksummed logs. Reuse
the existing PCA candidate, preserve both 180° axis hypotheses, and report
availability, stale/gap/rejection counts and tilt/gravity diagnostics separately
from accuracy. Add first-fix preparation exclusion as a declared replay ablation.
Do not silently bridge source gaps or let a good-looking axis validate its own
frame assumption. No new owner phone walk is needed for this bounded replay.
