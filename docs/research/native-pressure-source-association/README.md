Current source supports a conditional native-source-relative pressure cue, but
does not yet support filling the existing core pressureHint. No app/source change
or execution is part of this review. Input app snapshot is1466e7134ff53c8e6f7a78b5ac980eedc3a23547.

Pressure SensorEvent.timestamp uses the elapsedRealtimeNanos API timebase. AOSP
SensorEvent.java:832–838 states this for sensor events, including pressure.
CameraMetadata.java:1604–1618 says Camera2 REALTIME timestamps use that same base;
UNKNOWN:1586–1602 explicitly cannot be accurately compared to other subsystems.
These primary sources establish an API time family, not measured acquisition
error, synchronization accuracy or a browser clock mapping. Matching decimal
values or epoch strings without the REALTIME evidence are insufficient.

The actual IndoorCaptureView copies event.timestamp, callback elapsedRealtimeNs,
current sensor registration/ordinal and native session for pressure:529–578.
It binds the actual Camera2 timestamp-source enum:287–294 and emits ImageInfo
source/receipt clocks:461–462. The shared capture qualifier independently requires
the reported REALTIME value and actual characteristic1 to derive the API family:
android-capture-qualification.ts:280–289. The new OriginalFlow web validator also
requires the current camera source epoch, timestampSource REALTIME, raw target,
capture/profile and actual consumed source watermark:original-flow decoder48–89.
UNKNOWN camera timestamps retain pressure measurements but cannot support this
camera/pressure association. ARCore clocks/sessions are not admitted by analogy.

The auxiliary adapter validates the current native registration, monotonic exact
source ns and timestamp<=native callback receipt. It preserves hPa→Pa conversion,
raw values and ordinals:adapter.ts:128–150. Mobile native-auxiliary-source.ts:13–29
scopes the stream to the actual controller/generation/native epoch. The WebView
bridge revalidates the owned batch. Web native-auxiliary-decoder.ts:41–52 verifies
the same owner/epoch and explicitly keeps web mapping null. That is correct.

The concrete integration gap is at the explicit fix. IndoorTrackingPanel.confirm
uses a real page hit and emits confirm-location, but its envelope is browser
receipt time. Engine.ts:224–237 stores that fix and creates provider ties without
retaining the native source event ID/capture/target used for each tie. Native
provider envelope metadata stays in the journal; the engine's envelopeCopy and
poseCopy intentionally retain only their core fields. The core baseline requires
mapped acquisition time at engine.ts:227–228; pressureHeight repeats that gate:
164–173. Current null pressureHint is therefore truthful. A current page binding,
level selection, annotation or a pressure packet alone cannot fill this gap.

A minimal future integration can add one bounded association helper, attached
only to an actually accepted confirm-location and the exact eligible native pose
used for that fix. Record fixEventId, providerPoseEventId/provider key, native
session/request owner, capture ID, camera source target, REALTIME evidence,
camera/profile/world epochs, pressure event/registration/ordinal and exact raw
pressure timestamp. Prefer an engine-returned tie/source-event identity over
guessing the newest journal record. If no eligible source tie exists, return
unknown and leave the saved manual fix valid.

The helper can choose the newest already received pressure sample at or before
that pose target, with an explicit source-age bound (the existing core3s maximum
is a possible prospective policy, not observed cadence or a measured sensor
delay). Compare BigInt ns differences only within the proven same API clock and
native epoch. Require pressure web receipt before the fix, preserve the actual
native callback receipt separately, and never borrow a future pressure sample.
A bounded history is needed because the newest delivered sample may be newer
than the pose target. Overflow/missing past support means unknown; do not widen
the window to obtain a cue. Backend consumed IMU ns establishes pose availability,
not the pressure reference's target time.

Later cues require the same pressure registration, current native owner and
source/profile/world identity plus fresh eligible camera/pose support. Pressure
must again be at or before that support target inside the fixed source-age bound.
Stop, pause, loss, read-only, navigation owner change, native restart, clock
rollback, camera/profile/world change or missing support clears the association;
another explicit fix is needed. Same-page scroll, browsing and page-link mode
do not create or renew it. Keep independent web receipt freshness as an
engineering availability gate, with acquisition-to-tap age/error still unknown.

This establishes relative pressure at the source pose associated with a fix,
not a proven pressure sample acquired at the tap's physical instant. No native→web
offset/rate/error mapping follows. The existing native clock-read bracket also
has rate:null; it cannot manufacture such a mapping. A stricter physical tap-time
association would additionally need a validated cross-clock interval/rate bound
or an explicitly labelled actual native read associated with that fix; neither
is currently carried by the confirm-location event.

Keep the standard-atmosphere formula explicitly a weather-sensitive relative
pressure cue, not measured height, physical floor or walking/facing heading.
The existing mapped-pressure branch can set floorLost at1.5m; directly enabling
that branch would change physical registration behavior. An initial source-relative
cue should remain advisory and separate unless that conservative uncertainty
effect is independently intended and tested. Never select a floor or revive a
pose/registration from pressure. Physical level confirmation remains the user's
explicit location action, independent of the browsed sheet.

Required future controls are concrete: REALTIME/current source succeeds; UNKNOWN,
foreign native epoch, future-only pressure, stale source support, lost pairing evidence,
missing fix tie and rollback abstain; same-native-epoch backend-world change
clears the baseline; a manual fix without a provider source creates no baseline;
page browsing creates none. No such control or runtime was executed in this review.
Retain loss counters, but do not require zero historical loss for a scalar cue:
two actual bounded, current endpoint samples need no inferred continuous cadence.
