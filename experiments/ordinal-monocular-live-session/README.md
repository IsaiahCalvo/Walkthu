# Local ordinal camera-gauge session

Current19 live-owner controls ACTUALLY PASS with10 live-plan composition controls,29/29, tool0/full Bash10.06s. See ../ordinal-monocular-plan-session/checks/live-composition/results/green-v1. Earlier45 proof covers previous live16 plus unchanged producer29, not these new source bytes.

The initial 16 authored controls plus 29 producer controls passed in the preserved
actual45 proof. A later source audit found owner mutation during input parsing
was not rechecked. The current implementation adds owner revalidation after
parsing, immediately before/after the frame consumer, around tracker acceptance,
and before/after event delivery. Three new controls cover raw/nested descriptor
mutation, composable frame-consumer mutation and actual gauge-event mutation.
All current19 controls subsequently passed in the new29 batch above. The old
actual45 proof remains historical evidence for its previous adapter source. The imported
initializer/PnP/streaming-map algorithms retain their separate actual authored
and reference proofs; those proofs do not qualify a phone.

`createOrdinalMonocularLiveSession({owner, source, model, onEvent})` privately
creates the genuine `createStreamingCameraTracker`. Feed the exact current owner
token with `session.deliver(localRead, currentOwner)`. This method returns
`undefined`, matching the existing synchronous optional `onLocalFeatures` sink.
Close this captured session at owner/navigation/camera teardown. A replacement
must receive a new token and new session, and cannot restart this one's map.

`createLiveFeatureFramePort({owner,source,model,onFrame,onRetired})` is the
composition seam for a separate plan-session owner. Its callback receives an
immutable ordinal frame, not a verified seed or pose; the consumer's genuine
tracker must still accept the frame itself. It creates no map and accepts no
caller poses. Do not run this default session and a second map owner for the same
plan request; compose the frame port with the root-owned plan-session instead.

Owner fields are exactly `ownerId`, `walkthroughId`, `navigationNonce`, `requestId`,
`webSessionId`, `ownerEpoch`. Both exact object identity and its original copied
fields are checked at every event. Source fields are exactly `epoch`,
`imageFrameId`, `pixelTransformId`, `processingImplementationSha256`. These are
independently captured at producer construction. The processing SHA names the
explicit source declaration; it does not attest acquired camera data.

The admitted input is the current `walkthu-go-local-feature-read/v1` DTO at
160×120, with pixel transform
`normalized-texture-uv:160x120:readPixels-bottom-up-to-top-down`. Every read is
required from ordinal zero onward, including empty/seeded/unknown. Actual feature
IDs, including zero, are copied without renaming. The stronger selected lineage
contract is explicitly `monotonic-mint/v1`. Request sequence is locally assigned
delivery order, not a native camera ordinal or raw request identity. The original
source read ordinal and exact receipt bracket remain unchanged. Native frame,
source-camera ordinal and capture clock/timestamp remain null.

The independently declared model must be the original
`walkthu-declared-ordinal-camera-model/v1`: developer-declared pinhole K, zero
unmeasured distortion, software x-right/y-down/z-forward, physical camera axes
unknown. It must match the actual 160×120 output dimensions. No model is inferred
from feature geometry or arbitrary field-of-view defaults. No provided-TUMVI
model or calibrated-native model is silently accepted by this live branch.

Events use `walkthu-local-ordinal-camera-gauge-session/v1`, with an immutable
copied owner, monotonic event sequence and one of `status`, `camera-gauge`, or
`withdrawn`. Only a later current successful PnP can produce camera-gauge. Its
world identifies the actual internal seed, source epoch, model, pixel transform
and processing declaration; pose scale remains unit-baseline camera gauge.
Snapshots never repeat a pose or current source. Loss, source/owner conflict,
reentry, a throwing/async consumer and explicit close permanently retire the
session and attempt one withdrawal. There is no queue, timer, upload, archive,
metric conversion, floor registration, heading conversion or external seed API.

## Exact current product seams

* `experiments/iphone-motion-check/camera-observations/pipeline.js` creates the
  actual producer epoch and delivers the immutable local DTO before summaries.
  `NativeCameraObservationPanel.js` captures the pipeline instance, suppressing
  stale callbacks after replacement. Its optional sink is not currently mounted
  as odometry by an App default.
* That producer currently keeps its newly minted epoch inside the pipeline. A
  product mount needs a narrow producer-scope handoff at construction (actual
  epoch, image-frame ID and pixel-transform ID), or a separately reviewed
  owner-bound first-read scope contract. This module requires the former and
  does not infer independent scope from arbitrary packets.
* The Go summary explicitly reports source aspect, mirror and physical axes as
  unknown. There is no current free-Expo-Go factory intrinsics extraction here.
  Live gauge can therefore be conditional on an explicit developer model; it
  cannot yet be labelled physically calibrated or robust live tracking. The
  original 160×120 public replay produced fewer than the unchanged 24 minimum
  features; source integration does not remove that empirical limitation.
* `NativeViewerHostBridge.ts` and web `native-provider-protocol.ts` carry the
  existing `provider-pose` format with `xM`, `yM`, optional `upM`. The
  `IndoorTrackingPanel` passes it to plan/physical-level registration and motion
  display. This adapter deliberately emits no such packet. Camera world Z is
  not gravity up, and camera yaw is not walking heading. A future explicit gauge
  transport/view is required; the separate root-owned plan-session will own any
  genuine position-fix/plane registration and loss withdrawal.

Next actual integration is a captured producer-scope handoff plus a root-owned
session mount and separate gauge event transport/consumer. It requires reviewed
app ownership, authored control execution and a real live image run. None is
enabled by this source artifact. Existing product defaults/protocols are intact.

The planned tests include a real internal analytic seed and later PnP, exact
read/owner/source/model/clock failures, ID-zero and resurrection checks, genuine
lost-map withdrawal, snapshots, reentry and async consumer refusal. All scenes
are authored. No raw/public images, GT, native ELF, SDK or actual phone is read.
Thrown caller values are also untrusted: diagnostic extraction accepts only an
own data-string message in a protected block, never reads a message accessor,
and cannot prevent permanent retirement when the thrown value is a Proxy.
Owner changes in user-controlled descriptor reads suppress frame delivery. A
consumer that changes the owner during a valid current event triggers one
withdrawal after that callback returns and cannot authorize later output.
