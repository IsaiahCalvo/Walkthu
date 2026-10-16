# Native camera handoff

MIT app-owned coordination. No CameraX, ARCore, Google service, permission, image, network, or camera is acquired by this module. Android-only; optional JS loading is inert. The ARCore adapter depends on this native singleton; CameraX must explicitly depend on the same Gradle project before adopting it.

This is software/native lifecycle evidence, not proof that every physical camera is absent, that another app cannot race acquisition, or that a pose is accurate. No JS setter can manufacture a ticket, selected camera, CLOSED callback, or SDK-close confirmation.

## Native capture contract

Activity owns the actual CameraX binding. Call `CameraHandoff.core.acquireCapture(sourceSessionEpoch)` **before** binding. Retain the object ticket; a string is not a ticket. A missing ticket means do not bind. Call `beginCaptureBind(ticket)` immediately BEFORE the actual `bindToLifecycle` call; a false result means do not bind. Then call `bindCapture(ticket, Camera2CameraInfo.cameraId, bindingEpoch)` exactly once for the actual returned camera; do not use requested lens-facing as identity.

Forward actual `CameraState.Type.OPENING`, `OPEN`, or `CLOSING` through `observeCaptureNotClosed(ticket,id,binding,state.name)`. On shutdown obtain the native `requestCaptureClose(ticket)` epoch **before** unbinding. A distinct close observer must survive ordinary live-session teardown and forward actual matching CLOSED using `observeCaptureClosed(ticket,id,binding,closeEpoch)`. Initial pre-open CLOSED, wrong ticket/binding/camera/request, synthetic unmount and JS acknowledgements do not qualify. Before any bind attempt, native `confirmCaptureNeverBound(ticket)` can cancel an async provider/preparation reservation and restore its prior history/proof. It requires the internal attempt marker to remain false, so a thrown/partial bind cannot use this path; every late callback must successfully call `beginCaptureBind` before touching CameraX. The observer must not trigger an old binding to restart after retirement. On timeout/error call `failCaptureClose`; retain unknown ownership. A later genuine matching CLOSED can still prove release. This module does not invent a timeout callback or remove the observer for the producer.

## Media cameras and recovery

The app must call `markUnbrokeredCameraUse()` before **each** camera mount not registered natively (including ExpoCamera). This only tightens admission and synchronously cancels an ARCore reservation; it never certifies release. The app must establish this history ownership before its first media camera mount. Late imports cannot infer old media history.

Foreign history blocks ARCore admission. A later actual CameraX OPEN observed after the latest foreign-use event, followed by its requested matching CLOSED, can recover selected-target ownership. OPENING/CLOSING alone or OPEN before a newer foreign-use event cannot. This is real newer CameraX target ownership and closure, **not ExpoCamera CLOSED**. The next ARCore CameraConfig must select that exact logical ID. If another source mounts again, mark it again before mount; the app coordinator must prevent concurrent mounting and stale async restarts.

A process with no registered camera history may make a fresh reservation. Its proof says `fresh-broker-process-no-registered-camera-history` with `physicalCameraAbsence:null`; it does not require a prior CameraX walkthrough or assert hardware absence. No JS clear-history function exists.

## ARCore contract

Only the ARCore native View reserves. Native `claimPreparation` registers sticky cancellation before constructing Session; allocation remains owned even if cancellation arrives while MAIN is blocked. Actual `Session.cameraConfig.cameraId` binds the reservation; immediately before resume the adapter rechecks object ticket, native session, selected ID, expiry, and cancellation. Sync `cancelReservation` is visible during MAIN-thread resume. A canceled resume cannot become active or start GL; background Session.close must actually return before release. SDK close/pause failures retain unknown ownership.

Reservation admission expires after 30 seconds; expiry never releases pending/allocated resources. Active capture has no timeout-based automatic ownership release. Only one capture or SDK owner, one last native proof, and one last released token are retained; there is no unbounded history map. Tokens use a native process epoch and monotonic ordinal. Clock rollback/exhaustion seals new admission.

`reserve` and `startReserved` are exposed by the ARCore View; the optional TS adapter simply delegates them. The old arbitrary `start(string)` always rejects. Native proof DTOs are not authority until a coordinator validates their exact schema/scopes. The consumer must ACK both existing ARCore channels independently. Hardware accuracy, camera–IMU calibration, physical floors, and walking direction remain unknown.

## Validation scope

The 69 authored JVM checks exercise the actual pure state machine, including fresh provenance, real OPEN/CLOSED recovery, wrong/stale identities, native pending-resume cancellation, constructor/close failure, immutable camera binding, clock rollback, TTL boundaries and exclusive ownership. They are prepared, **not run** in this checkpoint. Real API compilation and narrow TS checks are separately bounded and scheduled; neither implies device or APK execution. The earlier ARCore-only 63 checks/API proof remains historical and does not cover this broker amendment.
