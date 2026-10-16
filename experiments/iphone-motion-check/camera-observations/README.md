# Optional camera observations

This adds a default-off optical-flow diagnostic to the existing SDK 57 lab.
It never starts with Play. Explicitly turning it on requests camera permission,
mounts `CameraView` and `GLView`, then calls the actual native
`createCameraTextureAsync` → shader/framebuffer → `readPixels` path. Stop,
background, disabling, setup failure and unmount invalidate the mode and dispose
the controller. Returning to the foreground does not enable it again. It never
calls audio or walking-test pause controls.

`CameraObservationPanel` is the small safe React entry point. Native camera/GL
modules initialize inside a guarded require only after the optional action;
missing native support leaves the ordinary motion recorder available. The
`CameraModeGate` handles asynchronous permission invalidation separately from
the native components. `createCameraObservationPipeline` accepts the real GL
context, texture create/destroy functions, the canonical `VisualFeatureTracker`,
an explicit session key, receipt/session clock functions and summary callbacks.
Its public lifecycle is `await start()` and idempotent `dispose()`.

All retained native ready/context/error callbacks and pipeline callbacks pass
through a per-component lifetime guard. After old-session cleanup they cannot
set state or disable a newly enabled session. React effect cleanup/replay can
reactivate the same mounted component; a separate session owns a separate guard.

The fixed budget is 160×120 RGBA at no more than eight read attempts per second.
The canonical `experiments/visual-features/tracker.js` performs grayscale,
FAST and forward/backward Lucas–Kanade checks. It is imported through Metro's
`@walkthu/visual-features` alias, with no second vendored copy. By default Metro
resolves `../visual-features`; `WALKTHU_VISUAL_FEATURES_PATH` permits an isolated
checkout to use that existing directory read-only.

Readback rows are flipped explicitly from GL bottom-up to top-down. For output
pixel `(x,y)`, normalized camera-texture sampling is
`u=(x+0.5)/160`, `v=1-(y+0.5)/120`. The camera texture's source width, height,
aspect, crop, physical rotation, mirror, intrinsics and extrinsics are unknown.
The independent preview is not calibration. An ordinal identifies a JS read
attempt, never a native camera frame. Performance clocks before/after readback
are receipt/processing observations; acquisition time and camera/IMU clock
mapping remain unknown. Unchanged pixels have unknown hardware freshness.

At most once per second the controller emits a bounded JSON-safe summary:
state, reason, feature quality/counts, counts of states since the last summary,
read-attempt ordinal, source pixel-frame/epoch, receipt clocks and explicit
unknowns. The existing recording append function applies its original limits.
No pixels, camera images, feature coordinate arrays or new image journal leave
the controller. There is no metric pose or walking-heading output.
Camera status metadata records default-off, initialization, permission request,
denial, permission granted, explicit off, missing native support, failures and
background transitions. Permission granted is warming/unknown, never camera
acquisition or pose availability. Duplicate states are suppressed; at most 64
status transitions are emitted per recording, with the last marking the status
limit. Stop appends one additional off/test-stopped status before freezing the
existing recording, subject to its unchanged overall event bound. Session-key
checks reject statuses targeting a different recording. Clocks are receipt-only;
no error strings, image/feature arrays or position are included. Abrupt process
termination cannot guarantee a final status; its cause remains unknown.

Run from the lab directory:

```sh
npm test
node --test camera-observations/pipeline.test.js
EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 node node_modules/expo/bin/cli install --check
EXPO_NO_TELEMETRY=1 CI=1 node node_modules/expo/bin/cli export --platform ios --no-bytecode --output-dir /tmp/walkthu-camera-export
```

The test fake supplies only the native GL boundary; the shader/framebuffer/
readPixels call sequence and real upstream frontend execute. Tests do not
establish native pixel availability, real capture cadence, cost or accuracy.
The validation directory records the isolated exact commands, hashes and logs.
No publishing command is part of this experiment. The existing stable QR,
manifest, publisher, backend and recording implementation are unchanged.
