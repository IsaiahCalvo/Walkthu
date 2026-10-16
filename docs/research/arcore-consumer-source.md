# Optional ARCore consumer: source checkpoint, not a running mobile tracking feature

Six new MIT mobile files implement a bounded native camera-handoff coordinator,
a current-frame ARCore adapter, and an actual React Native consumer of the real
optional ARCore view and shared IndoorTrackingEngine. No existing CaptureScreen,
capture controller/session, native producer, shared math, dependency, manifest,
lab, QR, or production source changed. This is not mounted in the app yet.

**All 29 authored cases, mobile types, lint and device/browser checks are NOT RUN.**
The current native API build owns CPU. The exact source inputs and six read-only
primary code references are pinned in `arcore-consumer-source/source-freeze.json`.
This checkpoint does not borrow earlier controller, module or browser passes.

The coordinator has no implementation of its versioned native broker port yet.
It cannot turn caller tokens, view unmount, `unbind`, or CameraManager availability
into a CLOSED acknowledgement. The agreed nativeProof union separately preserves
actual CameraX CLOSED, actual ARCore session close, or the explicitly weaker fresh
broker-process/no-REGISTERED-history case (physicalCameraAbsence:null). Fresh is
not evidence that no foreign/unbrokered camera exists. Existing media/native use
must be reported to the native broker before app integration; a caller cannot
retroactively erase that history. It never calls the present `view.start(string)`.
The future native broker must enforce its registered camera history, seal actual
close proof with source session/binding/camera when required, reserve a particular
camera, and recheck the selected
ARCore CameraConfig.cameraId before resume. Release must irrevocably retire a
pending start before confirming actual close. JavaScript validates/copies the
shape and owner/request match; that is not authentication or a native proof.
No broker means start is disabled/unknown. Cancellation settles the JS caller
but blocks a new reservation until old unpreemptible native work settles.
Native queued close remains closing/unknown. A failed start is not rewritten as
successful tracking merely because cleanup succeeded. The bounded coordinator
retains one attempt/reservation; counters fail at the JS safe integer boundary.

The adapter validates/copies all three same-frame transforms, exact signed-Long
nonnegative timestamp/counter strings, source scope and original admission and
hardware flags. It independently checks composition within a declared 1e-4
native-float round-trip engineering tolerance, quaternion norm within 1e-3, and
the source's <=8m engineering range. These are integrity bounds, not accuracy.
It retains raw source and Android camera timestamps, raw elapsedRealtime receipt,
source pose-time meaning/unknown offset, frame/axis units, raw SDK-plane summary,
current conditional normal, source counter losses, nativeBuildIdentity:null,
estimatorAdmission:false and physicalUp/accuracy/clockMapping:null. It does not
copy arbitrary payloads, pixels or device identifiers. Selected raw diagnostics
remain distinct from derived events and backend consumption stays null.

A default-off consumer policy permits an explicitly named **conditional**
projection only with this frame's complete SDK upward-plane evidence: <=32
visited/<=8 planes, tracked upward classification, unit normals and <=1-degree
agreement. It never substitutes ARCore world Y for gravity. The first admitted
normal defines an engineering planar basis in the reference anchor axes;
later normals must agree within 1 degree. An explicitly valid EMPTY updated-plane
set can reuse that same-reference basis for at most 500ms on BOTH raw source
elapsed time and host receipt time. ARCore getUpdatedTrackables omits unchanged
planes; this is an opt-in engineering freshness assumption, not current gravity
evidence. Its exact last-up source/receipt and 500ms cap are in projectionEvidence.
Malformed/incomplete/disagreeing evidence cannot extend the hold. Missing/expired
evidence, source nonincrease, >250ms source gap, changed up basis, reference reset
or stop retires continuity;
a fresh accepted basis has a new logical frame. This frame is not a native world
revision. The 250ms gap is a predeclared engineering admission limit, not an
acquisition-latency guarantee. No future frame backfills an earlier estimate.

Derived engine events opt into conditional **receipt-only** timing. The host
performance clock gives freshness of delivery, not acquisition age. Raw source
nanoseconds are never rounded/mapped into session time. Raw physical up/height/floor, heading, calibrated error and native build remain
unknown. Derived upM is dot(relative translation, conditional SDK-plane basis up),
under precisely the same opt-in assumption as derived X/Y. It is a coordinate,
not measured physical height or calibrated gravity. This lets the unchanged
engine require two real fixes and conditional vertical continuity; a 1.5m
conditional vertical excursion invokes its existing floor-reconfirmation gate. A null-order lifecycle
loss invalidates the actual shared engine pose even for repeated source time;
authored tests exercise that real engine path, two explicit real-page fixes
followed by a conditional page estimate, and vertical-excursion removal. Earlier
source-only null upM could not satisfy the engine registration requirement; that
source defect and its correction are preserved in Git, not claimed as a pass. Host-clock rollback returns
failed and requires a fresh host engine/clock epoch; it does not fabricate a
larger receipt timestamp. No physical or runtime qualification is claimed.

The panel exposes short friendly status/action copy; exact protocol reasons remain
in diagnostics rather than phone UI. The new component has real user
consent/camera permission/service preparation,
separate receipt ACKs for pose/status, scope/app-state/Android-back retirement,
and no automatic restart. Native status ACK exists from initial mount. A real
plan host must provide document ID, current asset ID, zero-based page index,
unrotated source dimensions and an independently selected physical level. Only
an explicit matching host map tap emits confirm-location. Browsing emits only
asset revision state; equipment nodes and default_floor_id are never physical
fixes. Six authored component cases use honest RN/native mocks for software
composition, not hardware/service/lifecycle proof. The new leaf is not another
usable screen claim: native broker and a real plan host are still required.

## Concrete next integration

Tracking owns the later pure native broker/ARCore selected-camera guard; Activity
owns a later actual CameraX CLOSED observer after its current immutable API
compile. ExpoCamera's public view API exposes no CLOSED acknowledgement. Its
handoff must remain unknown unless a real native close integration is added;
a point-in-time availability callback alone cannot prove race-free ownership.

Mobile currently caches walkthroughs plus the lowest storage floor ID, not
uploaded plan assets or per-page source geometry. The existing floorplans folder
and manifest writer do not download plans. Shared Floor/FloorAsset types expose
activeAssetId/storagePath/width/height but those are not a mobile plan catalog.
An actual minimal host can use the already-installed react-native-pdf and real
authorized plan download into the scoped local floorplans directory. It needs
an explicit plan selection/current asset binding and a physical-level selection,
not an invented page ID or use of a storage floor ID as the present level.
No customer data was fetched for this investigation.

The installed Android PDF implementation emits `MotionEvent.getX/getY` in view
coordinates, and loadComplete emits **first page** dimensions. Therefore raw tap
x/y divided by source PDF width/height is not correct. A defensible first host
can display a single known page at fixed fit-both/no zoom/no scroll, calculate
the actual centered page rectangle from source dimensions/layout, reject taps
outside it, and convert that rectangle into fractional source coordinates.
First-page-only dimensions cannot authorize arbitrary later heterogeneous pages;
per-page source geometry is required before extending that path. Implement the
mapping with authored landscape/portrait/letterbox/rotation controls before
mounting the consumer; do not use the document's first-page aspect everywhere.

For an actual free Android APK, source API compilation and JS Metro/Hermes proof
are separate prerequisites. After the native broker/host contract is implemented,
prepare an isolated external Expo prebuild (no production manifest changes), use
the already acquired JDK/SDK and exact existing dependency closure to assemble
an unsigned/debug APK under a separately frozen bounded Gradle plan, and record
module registration/manifest/RN and original Expo dependencies. No EAS, Expo
login, subscription, phone install or paid build is required to attempt that.
APK build would still not establish on-device camera/service/physical accuracy.

## Actual focused result onb5ec17b

The separately authorized90s phase now actually passes all29 tests across3 real
test files (15normalizer+8handoff+6actualcomponent using authored native/RN hosts),
and full mobile types. The normalizer controls use the unchanged real shared
engine to register two explicit real-page fixes, project later conditional
movement, remove the estimate on loss, and demand floor reconfirmation after a
conditional vertical excursion. The current/held-plane test proves the declared
500ms engineering bound and fresh-evidence-only recovery. These are authored
software controls, not a phone, ARCore service or physical measurement.

Tests exit0 in9.921970s; full mobile types exit0 in19.481052s. Execution29.431851s,
cleanup0.172125s, whole29.729920s/90.18 actual local/runtime source and4 tool hashes
are unchanged before/after; original/final owned process inventories are empty.
No runtime followed this pass. The historical source-only/unrun text above is
preserved as the pre-execution checkpoint, not the current execution result.

Actual external attempt139eb248-e1c4-4c20-9e65-60dc8d383a26, receipt SHA256
e818724dc32d4594524608bc96f380f2a3a790d8411e382b907775bd5d31cebd.
Original small receipt/logs/runner/aggregate/frozen inputs and a noncircular
publication inventory are in `arcore-consumer-focused/passed/`. Historical
read-only native/PDF source references in the initial inventory describe the
bytes inspected then; the native producer is developed independently. The
actual focused phase pins the local imported native TypeScript contract and
actual resolved shared engine separately. It does not compile native code or
borrow another agent's API result as execution of the broker/hardware.

The app remains unmounted pending real native broker/factory integration. No
physical camera-release/absence proof, native bridge delivery, ARCore runtime,
actual SDK-plane accuracy, source clock mapping, on-phone page estimate or
customer-document behavior is qualified by this result. Root's separate actual
web-viewer host can own PDF identities/geometry/physical fixes while receiving
only this source's conditional events with original raw diagnostics retained.
