# Emulated camera may correctly leave the live model unknown

Installed tooling is emulator37.2.12/build16428233 and official API35 extension13,
default-tag x86_64 system image revision2. Prior acquisition verified image ZIP
SHA2566dd7de33e63ef105cf2fabea6badda1dbe7665c96d8908e5f6e1407e63ff4556.
Only small installed source.properties files were read; no guest ran and no
SDK/image cache was modified or downloaded. Prior full-image checks are reused.

The free primary AOSP [goldfish Android15 source](https://android.googlesource.com/device/generic/goldfish/+/bf456f45b33733b943cbd32bc8f8967240232963/camera/)
is pinned at bf456f45b33733b943cbd32bc8f8967240232963. CameraDevice.cpp's blob
f3f2c997253340b23bfb3eb76842cf2485e48f49 is also identical at Android15 r1.
The inspected modern ranchu HAL has this source behavior:

| Field | Source behavior | Current Walkthu consequence if guest matches |
|---|---|---|
| LENS_INTRINSIC_CALIBRATION | Not populated in characteristics/default/extra result tables | Same-frame Camera2 prior cannot produce K |
| LENS_POSE_REFERENCE/ROTATION/TRANSLATION | Not populated in inspected shared/result paths | No raw optical-to-IMU origin/rigidity authority |
| SENSOR_INFO_TIMESTAMP_SOURCE | Explicit UNKNOWN; capture scheduler uses CLOCK_MONOTONIC | Not the REALTIME condition required by current Worker ingress |
| ACTIVE_ARRAY / PRE_CORRECTION_ACTIVE_ARRAY / PIXEL_ARRAY | Populated from emulated sensor size | Array rectangles alone cannot supply calibrated K |
| Physical camera characteristics | OPERATION_NOT_SUPPORTED | No per-physical lens metadata join established |

Exact references: CameraDevice.cpp93+ constructs characteristics,184+ lens fields,
322–335 arrays,362–363 UNKNOWN timestamp,380LIMITED level,395–420 key tables,
433–436 unsupported physical characteristics. QemuCamera.cpp465–530 updates
results without K/pose; FakeRotatingCamera.cpp has no K/pose tag generation.
CameraDeviceSession.cpp505/525 uses CLOCK_MONOTONIC;553–556 sets actual scheduled
shutter timestamp into results. A zero placeholder in QemuCamera is therefore
not claimed to be the final capture timestamp. Android.bp declares the ranchu
provider and Apache2 license. The raw source responses are external only, with
URLs/commit/hashes/limits in the adjacent JSON;8 file responses179,564B plus3
bounded follow-ups were fetched over verified HTTPS. No billed research tool.

This is source evidence, not actual guest metadata or exact vendor binary/source
correspondence. The installed image package identity is known; its exact camera
binary commit has not been established. Framework/runtime behavior must still
be observed after a later boot. Do not report the source's missing fields as an
actual camera measurement, or infer K from focal length/physical size as a hidden
fallback. No calibration, clock mapping, external camera metadata or source
qualification may be fabricated to make the live path start.

Current production boundaries are explicit: IndoorCaptureView captures K/pose
from the exact TotalCaptureResult and array/timestamp/reference from logical
Camera2 characteristics. deriveDeclaredCamera2CalibrationPrior requires a
same-frame5-tuple K and matched arrays/crop plus explicit assumptions; it does
not synthesize K or extrinsics. Native input adapter additionally requires
api-reported-realtime for camera/IMU common-clock declaration. Physical lens,
origin, gyro binding and accuracy remain unknown even when optional raw fields
exist. ACK/frame delivery alone is not Worker model initialization.

Next actual guest check should retain a bounded metadata-presence summary from
the first exactly matched native frame: K/pose tuple availability, array/crop
availability, raw timestamp-source enum and Worker waiting/failed reason. Keep
raw fields local and preserve unknown; acquire/ACK and model initialization are
separate outcomes. A dump or source absence is not substitute proof of matching
CaptureResult delivery. The existing capture diagnostics/selftest owner can add
these bounded flags without logging image/IMU/coordinate rows.

A second, clearly separate authored-packet Worker check can exercise the actual
WebView→Worker→WASM initialize/process/dispose chain using existing fixture and
profile APIs, independent of emulated camera K/clock. Its source label must be
authored-packets-only, zero acquired samples, no camera or physical tracking
engine/candidate callback, and no metric/native qualification. It cannot turn
an acquired-source UNKNOWN/FAILED result into live-tracking success. A new
IndoorCloudWorkerFixture leaf is authorized separately; entry stays with the
existing IndoorCloudSelfTest owner. No tests/guest runs are claimed here.
