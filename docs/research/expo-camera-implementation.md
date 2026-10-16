# Optional Expo Go camera observation implementation

The SDK 57 phone lab now has an optional, default-off camera observation path.
The ordinary Play action still runs its existing sensors. An explicit camera
button requests camera access and connects the real `CameraView` →
`GLView.createCameraTextureAsync` → bounded framebuffer → `readPixels` path
to the canonical non-AI JSfeat feature frontend. This is implementation and
cloud validation, not a claim of successful physical camera execution.

The isolated worktree is `/workspace/scratch/indoor-expo-camera`, based on
`cf9e639`. Only the assigned experiment source, dependencies, Metro alias and
this report changed. Nothing was published or deployed. The existing QR,
hosting, manifest, upload access and backend were not changed. The existing
recorder's event bound, late-callback checks, controls and retry path remain in
place; camera summaries use its normal append function.

## Lifecycle and privacy

The safe entry component loads camera/GL modules only after the optional button
is selected. A missing bundled module or render failure displays camera
unavailability while preserving the motion recorder. Camera denial, setup or
readback failure never invokes a recorder/audio pause or stop API. Active mode
requires both a running test and foreground app state. Stop/background/off/
unmount invalidate pending permission/setup callbacks and unmount the camera
and GL surface. Controller disposal cancels scheduling, resets feature state,
deletes its own GPU resources and destroys the native camera texture. Late
texture resolution after disposal destroys the returned texture instead of
reading it. Foreground return requires explicit enabling again.

A follow-up review found native `onMountError`, ready and GL-context callbacks
could outlive a camera component. They now share a per-component active-lifetime
guard with pipeline callbacks. Cleanup disables that guard before disposal, so
an old session cannot mutate state or disable a newer enabled session. A
regression drives retained callbacks from an old session against a newly enabled
permission gate and verifies that only the current session can disable it.

The predeclared protocol fixes 160×120 RGBA readbacks at no more than eight
read attempts per second and summaries no more than once per second. There is
at most one scheduled/read/frontend operation. Images and feature coordinates
are neither journaled nor appended/uploaded. Summaries retain quality/counts,
reasons, read ordinals, copied receipt clocks, pixel-frame/epoch and explicit
unknowns. Interval state counts preserve repeated-image failures between the
one-second summaries. These are policy bounds, not measured phone throughput.

Camera status metadata now records default-off, native initialization, permission
request, denial, permission granted, missing support, render/preview/texture/
readback failure, explicit off and background transitions. Permission granted
means warming with unknown image/pose availability. The pure dispatcher suppresses
identical consecutive transitions and caps emissions at 64 per recording, with
an explicit status-limit marker. Stop appends one additional off/test-stopped
status immediately before its original stop event and freeze; this avoids both
post-stop writes and recursion through the recorder’s time-limit check. All
appends retain the original overall event bound/drop counter. The App callback
checks the explicit session key so an old status cannot target a newer test.
Status values retain receipt clocks and explicit acquisition/native-ID/pose
unknowns; arbitrary error text is rejected. Abrupt termination still cannot
guarantee a final event, and event-limit drops remain explicit rather than
claimed complete status coverage.

## Exact pixel and clock contract

The authored shader maps full GL clip space to normalized camera-texture UVs.
`readPixels` rows are flipped from bottom-up into top-down storage. For output
pixel indices `(x,y)`, texture sampling is exactly `u=(x+0.5)/160`,
`v=1-(y+0.5)/120`. This defines the GL-to-output operation only. Texture source
dimensions, source aspect/crop, physical sensor orientation/rotation, mirror,
intrinsics and extrinsics remain unknown/null. The preview crop supplies no
calibration. The output must not be treated as an aspect-preserving resize of
an identified native source image.

The stable frame ID identifies output pixel coordinates. Separate callback
IDs/ordinals identify JS read attempts. Native camera frame ID and acquisition
timestamp are null. Before/after `performance.now()` values describe JS
processing and receipt; camera acquisition age, IMU clock mapping and error
bounds remain unknown. The existing receipt-relative test time is preserved
separately. Repeated pixels cannot establish fresh physical captures. The
frontend emits pixel correspondence quality, never metric position or walking
heading. No private trace or new camera imagery was acquired for this work.

## Source and dependency qualification

Installed packages are `expo-camera 57.0.6` and `expo-gl 57.0.2`, matching the
installed Expo `57.0.30` bundled module ranges `~57.0.6` and `~57.0.2`.
The published first-party [SDK module list][bundle] and [GL bridge][bridge]
support this free stock-Go candidate. The [native camera object][native] and
[readPixels implementation][readpixels] are the inspected mechanism. The
native bridge exports no capture timestamp or frame sequence. A successful
texture-create promise alone does not prove readable/updating pixels. Source
availability and package matching do not fingerprint the owner's installed Go
binary or prove iPhone/Android behavior.

No new native build, paid service, AI, WASM runtime or permission-config change
is needed for this JS candidate. The canonical frontend is reused read-only
from the parent worktree during isolated validation. Its selected upstream
JSfeat bundle and all retained MIT/historical BSD notices remain unchanged;
no duplicate library or model was introduced. Native-module licenses remain
in their npm packages, separately from the frontend's notices. A dependency
copy plus bounded install added seven packages to this isolated workspace;
its final `node_modules` is 410 MB. No production dependency installation ran.

## Actual checks and artifacts

Exact commands and SHA-256 values are saved in
`experiments/iphone-motion-check/camera-observations/validation/manifest.json`.
Commands ran in that isolated lab with Node, not Hermes or an iPhone:

- Existing recorder/control/upload/publisher unit tests: **19 passed**, zero failed.
- New camera tests: **18 passed**, zero failed. The fake native GL boundary
  exercises shader compilation/linking, actual draw/read calls, row flip,
  framebuffer/error cleanup, timer budgets and asynchronous lifecycle. Actual
  canonical FAST/LK executes on authored images, including unchanged pixels.
  Permission/background/stop/unmount gates and missing-support failure paths
  are checked. Full React Native native lifecycle rendering is not simulated.
- Expo dependency check exited zero: dependencies up to date. It explicitly
  warns offline dependency validation is unreliable; this is a local bundled
  SDK-range check, not a fresh online certification or installed-binary proof.
- Plain-JS iOS Metro export exited zero, **647 modules**, **1,033,315 bytes**.
  This is a build/export check, not Hermes execution or a native build.

| Artifact | SHA-256 |
| --- | --- |
| Frozen camera protocol | `c2e02595b8f82ce7e25dfa5f6015cab3372451f9e43289a7836b09febf7074f2` |
| Camera pipeline | `e44bb7ed53a14bed61fbeeaa5fbb1a2153e8e5560edf74792a51fa9a23128cd8` |
| Dependency lock | `786b2ae6f23754bae7ee4f0948be5d0a3b9202235d5211a6eb250684da8b1f42` |
| Reused canonical tracker | `7b474021b23abf4991044565bea8ae9ff1625f807d35eba888a23186385e9be9` |
| Reused JSfeat subset | `a98e8a339fe7b9557efd9ba29a3998ba8c99ca0c24333fc190f0935951ecbb97` |
| Exported plain JS iOS bundle | `2a3af4726ac5577f990e4ae3e4cf86aca0eae698dc764d69be96006eb989b49a` |
| Export metadata | `8b46f2b125d9162ad427af49699e8bc04d13ad70f31b436a2864c36a181a0738` |

The output bundle is
`/workspace/scratch/indoor-expo-camera-export-status-final/_expo/static/js/ios/index-d7430c1f8f030644ff459186f6098b2f.js`.
The unchanged `app.json` hash is recorded for comparison, not committed as a
manifest change. Export logs and both test logs are retained under validation.

The next executable task is parent integration/review against the canonical
frontend followed by its existing compatible JS publisher verification. A
later optional phone invocation must report actual texture/readback support,
unknown/repeated-image counts and measured foreground processing cost. That
hardware qualification is outstanding, but it does not block cloud testing of
the camera candidate, geometric failure controls and independent real imagery.
Synchronized metric VIO still requires justified camera calibration,
extrinsics and acquisition-clock contracts; no such claim follows from this
optical-flow implementation.

[bundle]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo/bundledNativeModules.json
[bridge]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/src/GLView.tsx#L155-L179
[native]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/ios/EXGLCameraObject.mm#L32-L100
[readpixels]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/common/EXWebGLMethods.cpp#L413-L429
