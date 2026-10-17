# Factory camera pose: actionable current-source delta

Android can supply OEM-reported camera-to-device rotation and camera position
relative to the primary gyroscope without a separate survey. Those are useful
conditional spatial components, not a universal complete transform to the
particular streamed IMU, a time calibration, or physical-up/heading evidence.

This investigation first read the existing camera-calibration and camera–IMU
binding work. The coordinate derivation is already documented there. The NEW
finding is the current implementation gap: raw pose and additional-info fields
are already captured, while their optical-reference join is deliberately absent.
Adding the same quaternion fields again would not close that gap.

## What current code actually does

At root checkpoint `d48f3c363c90f438188ec0374486df52e0399388`, with exact body
identities retained in `sources.json`:

| Current source | Observation and implication |
| --- | --- |
| `IndoorCaptureView.kt:310–313` | Reads nullable `CameraCharacteristics.LENS_POSE_REFERENCE` on API ≥28, labels its characteristics source, and explicitly leaves physical-characteristics match unknown. |
| `IndoorCaptureView.kt:330–333` | Copies per-result `(x,y,z,w)` rotation and three-metre translation. The result's `poseReference` is null because the reference is a characteristics key. Invalid shape/nonfinite arrays collapse to null; they never become identity/zero. |
| `IndoorCaptureView.kt:243–260,268,415–420,448–463` | Exact timestamp-joined capture results and active physical ID changes exist internally, but actual camera identity is not serialized as a matched pose/characteristics identity. `opticalContextMatched` is only a Boolean. The event labels the optical output logically and physical binding unknown. |
| `IndoorCaptureView.kt:350–383` | Actual selected registration IDs, event source times and bounded raw SensorAdditionalInfo are emitted. Placement interpretation, primary-gyro binding and camera–IMU transform remain null. Sensor names/vendor/IDs are also deliberately null; they are not an identity oracle. |
| `android-capture-qualification.ts:273–291` | Preserves raw metadata but passes `lensPoseReference:null`, `poseReference:null`, `opticalAxes:null`, `rigidity:null` and no primary-gyro binding into existing pure qualifiers. This is a deliberate refusal to combine logical-bind characteristics with an unproved physical output. |
| `android-camera-imu-binding.ts:284–313` | Already supports separate conditional device→camera rotation, camera position relative to primary gyro, and a full selected-accelerometer-centred transform only with explicit identity/placements/rigidity. Numeric enum 1 is already recognized. |
| `developer-profile.ts:14–24` | Uses an explicit **sensor-orientation/back-facing** engineering quaternion, not generally identity, and zero lever arm. It records reported rotation as `rawReportedPoseNotUsed`. Timing/noise/rigidity remain declared assumptions. |
| `profile.mjs:19–20` | Only the existing unmeasured extrinsics declaration is accepted. A mixed API-rotation/assumed-translation route needs a separately versioned declaration, rather than quietly relabelling the old route as calibrated. |

The earlier `android-camera-imu-binding.md` correctly defines the transforms but
describes an older producer that lacked pose fields. Its “add raw fields” task
is now partly complete. This report does not replace or re-execute its controls.

## Exact factory contract and its limits

[AOSP CameraCharacteristics](https://android.googlesource.com/platform/frameworks/base/+/android-16.0.0_r1/core/java/android/hardware/camera2/CameraCharacteristics.java#1850)
and the independently fetched
[HAL metadata definition](https://android.googlesource.com/platform/system/media/+/android-16.0.0_r1/camera/docs/metadata_definitions.xml#5299)
agree on quaternion order `(x,y,z,w)` and column-vector operation:

```text
D = Android SensorEvent device axes
C = exact camera's native camera-aligned optical axes
v_C = R_CD v_D
R_CD = [[1-2y²-2z², 2xy-2zw, 2xz+2yw],
        [2xy+2zw, 1-2x²-2z², 2yz-2xw],
        [2xz-2yw, 2yz+2xw, 1-2x²-2y²]]
```

Android device +X points right, +Y up and +Z out of the screen in its default
orientation; display rotation does not rotate SensorEvent vectors. Camera axes
are aligned with the long/short sensor sides and optical axis; the authoritative
sign/projection relationship is the documented camera matrix
`P = K [R_CD | -R_CD p_DC]` in native pre-correction pixel coordinates. Do not
substitute preview orientation or front-camera mirror conventions.

`LENS_POSE_TRANSLATION` is a camera-centre POSITION in device-axis metres, not
the already rotated point-transform translation. For reference GYROSCOPE:

```text
p_GC^D = API camera position relative to primary gyro, expressed along D axes
p_C = R_CD (p_G - p_GC^D)
p_G = transpose(R_CD) p_C + p_GC^D
q_camera_to_device = conjugate(q_device_to_camera)   // unit quaternion
```

The last line is not the same as copying the reported quaternion into Basalt's
camera→body slot. Preserve raw coefficients; use the existing pure leaf's
roundoff-only normalization (`|norm-1| ≤ 64·2^-24`) and matrix conversion, not an
arbitrary normalization that accepts malformed data. Quaternion ±sign represents
the same rotation; any stable serialization rule must be explicit and preserve
the original coefficients. A changing calibration must not silently mutate a
native immutable model.

Rotation/translation keys were added in public API 23: official API-22 source
has neither declaration, and API-23 source has both (new source pins below).
`LENS_POSE_REFERENCE` is the optional API-28/P characteristics field. Its enums
are PRIMARY_CAMERA=0, GYROSCOPE=1, UNDEFINED=2, AUTOMOTIVE=3. API <28 has
primary-camera-relative translation semantics, not an implicit gyro reference.
All three pose keys can be null despite a gyro being present; API level or an
enum constant existing does not prove device support.

PRIMARY_CAMERA means the largest same-facing camera's optical centre; zero is
normal for that camera and is not zero camera–IMU separation. GYROSCOPE means
the **primary** gyro centre, without a public Sensor ID join to the selected
registration. UNDEFINED explicitly allows default-facing rotation and zero
translation because accurate pose cannot be represented (foldables are an
example). AUTOMOTIVE has a rear-axle origin and is outside this handset path.
The inspected API/HAL per-key definitions provide no numerical uncertainty or
error guarantee. “Factory/OEM-reported” must remain distinct from measured
calibration and does not qualify a particular OEM implementation.

For body axes parallel to D at the selected accelerometer A, the full transform
would additionally need independently bound primary gyro G and current sensor
placements: `t_AC = p_DG + p_GC^D - p_DA`. Placement positions are in mm and
need conversion to metres. Placement rotation must NOT be applied again to
SensorEvent vectors, which already use device axes. A default gyro or matching
vendor/name is not that primary-gyro identity certificate. Choosing the primary
gyro centre as body origin merely moves the unresolved accelerometer lever-arm
assumption; it does not eliminate it.

## Minimal next implementation, without a new survey

The first supported branch should be **single, non-logical Camera2 output** with
explicit capability evidence and exact bound-camera identity. This is smaller
than guessing the physical camera behind an arbitrary logical/blended output.
No inference from a missing capabilities list is allowed. Logical multi-camera
remains unsupported until physical characteristics AND physical result/output
identity are actually joined; an active-ID Boolean alone is insufficient.

The proposed raw additions are identity/provenance, not new pose numbers:

1. At bind, copy bounded camera ID or recording-local alias, API level, actual
   `REQUEST_AVAILABLE_CAPABILITIES`, characteristics-camera identity and read
   bracket. Explicitly say whether this is a single camera or unresolved logical
   device. Do not query/guess defaults on each frame.
2. On the already exact-matched result, retain active physical identity itself,
   result-camera/source role and exact result timestamp/frame number in the
   owned optical epoch. If later supporting physical streams, query the exact
   physical camera's characteristics and use its matching physical result; do
   not use logical `LENS_POSE_REFERENCE` for a different physical camera.
3. A small trusted adapter joins the SAME camera/epoch/result and passes the
   existing numeric reference plus raw quaternion/translation to the existing
   pure binding leaf. The source string `native-optical-axes-confirmed` must be
   the result of those checks, not a caller assertion. Keep source/lineage and
   null/error states in the returned component evidence.
4. Expose two separate results: `apiReportedCameraToDeviceRotation` and
   `apiReportedCameraPositionRelativeToPrimaryGyro`. Neither is a qualified full
   selected-IMU transform. Rotation can improve the explicit model without
   inventing primary-gyro/accelerometer colocation; translation stays declared
   unless the independent identity/placement joins actually exist.
5. Add a separately versioned mixed-provenance developer policy if using the
   factory rotation with a declared lever arm. Retain the old opt-in engineering
   prior distinctly. Do not automatically upgrade `sourceQualifiedHardware`,
   noise, clock, gravity, physical up, metric pose or walking-heading flags.

Suggested pure decoder contract: `deriveCurrentFactoryPose(raw,currentScope)`
returns owned raw metadata, per-component `candidate|unknown|failed` with reason,
camera→device rotation or null, primary-gyro-relative position or null, selected
accelerometer transform null unless independently established, uncertainty null,
and no movement authority. Its exact proposed join fields are in
`proposed-contract.json`. No parser or app implementation is claimed here.

The existing image copy is unrotated. Cropping/downsampling changes projection
K/raster provenance, not physical camera pose. Display `rotationDegreesToUpright`
must not be multiplied into the factory quaternion again. If pixels are really
rotated, compose the verified raster/projection mapping consistently; mirroring
is a reflection and cannot be represented as a proper quaternion rotation.
Require the existing narrow projection/mode contract, including no unaccounted
OIS/EIS/warp. Any camera/reference/non-equivalent pose, fold state, registration
or optical-epoch change retires the model; no old transform is reused. Factory
rotation does not cure the present approximate-intrinsics policy.

Timing is still separate. Camera REALTIME and SensorEvent clocks can supply a
documented common timebase; this does not measure residual offset, drift,
exposure/readout instant or synchronization error. Keep raw source timestamps,
first-later support and acquisition/receipt distinction. Do not replace current
zero-offset assumption with a claim of measured timing because poseReference=1.

Future bounded controls should exercise inverse-transform direction, nonidentity
rotation, primary-camera and UNDEFINED rejection, missing/foreign physical
identity, q versus -q equivalence, pixels-unrotated/display-rotation separation,
mirror refusal, mm→m placement handling, dynamic-model retirement and missing
sensor identity. They are proposals only: no tests, compiler, SDK execution,
customer data, survey, device walk, camera frame or estimator ran in this lane.

## Evidence and access

Existing Apache-2.0 AOSP/CameraX source caches were reused. Three new free primary
HTTP source reads retrieved 1,470,680 wire bytes / 1,103,004 decoded bytes:
Android-16 HAL definitions and API-22/API-23 CameraCharacteristics. Successful
complete bodies, bounds and SHA256 are recorded in `sources.json`; raw bodies
stay in the external owned source cache, not Git. No paid/billed research,
vendor contact, SDK download or artifact/model/trace read occurred. Reads were
bounded by a 128 MiB address-space limit during the active guest lane.
