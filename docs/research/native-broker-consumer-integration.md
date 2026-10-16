# Typed native camera broker consumer integration

Source-only checkpoint from root2081980, which includes both prior tested consumer
lanes and Tracking's native broker2d7534a. Seven owned mobile files now integrate
the actual typed factory rather than requiring every app caller to manufacture an
adapter. Changed tests/typecheck are UNRUN while other authorized CPU work runs.
Earlier56 and29 passes remain historical source snapshots, not this delta's proof.
No CaptureScreen, native module, manifest/config, dependency/lock, lab/QR, upload,
customer document or source data changed.

ArcoreIndoorSession defaults to the real optional getOptionalArcoreNativeHandoff
factory. Its reservation/proof types now come from the real native broker DTO,
while the coordinator still validates/copies bounded fields and exact scope/camera.
Factory absence/throw remains unavailable; there is no legacy start(string) fallback.
Only actual view reserve and startReserved(id) are used. Queued native cancellation
returns closing/unknown and is displayed as waiting for camera release; it is never
promoted to an actual close. Owner-tagged handoff state updates cause real UI
rerenders without a late retired coordinator overwriting the current owner.

`locationAuthority="external-viewer"` creates NO local IndoorTrackingEngine and
suppresses every plan-asset/fix/local-location/progress action even if plan props
are accidentally supplied. It shows only camera readiness/conditional SDK signal;
it cannot contradict the actual web viewer's current estimate with a separate
"position unavailable" label. Native conditional provider events and immutable raw
diagnostics still flow through onEvent, with original source clocks/frame/unknown
physical accuracy retained. The real web engine/plan/physical fixes remain the
external host's responsibility. Owner-tagged snapshots avoid old local presentation
crossing a scope/policy change. Local-plan mode preserves the prior explicit-fix
path; SDK-plane projection math/time/hold policy remains unchanged.

Actual CameraX capture must register its implementation/history before mounting.
The controller therefore has a synchronous beforeNativeCameraMount gate AFTER
permission and BEFORE active/view rendering, followed by ownership revalidation.
A native participant declaration, recorded unbrokered history, unknown capability,
and failed registration stay distinct immutable diagnostics. Stop never asserts
native release. A failed native history call prevents mounting; canceled/reentrant
owners cannot resurrect. New actual CameraX participants must NOT be incorrectly
marked unbrokered, because their real native OPEN/requested-CLOSED callbacks own
that proof. Older unregistered capture must tighten native broker history before
mount; no JS path clears or manufactures CLOSED evidence.

The source caller awaits Activity's separate typed synchronous
`prepareIndoorCaptureHandoff()` export. Its agreed return values are:

- `native-participant`: exact native cameraHandoffProtocol identity is present;
  this is implementation identity, NOT closure/absence proof.
- `unbrokered-history-recorded`: older capture explicitly invoked the matching
  native broker's history-tightening call before mount.
- `unavailable`: broker/capability is absent, so no release proof exists.

A matching broker protocol with missing/failing history-mark operation must throw,
and the controller then refuses mounting. Namespace presence checking preserves
older JS/test-module exports as unknown; production integration must include the
new producer helper. This helper is NOT present in2081980 and its producer snapshot
is currently immutable under its owner's active check. No modified native code or
helper stub is installed here, and no passing typecheck is claimed before that
dependency is actually integrated.

Authored changed controls add: real typed factory invocation/opaque reservation
ID/queued-close state; broken native capability; actual external-source-only UI
with real conditional normalization; synchronous native-history-before-view order;
registration failure refusal; canceled/reentrant permission owners. Existing
clock/aux/normalizer and coordinator controls remain intact. The declarations now
contain43 controller,5 metadata component and9 ARCore component cases; the15
normalizer/8handoff/12CaptureScreen cases are unchanged. Only meaningful affected
checks should run after the producer export is integrated under a new bounded CPU
lease. No native/hardware camera-release, ARCore runtime or physical accuracy
qualification follows from software hosts.
