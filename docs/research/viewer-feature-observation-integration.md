# Actual viewer current-feature observation integration

The viewer's opt-in camera consumer now executes the real pipeline:

`video frame → Canvas readback → pinned JSfeat tracker → current-feature identity adapter → existing engine event + local journal`.

This adds current pixel feature IDs and their raw source provenance to the
actual viewer journal, beside the existing pixel-flow diagnostics. It does not
create a visual-inertial estimator, native camera identity, acquisition mapping,
calibration, metric position, floor estimate or walking direction. Camera
availability remains separate from the metric `vio` provider. No image bytes,
device settings or device IDs are added to the journal.

Base: `11a9605e001e55054dcd0bb638326e2b628671ed`, isolated worktree
`/workspace/scratch/indoor-viewer-feature-observations`. Only
`camera-observations.ts`, its adjacent test, and this report change. Tracker,
adapter, vendor, shared engine/schema, viewer shell, native app, transport,
phone lab, QR and release manifests remain unchanged. Original consumer and
fixture logic remain under their adjacent MIT notice; dependency rights remain
separate.

## Runtime contract

`cameraObservation.featureObservations` contains the tested
`visual-feature-observations-v1` result for **every** actual frontend result,
including seeds, unknowns and failures. At most 80 current associations carry
safe integer IDs. The `(streamId, featureId)` pair identifies a software feature
lifetime. IDs are continued only by exact prior-current `.to` → next `.from`
coordinate equality; signed zero denotes the same pixel. The first tracked
packet receives IDs at its current time. No older measurement is backfilled.
Raw `.from`/`.to` pixel flow remains separately available in `features`.

The adapter preserves current raw receipt/presentation/media/capture clocks,
frame/epoch/transform, callback identity and ordinal. Its consumed source
watermark and current observation watermark are journaled without inventing an
acquisition-time mapping. Additional image metadata retains the existing
callback/receipt/prediction/receive timing and exact uniform pixel transform.
Native acquisition, intrinsics and camera/IMU extrinsics stay unknown/null.
See [the adapter's identity and clock contract](feature-observation-identity.md).

`backendConsumedObservationWatermark` and `vioWorldFrameId` are explicitly null.
The adapter's `consumedWatermark` records adapter ingestion only; it does not
acknowledge estimator consumption. A feature ID is not a native frame ID,
metric landmark or VIO coordinate frame. There is no backend in this consumer,
and no qualified pose can be obtained by interpreting its pixel coordinates as
metres or its identity continuity as world-frame continuity.

Each explicit capture start creates a fresh tracker and adapter with a fresh
logical stream scope. Repeated starts during active capture or a pending
permission request do not replace the running/pending scope. Stop invalidates
the wrapper start generation, resets and releases its adapter/tracker session,
and relies on the existing source's disposal guards to reject old frame
callbacks. A permission promise resolving after stop cannot revive that scope.
A synchronous journal/UI consumer can stop capture while receiving a frame;
the old session's subsequent UI feature callback is suppressed.

A nonavailable camera-source status immediately resets the tracker and retires
adapter continuity, even if no image reached the frontend. That includes hidden,
muted, duplicate presentation, failed and stopped source states. The status event
journals `featureContinuity: {streamId, retiredFeatureIds, reason}`. This prevents
bridging a missing image solely because the frontend software read ordinal did
not advance. Reseeding within one active source session retains its logical
stream, while IDs never recycle; an explicit restart allocates a new stream.
These lifetime transitions do not reset or manufacture a VIO world frame.

Existing raw feature `unknown` results still reach both the adapter and journal.
Camera source availability cannot overwrite frontend failure, enable `vio`,
create a provider pose, alter a user fix, or relocate annotations/browsed pages.
The existing Pause/readonly/unmount release path and UI controls are unchanged.

All observation records use the existing bounded `IndoorSessionJournal`.
The default 8 MiB/30,000-event limits still apply, including the added ID and
clock metadata. There is no full-walk retention promise: eviction, record-size
limits and serialization failure remain explicit gaps. No upload or persistent
backend storage was added.

## Executed checks and evidence limits

The consumer tests use authored 160×120 RGBA cell-hash textures, integer pixel
translations and blank-texture loss through the **actual** camera-frame source,
JSfeat frontend, identity adapter, tracking engine and journal. Only browser
hardware/environment interfaces are authored fakes. Identity assertions compare
current observations to the real frontend's current `.to` results and prior IDs
to exact previous-current coordinates; raw images never leave the source.

The focused set also runs the existing capture-boundary suite and React panel
compatibility tests. Panel tests mock their media provider; the real consumer
integration tests do not mock the frontend or adapter. This is executable cloud
integration evidence, not physical iPhone/Android/Surface testing, camera
permission verification, VIO performance, real feature error rate, metric
accuracy or walking-heading qualification. The 26 adapter tests separately run
real pinned JSfeat authored translation/rotation/exposure/loss streams and
causality, ambiguity, overflow, malformed-input and clock controls.

Reproduction commands (reuse already installed dependencies; no install):

```sh
# From apps/web in the isolated worktree:
node /workspace/Walkthu/node_modules/vitest/vitest.mjs run src/components/viewer/indoor-tracking/camera-observations.test.ts src/components/viewer/indoor-tracking/browser-camera-frames.test.ts src/components/viewer/indoor-tracking/indoor-tracking-panel.test.tsx --maxWorkers=2
node /workspace/Walkthu/node_modules/eslint/bin/eslint.js src/components/viewer/indoor-tracking/camera-observations.ts src/components/viewer/indoor-tracking/camera-observations.test.ts
node /workspace/Walkthu/node_modules/typescript/bin/tsc --noEmit --incremental false

# From the isolated repository root:
node --test experiments/visual-features/feature-observations.test.js
node experiments/visual-features/verify-sources.js
git diff --check
```

Actual final results, Node `v24.19.0` and TypeScript `5.9.3`:

| Check | Actual result |
| --- | --- |
| Actual consumer/capture/Panel suites | **40/40 tests**, 3 files, exit 0; 4.81 s total, 2.71 s tests |
| Real-JSfeat identity-adapter controls | **26/26 tests**, no skipped/cancelled tests, exit 0; 3298.341829 ms reported wall duration |
| Strict full web TypeScript check | Exit 0, empty diagnostic log |
| Focused lint on both changed TS files | Exit 0, empty diagnostic log |
| Pinned JSfeat source verification | All 10 files and 85,279-byte bundle verified, exit 0 |
| Changed-file diff check | Exit 0 |

The consumer adds eight integration tests (13 total consumer cases), covering
current-only ID lineage/provenance, hidden loss/reseed, rejected presentation
frames, actual blank-texture failure, fresh scope on restart and ignored old
callbacks, cancelled pending starts, synchronous consumer-stop UI suppression,
and bounded journal eviction. The last test uses a 6-event/64 KiB local budget,
asserting explicit evictions, retained current observations and zero serialization
or oversized-record failures. Test durations are cloud wall elapsed, not mobile
CPU cost or full camera/VIO latency.

An initial strict check found a typed-array annotation mismatch in the new
fixture; its explicit `Uint8ClampedArray` annotation was corrected. Unchanged
PostgreSQL tests initially could not resolve PGlite in this isolated checkout;
linking the already-installed nested package resolved those diagnostics. No
package install, dependency manifest or source/configuration change was needed.
The final strict check passed. A mistaken relative config path in an earlier
focused invocation failed before tests ran; the successful command above runs
from the actual `apps/web` directory with its normal config/setup.

No new browser scenario, app build or physical-device test was executed in this
lane. The parent owns the full application gate on its stable snapshot. This
isolated change does not claim the prior browser screenshots/journals were
regenerated for the new feature schema. No Next configuration or environment
file was edited, no server was published and no paid tool/service was used.

Independent read-only review reran the exact focused app-directory command:
**40/40 tests passed**, 6.20 s total/3.44 s tests. It verified the frozen code/test
hashes, lifecycle guards, raw journal ownership/bounds, null backend/world-frame
acknowledgements and physical uncertainty, and found no blocking source defect.
The review did not access a browser/device, real recording, network or private
data. Its external audit is `/tmp/walkthu-viewer-feature-independent-audit.json`.

Final source and external aggregate evidence SHA-256:

| Artifact | SHA-256 |
| --- | --- |
| Changed `camera-observations.ts` | `b5797eed2aac2de366e7ce929ea9a345238264e827c4670df486dca17bcac9fc` |
| Changed `camera-observations.test.ts` | `a09359b46c0fd07f0f7ff70167af327257084b954b3b1f9f2f1733313a6b64b0` |
| Unchanged identity adapter | `90a3c603238e6496835249c4ffa92280e5c5813f5d92d85aad691b78f26a941b` |
| Unchanged frontend | `7b474021b23abf4991044565bea8ae9ff1625f807d35eba888a23186385e9be9` |
| Pinned selected JSfeat bundle | `a98e8a339fe7b9557efd9ba29a3998ba8c99ca0c24333fc190f0935951ecbb97` |
| `/tmp/viewer-feature-observations-focused.log` | `121fe0b50e8bba5811ff20dda500189eacc41e688567850bc46ca9b3b74e44e5` |
| `/tmp/viewer-feature-observations-adapter.log` | `681734bb5e17d37848674d24a59730f1313b2bf0edfbca4f2e0a557a82b2c7f8` |
| Final strict types and focused lint logs (both empty) | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| Preserved pre-link strict diagnostics log | `7df6e21c3cfdd71c0e5dbb13a4950f7871a5e4bc8888e5f68b4d69228ecd1b59` |

Exact authored input generation and stream schedules are frozen in the test
source hash above. The source fixtures contain no real imagery, trace or
coordinate rows. External logs are ephemeral; this table and the executable
checks preserve their aggregate outcomes and reproduction inputs in Git.

## Next executable integration

Pass only current emitted feature observations into a separately identified
visual-inertial backend, together with explicit source-clock/frame provenance
and calibrated camera/IMU input if independently supplied. Keep its actual
consumption acknowledgement and world-frame identity separate from this
adapter's ingestion. Preserve null/unknown states when acquisition or
calibration is unavailable. Test backend loss and late acknowledgements through
the existing actual viewer consumer before considering any position-provider
integration. This checkpoint needs no new owner walk, paid service, customer
upload or phone publication.
