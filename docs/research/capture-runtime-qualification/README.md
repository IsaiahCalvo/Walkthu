# Camera capture API and synchronous-runtime qualification

The actual unchanged public305 numerical replay passed, but it exposes a real
responsiveness problem in the current synchronous camera-to-estimator design.
All305 input/output objects reproduce their sealed baseline exactly: nominal
201 yields the same3 poses at172–174 and loss175, fresh101/empty1/frozen2 yield
zero poses. No threshold, model, lineage, RANSAC count or sample was changed.
Tool exit0, complete Bash20.25s; exact source/input/tool64 pins held. See
`actual-result.json` for hashes, full safe aggregates and evidence limits.

| Node22 cloud measurement, all305 calls | Median | p95 | p99 | Maximum |
|---|---:|---:|---:|---:|
| Actual synchronous geometry wall time |3.17ms|114.55ms|310.31ms|2527.10ms|
| Actual geometry user CPU |3.17ms|100.61ms|175.28ms|1211.46ms|
| Scheduled zero-delay timer callback delay |5.38ms|121.25ms|327.40ms|2532.95ms|

Geometry alone exceeded the lab's125ms interval13/305 times and a60Hz frame
budget51/305 times. Fourteen actual timer callbacks were delayed beyond125ms.
The largest call is **nominal126**, well into the sequence, with the original
`homography-dominant` rejection; it is not an omitted first-call warmup. Three
tracking calls have a maximum126.66ms. Cold calls/outliers remain included.
CPU and wall differences are not attributed to JIT, GC, descheduling or particular
solver internals. Percentiles are nearest-rank. Shared cloud scheduling affects
wall time; this is not an iPhone, Hermes, browser or native UI benchmark.

The benchmark omits image decode/GL readback/optical flow/React rendering. It
measures the real adapter and actual causal bootstrap/PnP/map core from the
sealed feature journals, with a real Node timer scheduled before each call.
Timer delay includes adapter/core/result-comparison work and ordinary Node
scheduling. No synthetic native capture clock or image/pose/GT output was added.
Authored1ms journal readback times remain validation data, never execution
measurements. Peak sampled own RSS253,751,296B; all observed OOM counters zero.
Known Node group19164 is absent. Independent outer PID identity was not captured
before the short command returned and remains unknown. Maximum resource sample
gap3.993675s is best effort, not continuous process/memory observation.

## What the shipped SDK57 source actually supports

Exact package/version/license hashes are in `sdk-source-audit.json`. Read-only
inspection and23 body pre/post checks cover Expo57.0.30, camera57.0.6,
GL57.0.2, modules-core57.0.23 and React Native0.86.3; each declares MIT and its
LICENSE body is pinned. Expo's native BOM specifies camera~57.0.6 and GL~57.0.2.
This proves the shipped-source contract, **not the native binary in an installed
Expo Go or a successfully executing physical camera**.

- `expo-camera/src/index.ts` exports `CameraView` and
  `Camera.requestCameraPermissionsAsync`; the latter calls the native manager.
  The source documents iOS NSCameraUsageDescription. Current lab code requests
  permission, waits for `onCameraReady` and `onContextCreate`, and mounts the
  camera only for an enabled foreground session.
- `expo-gl/src/GLView.tsx:155` exposes the shipped
  `view.createCameraTextureAsync(cameraRef)` method, checks the native function
  and surface context, resolves the CameraView through `findNodeHandle`, and
  returns `{id:exglObjId}`. `destroyObjectAsync` releases that owned object.
  The web implementation explicitly throws UnavailabilityError. These are
  shipped public methods marked `@docsMissing`, not a documented stable
  per-frame API with acquisition metadata.
- iOS `ExpoGLModule.swift` finds an `EXCameraInterface` camera view. The shipped
  `expo-camera/ios/Current/CameraView.swift` implements it. The GL camera object
  adds an AVCaptureVideoDataOutput asynchronously, discards late video frames,
  maps its texture, and releases its output at deallocation. A texture promise
  does not prove a newly acquired frame; failure to add an output can leave no
  delivered image without an acquisition-ID contract.
- iOS `EXGLCameraObject.mm` sets portrait orientation and **videoMirrored YES**
  in its sample callback. App preview `facing="back"` and apparent preview
  orientation therefore cannot establish software texture axes or a calibrated
  unmirrored model. Current unknown physical rotation/mirroring is appropriate.
- Android `GLModule.kt` requires `CameraViewInterface`; the shipped
  ExpoCameraView implements it. `GLCameraObject.java` owns a SurfaceTexture,
  installs it through `setPreviewTexture`, reads its transform matrix and draws
  into an ordinary2D texture. ExpoCameraView recreates its camera preview for
  that supplied surface and reports **preview view bounds** as its size. This
  is not measured sensor resolution or the preview crop's calibration.
- `expo-gl/common/EXWebGLMethods.cpp:413` implements readPixels through
  `addBlockingToNextBatch`; `EXGLNativeContext.cpp:70` flushes the GL queue and
  **future.wait() blocks the JS caller**. Actual native GPU/driver cost remains
  unknown. No camera texture API above returns frame ID, capture timestamp,
  intrinsics, extrinsics or walking heading.

The app's independent320×240 framebuffer is configured explicitly through
texImage2D/viewport/readPixels with framebuffer-completeness checks. It is not
the native source resolution or calibration. Its known CPU readback allocations
are307,200B each for bottom-up and top-down JavaScript RGBA plus a native vector;
actual memory/GPU behavior is not measured here. Native frames can advance or be
dropped while JS is busy. Source-clock/acquisition metadata must remain unknown.

## Concrete implementation follow-up

1. Add separate processing-only timing around frontend, local consumer and total
   tick, plus requested-due/actual-start scheduler lateness. Keep existing
   before/after **readback receipt** semantics intact. Do not overwrite them
   with end-of-estimator time. Record small bounded aggregates in diagnostics,
   keeping feature rows/poses out of the recording inbox and UI text compact.
2. Introduce an explicitly owned asynchronous geometry boundary. A resumable
   solver can preserve the fixed128 RANSAC iterations/random sequence and all
   mathematical gates while yielding between bounded work chunks. Retain one
   pending owned request; do not accept a replacement/confirmation mid-job.
   Retirement/physical-level change must withdraw before a delayed result can
   publish. Reproduce all305 exact results and existing owner controls before
   integration. Time-budget exhaustion remains unknown/withdrawn, not a weaker
   geometric acceptance. A mere Promise or setTimeout around one long solve
   leaves its synchronous blocking unchanged.
3. A separate WebView JS realm is another free candidate: SDK57's native BOM
   lists react-native-webview13.16.1, and the repository already has a bounded
   NativeWorkerHost lifecycle/allowlist pattern. The lab does not currently
   declare that JS dependency, and the old metric/native worker protocol cannot
   honestly transport this arbitrary camera gauge. A separate owned gauge
   transport, exact source hash/handshake, bounded credit, late-result rejection
   and real free-runtime availability checks would be required. This is source
   evidence of an option, not an already available or qualified native host.

`pipeline.js:108–125` reads pixels, stamps receipt, runs the frontend, then calls
the local sink synchronously. `live-session.mjs` synchronously invokes
`plan.accept`; React/UI callbacks follow on the same JS turn. Its elapsed-aware
next timer avoids intentional backlog, but an over-budget tick is rescheduled
with zero delay and cannot interrupt the current solve or deliver pause/touch/
AppState callbacks during it. The frame owner validates monotonic receipt times,
not a125ms cadence. Software read ordinals/skipped attempts must never be
relabelled as physical native-frame counts.

Next bounded task: implement processing-only timing and the new owned resumable
request API in disjoint source namespaces, then run the same exact305 replay
with a real heartbeat and owner-retirement-during-yield controls. Native camera,
smooth phone UI, metric accuracy, floor changes and carrying direction remain
unqualified; another owner walk is not a prerequisite for those code controls.
