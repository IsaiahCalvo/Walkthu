# Local browser camera-frame source

`createBrowserCameraFrames` provides actual `getUserMedia` → video → Canvas 2D
readback, with no native package or pixel upload. Call `start()` from an explicit
camera action. `probe()` checks capability without requesting camera permission.
The independent audio recorder is not changed: capture requests `audio: false`.

The source requests an environment-facing camera with ideal/max 640×480 and
15 FPS. Negotiated video dimensions/settings remain recorded. Frames are bounded
to 640×480 output pixels with one uniform scale and, when fractional rounding
requires it, transparent padding under one pixel. `pixelTransform` maps the
browser-presented source video pixels to output pixels exactly; it does not
claim the physical sensor orientation, optical calibration or physical up.
Intrinsics, extrinsics and native capture frame ID remain null.

The emitted `frameId` is the stable pixel coordinate frame, with a separate
`epoch` for camera/dimension/source-clock/visibility changes. `callbackFrameId`
and `callbackSequence` identify individual adapter callbacks, including skipped
ones; they are not native camera frame IDs. `imageTransformId` identifies the
recorded pixel transform. This separation lets a frontend retain image tracks
between callbacks without conflating image identity with coordinate identity.

`onFrame` receives owned RGBA8 `Uint8Array` data. The source does not retain it
after delivery, journal it or upload it. The consumer owns disposal/retention.
Only one consumer promise can be outstanding; subsequent frames update explicit
drop counters without Canvas readback or a queue of stale images. A rejected
consumer emits failure. Source loss cannot be undone by a later resolution of
an old frame's promise. Consumers must similarly discard estimates from obsolete
epochs rather than publishing them into a newer capture session.

The consumer must settle its promise. Stop releases camera resources immediately
but cannot forcibly cancel arbitrary JavaScript work. If that work is still
pending, restart returns false with an explicit unknown status before requesting
another camera stream. Once it settles, restart can proceed. This preserves the
one-promise bound across restarts; no second processing job silently overlaps it.

Each clock keeps identity, epoch, raw value, unit, domain and semantics:

- Actual callback receipt uses browser performance milliseconds.
- rVFC callback execution time is separate from submission `presentationTime`
  and predicted `expectedDisplayTime`.
- `mediaTime`/fallback `video.currentTime` uses a media timeline in seconds,
  without an invented conversion to acquisition/session time.
- Optional `captureTime` is source-reported acquisition in the DOM performance
  domain, without an acquisition qualification or invented error bound. Missing
  or invalid capture time is not replaced with receipt or `1 / FPS`.
- Optional `receiveTime` retains source-reported receive semantics separately;
  it is not local camera acquisition.
- `presentedFrames` is explicitly a composition counter, not a native capture
  identifier. Repeated media times are dropped and reported as unknown.

An explicit performance origin permits same-domain subtraction into session
coordinates; mapping error stays null. That conversion does not establish camera
exposure latency, camera/IMU synchronization or accuracy. Without rVFC, the
animation-frame/currentTime route is explicitly weaker presentation evidence.
The source emits frames and status, never provider poses, person motion, floors
or calibrated confidence.

Stop cancels callbacks, stops all owned stream tracks, removes listeners,
detaches playback and clears the Canvas allocation. Late permission results and
playback initialization after stop are disposed. Hidden/muted/ended sources,
camera/dimension changes, clock rollback, missing images and readback errors
preserve loss/unknown/failure states and frame epochs.

Primary API semantics and inspected source hashes are recorded in
[`free-browser-vio-next.md`](../../../../../../docs/research/free-browser-vio-next.md).
Safari 15.4's release explicitly documents rVFC on iOS; actual installed runtime,
camera permissions, cadence, pixel quality and device support require separate
qualification. Fake-browser lifecycle tests validate this boundary, not physical
tracking accuracy or a completed VO/VIO backend.
