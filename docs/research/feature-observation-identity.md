# Current-frame feature identities for the real JSfeat frontend

The new MIT `FeatureObservationAdapter` consumes the actual pinned
`VisualFeatureTracker` result and produces bounded, causal, current-frame pixel
observations with persistent software feature IDs. This supplies a missing input
contract for a VIO backend. It does not instantiate a VIO estimator, infer camera
calibration, qualify a phone camera, or produce position or walking direction.
The published frontend, native app, phone lab and permanent QR are unchanged.

Implementation: `experiments/visual-features/feature-observations.js`, with its
adjacent declarations and authored tests. Base commit:
`8fdabf1227a4e0652969e560d4499ab8b8df7fac`. This isolated lane changes only those
three files and this document.

## Identity and causality contract

Create one adapter per software tracker instance, with an explicit caller-owned
`streamId`. Call `adapter.accept(tracker.accept(frame))` for **every** result,
including seeded, failed and unknown results. The stream scope is not a hardware
camera/frame identity. A new tracker instance needs a new stream scope and new
adapter; its restarted software ordinal must not silently reuse an old stream.

The adapter matches the previous emitted current `.to` coordinate pair to the
next frontend `.from` pair by exact returned JavaScript numeric identity, treating signed zero as the
same pixel coordinate. It never rounds, searches nearby points or infers motion. Duplicate `.from` or
current `.to` pairs reject the whole packet as ambiguous. A tiny unequal
coordinate creates a new ID. Track-array order does not affect continued IDs.
A transport that quantizes coordinates before this join breaks this contract;
keep the adapter in the same DOM process as the frontend and camera pixels.

The first tracked packet can allocate IDs directly at its **current** time.
Every emitted `(featureId,x,y)` equals that packet's `.to` observation, with its
current provenance and watermark. No older `.from` measurement is backfilled,
no future image is consumed, and no previous pose is revised. The associated
forward/backward pixel error remains a frontend diagnostic, not covariance.

Only the current map of at most 80 coordinate pairs is retained. Lost IDs are
retired, not reused. IDs are positive exact safe integers scoped to `streamId`.
Allocation is atomic: insufficient remaining safe integers rejects all current
observations, latches explicit `feature-id-exhausted`, and retires continuity.
The last safe integer can be emitted exactly; subsequent packets abstain even
if they would only continue existing IDs. Reset does not clear exhaustion or
recycle IDs. There is no wraparound or guessed identity.

`adapter.reset()` retires active IDs while retaining the software ordinal,
clock watermarks, last consumed source envelope and ID counter. Source seeds,
loss/unknown states, duplicate/out-of-order ordinals, omitted input ordinals,
pixel-frame/epoch/transform/geometry changes, changed clock identities, and
receipt gaps greater than 250 ms also sever continuity. A valid tracked packet
after a gap/context change may emit fresh **current** IDs. An exactly 250 ms gap
preserves continuity. A source-reported duplicate native frame is rejected;
distinct reported IDs do not prove fresh hardware acquisition.

These are feature-association lifetime changes, **not VIO world-frame resets**.
A backend decides how loss affects its own state and must report that decision.
Feature IDs are not native frame IDs, landmarks with metric coordinates, a
stationarity indication, or a license to bridge an unobserved interval.

## Source clocks, unknown states and ownership

The adapter copies the current declared provenance: pixel frame and epoch,
image transform, dimensions/format/stride, source-reported native ID, callback
identity/ordinal, and all four raw receipt/presentation/media/capture clock
records. Flat raw primitive clock fields, including exact nanosecond strings,
are retained. Receipt time is used only for monotonicity and the declared gap
check. No source-to-session or camera-to-IMU acquisition mapping is invented.

One numeric watermark per clock slot survives absent/null optional clock
values and malformed tracks/quality. A changed clock identity replaces only
that slot; this bounded policy is not an unbounded history of earlier epochs.
Unchanged clock identity cannot roll back merely because the pixel frame or
transform changed. Optional null values remain unknown. A rejected stale
software ordinal preserves attempted raw provenance without rewinding the last
consumed envelope. Valid clock provenance can be consumed even when its pixel
tracks or quality fail; that does not mean an observation or pose was accepted.

Every returned result and snapshot owns its nested data. Mutating an input,
output or snapshot after acceptance cannot change later identity decisions.
Plain data descriptors are required; accessor, sparse, oversized, ambiguous or
malformed tracks are rejected without invoking their getters. Reflection errors
abstain. These checks are not a JavaScript hostile-code sandbox or a substitute
for transport/resource limits.

The additive schema is `visual-feature-observations-v1`:

| Field | Meaning |
| --- | --- |
| `streamId` | Explicit software tracker-instance scope |
| `state` | `unknown`, `seeded`, or `observed` pixel associations |
| `inputReadAttempt`, `inputState`, `inputReason` | Raw frontend software result identity/status |
| `provenance` | Current attempted declared source envelope, or null if invalid/unavailable |
| `consumedWatermark` | Last monotonic source envelope consumed **by this adapter**, including failed feature packets |
| `observationWatermark` | Current source envelope only when observations are emitted; otherwise null |
| `observations` | Current `{featureId,x,y,forwardBackwardErrorPx,lineage}` records; at most 80 |
| `retiredFeatureIds`, `continuityResetReasons` | Explicit feature lifetime transitions |
| `quality` | Copied frontend counts/ratio, not physical confidence |
| `identityQualification` | `software-exact-pixel-lineage` |
| `acquisitionQualification` | `unknown` |
| `nativeFrameIdentity` | `unknown` or `source-reported-not-hardware-verified` |
| `cameraCalibration`, `cameraImuExtrinsics`, `metricPose`, `walkingHeadingRad` | Always null |
| `walkingState` | Always `unknown` |

`consumedWatermark` is **not** a VIO backend-consumed acknowledgement or proof
that camera pixels reached an estimator. Existing fixed-record IMU transport
must not reinterpret these pixels as IMU measurements. Any future camera/VIO
integration needs its own explicit backend consumption and frame/clock mapping,
while retaining these source observations unchanged. There is no required
customer upload, hardware survey, paid SDK, AI or owner walk in this lane.

## Executed evidence

Node `v24.19.0`, in an isolated checkout without monorepo dependencies:

```sh
node --test experiments/visual-features/feature-observations.test.js
node experiments/visual-features/verify-sources.js
node --check experiments/visual-features/feature-observations.js
node /workspace/Walkthu/node_modules/typescript/bin/tsc --noEmit --strict --module nodenext --moduleResolution nodenext --target ES2022 experiments/visual-features/feature-observations.d.ts
```

All commands exited 0. The first command passed **26/26** tests, no skipped
or cancelled tests, in 2189.14291 ms wall elapsed on this cloud run. This is
an authored correctness check, not mobile latency, end-to-end throughput or
physical accuracy. The declarations were checked with the existing external
TypeScript executable; no package install or app build was performed here.
Parent integration owns the monorepo verification gate.

The tests run the real vendored FAST/Lucas–Kanade frontend on deterministic
160×120 grayscale texture/warps. They cover translated streams, raster rotation,
exposure variation, blank-texture loss/reseed, feature attrition, track-order
changes, packet drops, source epoch/frame/transform changes, clock gap boundaries,
clock rollback across malformed packets and geometry changes, optional clock
absence/null/return, native-ID qualification, exact ID exhaustion, ownership,
malformed data/accessors/reflection, signed-zero duplicate rejection and a
future-image-mutation prefix check.
Targeted adapter rejection probes modify copies of real frontend results; they
are not a substitute for the actual image→frontend→adapter stream tests.

The texture is an authored repeating cell hash; warps use rounded raster sample
coordinates. No real camera, native camera callback, calibrated projection,
scene geometry, IMU synchronization, VIO backend, physical pose, real-world
feature lifetime/error rate, browser/Expo device execution or owner trace was
qualified. Rotation tests verify identity bookkeeping only; they cannot qualify
translation or camera versus walking direction. No images, private recordings,
raw real coordinates, or binaries were added to Git.

The source verifier passed all 10 pinned vendor files and the 85,279-byte
selected bundle. JSfeat commit:
`4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3`. Selected bundle SHA-256:
`a98e8a339fe7b9557efd9ba29a3998ba8c99ca0c24333fc190f0935951ecbb97`.
Existing frontend and vendor license notices remain separate from the original
MIT adapter and authored tests; no existing implementation was edited.

Frozen implementation/evidence SHA-256:

| Input/artifact | SHA-256 |
| --- | --- |
| `feature-observations.js` | `90a3c603238e6496835249c4ffa92280e5c5813f5d92d85aad691b78f26a941b` |
| `feature-observations.d.ts` | `dcacaad07c44823bb3354d1fece2618c5aa3f91b4b56e787118733fb55ac2297` |
| `feature-observations.test.js` | `4fafff3feef0db7cbba8d1659c7d8d17ff24bada52fdb9276773aed9a4ecec56` |
| Unchanged `tracker.js` | `7b474021b23abf4991044565bea8ae9ff1625f807d35eba888a23186385e9be9` |
| Unchanged `tracker.d.ts` | `1ff3c9c78c2a0bf7f96c1d7756374d9c8eb6ea71a4d5550ecad31330727ad42d` |
| External `/tmp/feature-observations-tests-final.log` | `177711a8eeb4a7a59c5c9468e94ddfdf6776a6685642d2f76f5969239cc26434` |

Independent read-only review reproduced a signed-zero ambiguity in the first
snapshot: `-0` and `+0` could bypass mathematical-pixel duplicate rejection.
The final source canonicalizes signed zero only in its identity key and retains
raw current coordinates. Dedicated from/to regressions now reject both duplicate
forms. No image/clock thresholds or frontend source were changed.

The independent final read-only audit verified the frozen implementation and
report hashes and reran all **26 tests**, passing in 4.140 s. Additional authored
from/to signed-zero rejection and input/output snapshot ownership probes passed.
The reviewer found no remaining blocker. External audit artifact:
`/tmp/walkthu-feature-identity-independent-audit.json`, SHA-256
`8a445386c92f7b0da64cdd44cab8f8ce2c79bb5cd5180d1bde6f8c67297447e5`.
The audit performed no browser/device execution, network access, installation,
real-data replay or private-data access. Its reviewed report snapshot SHA-256
was `5564ad09b66edd091346bc81e1675b951812c8731447ec4cc401a24a5e165ce3`;
this paragraph records that result afterward without altering reviewed code.

## Next executable integration

After independent review, import this additive adapter beside the existing DOM
frontend, create a new explicit stream scope per tracker instance, and deliver
all frontend results to it. Feed only emitted current observations into a
separately identified VIO backend input. Preserve backend-consumed acknowledgements
separately from adapter ingestion; test feature loss/overflow without losing
raw camera/IMU provenance. Native acquisition/calibration/extrinsics must remain
unknown until independently provided and verified. No live metric pose should
be authorized by this adapter's `observed` state alone.
