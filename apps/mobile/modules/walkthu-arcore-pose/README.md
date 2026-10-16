# Optional Android ARCore source

Source implementation only. No ARCore AAR, API build, runtime, emulator or phone
execution has been performed in this stage. This directory is not wired into the
capture controller. Existing Expo Go, phone-lab hosting and QR are unchanged.

This is a free **optional proprietary platform signal**. The original Walkthu
wrapper is MIT; Google SDK source/examples are Apache-2.0, but the actual client
AAR and Google Play Services for AR use Google's Additional Terms of Service.
An open-source estimator/fallback remains necessary. No cloud anchors,
geospatial, API key, account, subscription or billed API is used here.

## Consumer sequence

1. Explicitly obtain `getOptionalArcorePoseView()`. It returns null on other OSes
   and missing native modules, including stock Expo Go. Importing has no native
   side effects. Render with `enabled=false` initially.
2. On user opt-in, show Google's required ARCore functionality/terms/privacy
   disclosure; enable the view and call `prepareService(true)`. The `true` is an
   acknowledgement, not an instruction to skip disclosure. Unknown availability
   abstains. On a supported device, this may open the optional Google Play
   Services for AR installation/upgrade UI. Unsupported devices are not required
   to install it. After returning, explicitly prepare again; the module remembers
   to call `requestInstall(..., false)` following its installation request.
3. Request Android CAMERA permission through the consumer. First stop competing
   CameraX/Expo camera and wait for its confirmed release. Only then grant a
   unique exclusive-camera lease to `start(token)`. This module excludes other
   copies of itself; it cannot enforce another module's lease. It does not open,
   stop or claim ownership of the microphone. Audio ownership remains with the
   consumer's independent recording controller.
4. Process `onPose` only as a conditional native candidate, and acknowledge its
   exact `ackToken`. There is one outstanding pose at most per native run; no ACK
   means no further pose dispatch. Always wire `onPoseStatus` from initial mount,
   including initial idle states, and independently call `acknowledgeStatus` for
   its exact token. Status owns one outstanding event plus one latest replacement;
   it cannot grow the JS queue while awaiting acknowledgement. Native reference
   invalidation is immediate even if status delivery awaits an earlier status ACK.
   Status transport lasts for the view (including stop/new session) and retires
   only on dispose; pose transport retires on native-run stop. Retire any old
   consumer packet handlers before granting a fresh run's camera lease.
5. On pause, visibility loss, detach, disable or stop, previous registration is invalid. Native GL
   pauses before SDK pause; expensive SDK close runs on one background worker.
   `stop()` means **closing**, not released. Wait for
   `getArcoreCameraLeaseState(token) === 'released'` before opening another
   camera. Close/pause failure or unknown token is not proof of release.
   Never auto-restore a physical fix after resume; prepare/start a fresh session.

## Pose contract

Each packet preserves `Frame.getTimestamp()` as a decimal Long string in the
**undefined ARCore API timebase**, separate from `getAndroidCameraTimestamp()`
and host `elapsedRealtimeNanos` receipt. There is no acquisition-to-receipt or
IMU clock map, timing error bound, or guessed SDK latency. Zero initialization,
duplicate image timestamp and rollback do not produce a new pose. Tracking loss
is checked even on a duplicate frame; rollback seals that session.

`Camera.getPose()` is world-from-physical-camera, at the center of exposure of the
center image row; this is not display-oriented camera pose. X is image-right, Y
image-up, and -Z forward. Translation units are SDK metres. No arbitrary camera
intrinsics or camera-to-IMU extrinsics are fabricated.

ARCore documentation warns that its world can change between updates. Therefore
the packet labels raw `worldFromCamera` and `worldFromReferenceAnchor` with a
**same-update-only** scope. The usable candidate is their same-frame composition
`referenceAnchorFromCamera = inverse(worldFromReferenceAnchor) * worldFromCamera`.
The reference anchor is created at the first tracked camera location with the
then-current SDK world axes. Camera/reference tracking loss or GL context reset
retires its eligibility. Published transport remains pending until exact receipt ACK;
only a never-published queued packet can be withdrawn. A fresh reference epoch requires new registration;
there is no inferred bridge between epochs. These consumer epochs do not claim a
native world revision API. An anchor's tracking does not prove metric accuracy,
unchanged map topology, global stability or independent observability.
The official anchor guide warns about rotational movement beyond eight metres
from an anchor. The packet explicitly reports that distance/guidance flag. Being
inside the guidance is not an accuracy or admission gate. A configurable
engineering distance limit must be >0 and <=8m; exceeding it retires the reference
and stops with unknown state. Changing the limit also stops capture. No
automatic anchor stitching or building-wide stable use is implemented.

Physical up, walking direction, floor, native capture/build qualification,
camera-to-IMU transform and estimator admission remain unknown/false. Installed
service package version is a separate snapshot, not the SDK client version nor
proof of the loaded native binary. ARCore's internally fused camera/IMU are one
correlated provider, not two independent measurements.
World +Y is retained as a coordinate axis, with its transform into anchor axes
and the anchor +Y transformed into the same-update world. These read contracts
do not explicitly report a gravity vector or a world-Y gravity guarantee:
`apiReportedGravityUp` is null and the gravity alignment contract is unestablished.
No image-up or SDK-world axis is silently promoted to measured physical up.

`Frame.getAndroidSensorPose()` is retained from the same update, separately from
the camera pose, with Android native sensor axes unaffected by display rotation.
It does not establish a binding to the independently streamed IMU or its clock.
Optional `planeUpEvidenceEnabled` (defaultfalse) enables SDK horizontal-plane
detection. Only this frame's updated, tracked, unsubsumed
HORIZONTAL_UPWARD_FACING plane center-pose +Y normals are considered; at most32
trackables are visited and8 normals retained. Missing/untracked/invalid/truncated
or pairwise-disagreeing normals remain unknown. A fixed one-degree pairwise
agreement gate is engineering consistency only. A conditional SDK normal in
reference-anchor coordinates may be reported; it never identifies floor,
tabletop, height, physical gravity accuracy or walking heading. Native SDK
map/collection heap size itself is not bounded by wrapper iteration/output caps.

## Bounds and lifecycle limits

No camera/GL/service starts on mount. A session has one GL thread, one camera
texture, one reference anchor, one pending pose and one coalescing status slot.
At most one background close can be queued because another session cannot start
while closing. Lease history remembers only the latest confirmed release; older
unknown leases never become release proof. Monotonic source/transport counters
stop rather than wrap. Native SDK/GL pause and close latency are **not** bounded
by this wrapper; a stuck native call retains closing ownership. A later consumer
must surface that unknown state, not bypass it to open a second camera.

The GL surface is an acquisition surface, currently cleared dark, not a camera
preview or document viewer. No image bytes are acquired/exported. No coordinates
or camera imagery enter Git, logs, a hosted inbox or any upload here.

## Validation status

`controls/PoseContractsCheck.kt` defines 63 authored mechanical checks: source
watermark/sealing, exact one-slot acknowledgements, finite/unit quaternion and
module-local lease lifecycle. They are unrun. They do not test actual ARCore
tracking, anchor geometry, GL scheduling or Android hardware. See
`api-check-plan.md` for the next bounded real-API compile proposal.
