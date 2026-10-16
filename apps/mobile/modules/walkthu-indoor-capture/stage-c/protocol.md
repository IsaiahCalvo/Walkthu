# Native raw metadata, clock read and optional auxiliary sensors

SOURCE-ONLY / UNBUILT amendment after actual API baseline494f37d passed (receipt
bd6bf9547d13704f5c2d6dd4102a678500f9ed831bed9a1d6522fdbef651d5c8).
No source import, authored test, JVM/compiler/Gradle/device has run for this delta.
Root allocates all heavy CPU. Keep baseline/failures/old freezes immutable.

Only owned module files change. No app/root manifests, package dependencies or
lock, lab/QR, radio scan, upload, provider/heading/floor estimator is introduced.
Current API build is still not JNI/APK/installation/hardware proof. Native source
uses actual Expo55/CameraX1.5.1, minSDK24; newer Camera2 keys have explicit API
28/30/31 guards. Missing values remain null and raw native integer enums remain
integers. A default/missing metadata key is never an invented OFF/default mode.

Camera additions are exact matched-result rotation/translation/mode fields;
characteristics-only LENS_POSE_REFERENCE has its own source label. Logical bind
active/pre-correction rectangles, orientation/facing/timestamp enum are snapshots
with explicit physical-characteristics binding unknown. No camera IDs leave the
module. ImageInfo's raw9-value ACTIVE-to-buffer matrix and implementation class
are copied, while population evidence remains null: default identity is not
calibration. Projection metadata/matrix changes or matched↔unknown changes retire
the coordinate epoch. Exposure/readout is preserved, never a guessed midpoint.

Four actual Sensor objects map to opaque registration slots; callbacks must match
that exact object/current session. Registration request acceptance is distinct
from observed samples. Identifiers/name/vendor are null. AdditionalInfo callbacks
have receipt only, raw type and per-type packet serial (not a device or batch
serial), safe software observation order, copied arrays≤64 values for documented begin/end, delay, temperature, calibration, placement and sampling types only. Unknown/vendor payload arrays are not exported and invalidate the set. Only complete
begin/end sets≤16 frames are reusable raw snapshots. Incomplete/malformed,
overflow, duplicate/backward software ordinals invalidate snapshots and increment
losses; no placement transform/primary-gyro join/composite or physical-source
assertion is synthesized. Sensor vectors remain Android device axes; placement
rotation is not applied again. Metadata availability is current worker callback
order, not a camera acquisition join or maximum synchronization error.

Optional magnetic-field µT and pressure hPa have a SEPARATE onAuxiliary channel,
source clock histories, ≤32-sample buffer and one outstanding ACK. Existing
accelerometer m/s²+gravity/gyro rad/s channel clocks/limits stay independent.
Requested periods are5000µs IMU,20000µs magnetic,100000µs pressure, never observed
cadence/hardware ceilings. Availability/failure and explicit loss counters are
retained; optional source failures do not invent pose/heading/floor or stop the
mandatory camera/IMU diagnostic source. Buffers are bounded here; Android native
sensor dispatch internals are not claimed to have our Java buffer bound.

The optional native view method readElapsedRealtimeClock returns a raw exact ns
string/current captured session epoch only during a live session. It executes
on Expo's MAIN view queue. Unavailable/failed return null epoch/value. Real JS
send/receive brackets are separately owned; elapsed read≠camera acquisition.
Consumer must reject stale-generation/epoch responses. Rate/drift/precision and
mapping errors are not supplied by this API. No loaded native-build identity is
invented by source version strings.

Prepared actual validation stages (require root source ACK/explicit CPU leases):

1. `timeout --kill-after=2s 100s python <module>/stage-c/run-helper-controls.py`.
   Reuse eight identity-checked acquired Kotlin2.1.20 JARs/existing Java21; no
   acquisition or Android stubs. Exactly81 authored JVM assertions: old51 plus
   new30 counter/complete-set/ownership/clock-read controls. Compile+run≤90s,
   cleanup≤5s,64MiB per-file and existing256MiB tool/output disk limit. Fresh
   receipt, source before/after, real exit, failure logs and final groups. These
   tests exercise pure production helpers, not Android camera/IMU hardware.
2. New caller-frozen same-harness actual Core+module Gradle/API compile under
   existing600s execution+20s cleanup+40s postcheck, outer675s/+5KILL. Same actual
   tools/SDK/dependencies; no reprepare or metadata defaults/stubs. Reuse only the
   exact new current-cache manifest. Prior Maven/preflight483881600B leaves
   589860224B of cumulative1GiB; source-body12994B separately charged in total
   1.5GiB. Original eight failures and API9pass2374.713778s remain separate. Disk
   monitored4GiB cache/tool +1GiB outputs/reserve8GiB is not a filesystem quota.
   Require real Core/module classes and methods/source identities; no JNI/APK
   or on-device/physical accuracy follows even from a successful new API build.

All grayscale bytes remain optional and local; new metadata contains no GPS,
photo EXIF, full device IDs, customer images or source pixel samples in Git.
