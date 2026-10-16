> Latest source512f8ca:81 pure helper assertions + actual metadata/auxiliary/native-clock Android API compilation PASSED. See results/metadata-actual-api-validation.json; no JNI/APK/bridge/hardware/metric qualification. Older pending/source-only notes below are retained historical checkpoints.

> Latest metadata/auxiliary/native-clock extension512f8ca: source-reviewed and81 pure JVM helper assertions passed; extension Android API compile/hardware execution still pending. Baseline API checkpoint below remains separate.

> Current API checkpoint494f37d: actual original Expo Core + this module Java/Kotlin API compile PASSED (results/b0-actual-core-capture-api-validation.json). Initial source-only/UNBUILT notes below are historical. No JNI/APK/device/capture accuracy qualification.

# Optional Android capture source — UNBUILT

This original local Expo module targets actual Walkthu SDK55/CameraX1.5.1. It is not mounted by the app, added to stock Expo Go, compiled, typechecked or hardware-qualified. Existing capture, audio, iPhone lab/QR, app manifest and lockfile are unchanged. Original files here are MIT; Expo/CameraX/JDK/tooling retain their licenses.

API: explicitly call `getIndoorCaptureView()` only from a future supported Android development build. Props `active` and default-false `pixelsEnabled`; callbacks `onCaptureStatus`, `onFrame`, `onImu`; native view methods `acknowledgeFrame(token)` and `acknowledgeImu(token)`. ACKs mean consumer receipt only, not estimator consumption or pose validity. Never mount concurrently with another camera view. This module's lease only protects its own instances. It binds Preview+ImageAnalysis, never video/audio or `unbindAll`.

Frame and IMU streams each permit only one outstanding callback until exact software-token ACK. No expiry, queued stale frames or automatic consumer/backend ACK is manufactured. A never-published stale-coordinate callback is explicitly withdrawn; that cancellation is not consumption. Geometry resets do not reset the session transport ACK window. Missing consumers stall the respective stream with explicit drop counts; the camera buffer is still closed. IMU batches have at most32 samples. Frame Y-plane copying handles actual buffer position/limit, crop, strides and integer center sampling into at most160x120 pixels while retaining exact transform/dimensions; no rotation is applied. Source crop rounding remains explicit. Optional grayscale Base64 stays local and must never be journaled/uploaded. No disk/network APIs exist here.

ImageInfo and capture-result timestamps use raw Long→decimal ns, exact bounded32-entry joins only. Late/unmatched capture metadata stays unknown. CaptureResult frameNumber is reported separately from software callback tokens; native capture identity is not inferred. Raw Android intrinsic/distortion fields are untransformed candidates, never calibrated video K. Receipt time is separate; source timestamp-domain property does not create a numeric clock mapping or error bound. Native build, acquisition qualification, K/extrinsics, metric pose and walking heading remain unknown/null. A request for200Hz IMU is configuration, not observed cadence/hardware support. No camera–IMU axes, gravity removal, clock calibration or provider pose is implemented.

Activity pause/view or window hiding/detach/destroy/explicit stop retire pending work; resume starts a fresh software session. Camera optical/geometry changes create new coordinate epochs. Camera errors, invalid source buffers and backward raw source clocks fail the session; duplicate source times are ignored. Only our use cases are unbound and queued analyzers drain through their close-finally. No available result is a tracking accuracy claim.

Prepared standalone controls have **not run**:

```
java -Xmx512m -cp <pinned-compiler-closure> org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath <pinned-stdlib> -d <fresh-external-classes> android/src/main/java/expo/modules/walkthuindoorcapture/CaptureContracts.kt android/controls/CaptureContractsControls.kt
java -cp <fresh-external-classes>:<pinned-stdlib> expo.modules.walkthuindoorcapture.CaptureContractsControlsKt
```

They invoke actual pure Kotlin boundary code, not a duplicate JS model: exact>2^53 ns, rollback latch, epoch cancellation, ACK backpressure/stale tokens, bounded result joins/conflict, owned crop/stride pixels and malformed/overflow bounds. They establish no Android API integration. Kotlin/JDK tools are not currently qualified/installed; do not invoke until a separate bounded toolchain stage and CPU lease.

Exact CameraX1.5.1 source JARs and published SHA256 sidecars are verified externally; six inspected classes corroborate interop/builder APIs and rejected-executor/failed-future image cleanup. This is source evidence only. The capture-result callback uses a bounded32-entry pre-post mailbox with one scheduled drain; frame main-thread publication is separately single-pending. Disabling pixels before main delivery strips any pending pixel bytes. See source-protocol.md/source-evidence.json.

## Native CameraX handoff amendment

The producer now reserves the app-owned native camera broker before binding, binds the actual privately retained logical camera ID, and requests close before unbinding. A separate observer survives ordinary session/lifecycle teardown until an actual matching CLOSED. Five-second timeout/error retains unknown ownership and permits later real CLOSED recovery; unmount/unbind return never becomes release evidence. A safe native never-attempted path can cancel preparation before `bindToLifecycle`; a thrown partial bind remains owned and unknown. See [the focused boundary](stage-d/README.md). The new synchronous implementation capability returns `native-camerax-handoff-v1`; missing/older native builds remain unbrokered. Actual metadata API10 evidence above is historical for the preceding source; this amendment's checks are pending.
