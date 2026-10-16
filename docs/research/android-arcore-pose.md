# Optional Android ARCore source implementation

An original, default-off Expo native module now exists at
`apps/mobile/modules/walkthu-arcore-pose`. This is **source implementation, not a
successful API build or device test**. It is not mounted by any app/controller.
The current CameraX module, phone lab, QR, app/shared providers and microphone are
untouched. Its 63 authored mechanical checks and real-API compile remain unrun.

## Useful capability and its limits

On a supported Android device with compatible Google Play Services for AR, the
SDK provides internally fused visual/inertial physical-camera poses. This can
avoid guessing K/extrinsics for a separately built estimator. The wrapper keeps
this optional source correlated as one provider. It requires no mapped building,
floorplan AI, separate survey or cloud anchors. No API key, paid cloud API,
subscription or vendor outreach is added. It cannot improve unsupported devices
and cannot be delivered to stock Expo Go through a JavaScript update. A later
Android native build is needed; none is published or requested from the owner.

This is **not an open-source ARCore runtime**. The exact Maven POM for
`com.google.ar:core:1.57.0` declares ARCore Additional Terms of Service; the
release LICENSE explicitly applies those terms to `.aar` and service `.apk`
files. Apache-2.0 covers SDK source/examples with exceptions, not the binary
runtime. Google Play Services for AR is a separate proprietary installation.
Only the original wrapper is MIT. The open-source tracking/fallback work remains
necessary and independent of this optional platform backend.

AR Optional manifest metadata permits unsupported devices to retain the app.
Mounting/enabling never calls service install or creates Session/GL. Explicit
consumer disclosure acknowledgement invokes availability checking; transient or
unknown states abstain. Only supported states may explicitly request optional
installation/update. A compatible service and CAMERA permission are still
required. Terms require notifying users about Google's ARCore functionality and
its Terms/Privacy Policy; a boolean API is not a substitute for the future UI
disclosure. No such UI is wired in this lane.

## Clock, frame and quality contract

The official Frame reference says the image timestamp timebase is **specifically
not defined**. The wrapper preserves its Long decimal string, Android camera
timestamp separately, and monotonic host elapsed-realtime receipt separately.
Clock mapping/error are null. This is not native capture timestamp qualification
or a source-to-host IMU clock map. Center-row camera pose exposure timing differs
from a generic image-capture label; the offset/bound is unknown, not zero.

Camera.getPose is world-from-physical-camera, not display-oriented pose. OpenGL
camera X points image-right, Y image-up and -Z forward; translations have API
metre semantics. Physical gravity/up, walking heading, floor and camera-to-IMU
transform remain unknown. SDK declared artifact 1.57.0 is distinct from installed
service package version snapshot and from the unknown loaded native build.

The read Pose/Camera/Frame/Session/fundamentals/C-header contracts do not give an
explicit world-Y gravity guarantee or a reported gravity-vector getter. Thus
`apiReportedGravityUp` stays null. World +Y, anchor +Y in same-frame world, and
world +Y in anchor axes are retained to expose basis drift without inventing
physical-up accuracy. `getAndroidSensorPose()` is also preserved in world and
anchor coordinates from this same frame, with native Android sensor axes and no
assumed binding to any separate IMU stream/clock.

As a separate explicit option (defaultoff), horizontal-plane detection supplies
SDK **upward-facing plane** normal candidates. Plane reference documents center
pose transformed +Y as its outward normal; Type documents an upward horizontal
plane (e.g. floor/table). The implementation uses this frame's updated trackables
only, no stale cached plane, at most32 visits and8 opaque same-update IDs.
Untracked, absent, invalid or truncated evidence and pairwise disagreement over
one degree give UNKNOWN. That fixed engineering consistency threshold is not a
gravity accuracy bound. The first agreeing raw normal is copied in anchor axes;
there is no averaging, floor/table classification or inferred elevation. SDK
internal map/collection allocation is not bounded by these wrapper caps.

ARCore explicitly treats every frame's world as unique as its model changes.
Raw camera/anchor poses are therefore labelled with a same-update-only world
scope. The wrapper creates a reference anchor at the first tracked camera
position using current SDK-world axes, then computes
`inverse(worldFromReferenceAnchor) * worldFromCamera` from one SDK update. This
is a conditional anchor-relative candidate, not a surveyed building frame. A new
reference epoch is created after tracking loss or GL context replacement; old
registration eligibility is retired rather than restored. Published transport
remains pending until exact receipt ACK; only never-published stale dispatches
can be withdrawn. Native map revision remains
unknown. Initial anchor PAUSED is allowed to initialize without repeatedly
recreating it; loss after actual tracking retires it.

The anchor guide warns that objects over 8m from an anchor may rotate
unexpectedly when world space updates. A configurable engineering limit (>0 and <=8m, default8) retires the
reference and stops with unknown state when exceeded. No flag proves accuracy
and no building-wide stitching is claimed. Hardware qualification and estimator admission remain false for every
packet. Activity, phone yaw, point counts or convergence are not consulted.

## Implemented resource/ownership behavior

One live ARCore run is allowed process-wide **within this module**. The consumer
must first confirm release of other camera modules, then grant an exclusive
camera lease. It must wait for explicit released state before opening another
camera. Mount/disable/pause/visibility loss/detach/destroy never transfer ownership silently.
This module does not use SHARED_CAMERA or acquire microphone ownership.

There is one native Session, one GL surface/texture, one anchor, one pending
pose ACK, one queued pose dispatch and one status ACK with one latest replacement.
Status ACK is independent of pose and survives native-run stop until view dispose;
the consumer must wire/ACK it from initial mount. Unchanged identities are
suppressed and an explicit Expo coalescing key adds staging coalescence, without
relying on that RN mechanism as the JS-backlog bound. Tracking
loss is evaluated even on repeated image timestamps. Startup zero/duplicates
produce no new pose; backward/nonpositive-after-capture timestamps seal the
session. Pose arrays are copied and finite/unit-quaternion guarded before an
anchor is created or a candidate is emitted. No camera pixels are acquired or
exported.

GL pauses before Session.pause, as required by Google's sample. Closing Session
can take seconds, so it runs on one background executor after confirmed GL pause.
A second session cannot start while closing. A pause/close failure retains the
lease with unknown state instead of pretending it released. Native pause/close
latency is not bounded by wrapper queue bounds; it is unqualified. Automatic
activity resume never restores a session or physical registration.

## Primary-source evidence

All primary reads used free official Google documentation, Maven metadata/POM
and the original v1.57.0 sample/license. The exact request URLs, byte counts and
SHA256 values are in `source-acquisition.json`. Twenty-two requests consumed
3,201,490 response-body bytes against a 5,000,000-byte cap. One obsolete license
URL returned404. The initial unpinned master LICENSE hit a 50,000-byte body cap;
that failure is retained. A separately declared pinned v1.57.0 LICENSE read used
a 256KiB cap. No retries, SDK archive, AAR, service APK, dataset, private trace or
customer document was downloaded.

* [Maven client POM](https://dl.google.com/dl/android/maven2/com/google/ar/core/1.57.0/core-1.57.0.pom):
  SHA `da45fc8e8fa2604c1d067ef5c9340951910e85f2f48cf4f16f8164691bdcddab`,
  850B; sole declared dependency androidx.annotation:annotation:1.3.0.
* [Release LICENSE](https://raw.githubusercontent.com/google-ar/arcore-android-sdk/v1.57.0/LICENSE):
  SHA `b67f54fb536b298fee009ff59d26e344e4e720640e9e5666c1f9da5ed7c261cd`,
  122925B; binary/source licensing separation in sections1/2.
* [Additional Terms](https://developers.google.com/ar/develop/terms): SHA
  `af8b4e46916651cc3800835a057d00431f7226585cbf4c413adaecd4e3516022`.
* [Optional setup](https://developers.google.com/ar/develop/java/enable-arcore)
  and [ArCoreApk](https://developers.google.com/ar/reference/java/com/google/ar/core/ArCoreApk):
  supported-device and explicit compatible-service installation requirements.
* [Frame](https://developers.google.com/ar/reference/java/com/google/ar/core/Frame)
  and [Camera](https://developers.google.com/ar/reference/java/com/google/ar/core/Camera):
  source timestamp, undefined timebase, physical-camera pose and exposure instant.
* [Pose](https://developers.google.com/ar/reference/java/com/google/ar/core/Pose)
  and [anchors guide](https://developers.google.com/ar/develop/anchors): per-frame
  world uniqueness, anchor-relative persistence and eight-metre guidance.
* [Session](https://developers.google.com/ar/reference/java/com/google/ar/core/Session)
  and [original sample](https://raw.githubusercontent.com/google-ar/arcore-android-sdk/v1.57.0/samples/hello_ar_java/app/src/main/java/com/google/ar/core/examples/java/helloar/HelloArActivity.java):
  GL context/update, GL-before-SDK pause and background close requirements.
* [Plane](https://developers.google.com/ar/reference/java/com/google/ar/core/Plane)
  and [Plane.Type](https://developers.google.com/ar/reference/java/com/google/ar/core/Plane.Type):
  transformed +Y normal and upward-horizontal classification, separate from any
  physical accuracy/floor claim. SHA256 `ca9976a828311a118c8edf4e177c97f1219f1e704f5af9f57797e20752f593bb`
  / `e6ee55ad6f22e04902749a61981a9a948df2f4d1d6450f327243eeb6f31fc16f`.

## Next executable task

`api-check-plan.md` proposes a separately leased <=180s inclusive real-API check:
reuse the actual Android/Expo/RN baseline, acquire only the pinned AAR/annotation
if absent under new finite limits, run 63 pure authored controls, compile every
Kotlin file against actual ARCore/Android/Expo APIs, and narrow TS typecheck.
Freeze exact commands/tools/closure first. No fabricated SDK stubs. Preserve
failed launches/cleanup and source identities. Only after that can a consumer
camera/disclosure integration be considered. No report/source success here
qualifies a phone, pose accuracy, acquisition timing, floor or a map registration.

## Pre-build source corrections

The initial 2da8795/c6f7e694 checkpoint is retained in Git. Independent source
review found reference invalidation could clear an already published ACK and
bypass transport backpressure; publication and receipt ownership are now
separate from reference eligibility, with seven additional authored guards.
It also found an attached hidden view could start/retain camera: preparation
and start now require attached/shown/visible, visibility loss retires the run
without automatic restart. These Android lifecycle paths remain unexecuted.
The actual baseline also showed lifecycle-runtime must be an explicit dependency
because Expo Core implementation dependencies are not exported; it is pinned2.6.2.
No API build or hardware result is inferred from these source fixes.

The independent review also found MAIN-thread status coalescence alone did not
bound the downstream JS event queue. A separate status receipt ACK/latest slot
now supplies the actual bound; the initial idle callback is included. Two extra
cross-channel controls were added. Installed Expo source hashes/semantics are in
`expo-event-source-evidence.json`; no Expo runtime was executed.
