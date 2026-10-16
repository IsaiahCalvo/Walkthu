# Original auxiliary integration proposal (historical source checkpoint)

This original proposal has now been implemented in the owned source paths. See integration-results.md for actual checks and remaining platform limits. The original discovery and boundaries follow.

The implementation lives in `experiments/native-auxiliary-adapter`. Only new
experiment/research files are changed. Tests/types are NOT RUN pending the current
resource schedule. This proposal supplies a reusable typed boundary; it does not
claim end-to-end viewer delivery today.

The native Kotlin producer and the actual JS controller already support a separate
bounded auxiliary batch and ACK. `OriginalFlowIndoorSession` currently installs only
`processFrame`, `processImu`, and `reset`, so no auxiliary processor receives that
batch. `PhoneLabAdapter` expects recording-specific events and numeric seconds,
whereas these events carry exact decimal native nanoseconds. Recasting a batch as
PhoneLab input would lose source identity or timing semantics.

A second boundary is deliberate: `NativeViewerHostBridge.publish` and the web
`NativeSourceEvent` parser accept only provider-pose and VIO status. Delivery uses a
one-use pose pull grant; VIO loss retires it. Feeding pressure/magnetic through that
method either drops them or, with naive widening, disturbs pose grants/loss handling.

A later narrow integration should make these changes together:

1. Add a JS-only independently owned auxiliary status/callback boundary in
   `IndoorCaptureSession`. Convey the current admitted controller generation/native
   epoch and a receipt in the consumer's actual session-ms basis. Do not take the
   trusted current epoch from `batch.sessionEpoch`. Current primitive-only
   `onDiagnostics` does not expose a sufficient owner/clock-read contract.
2. Each live OriginalFlow run creates one adapter after that admission and calls its
   processor port from `processAuxiliary`. On unmount, reset, scope replacement or
   retirement, close it with that exact run owner. Preserve the current camera and
   IMU methods/ACKs. Optional sink failure closes this sidechannel only. The caller
   must supply an actual clock bracket if available; it must not recast global
   performance time as viewer-relative time or invent a rate bound.
3. Define a **separate** native-to-viewer auxiliary journal envelope and bounded
   receiver. Bind owner, current viewer request, walkthrough/session, native epoch,
   registration epoch, batch token and sequence; deny read-only/foreign/late owners.
   Cap each batch at 32 observations and its serialized bytes, use independent
   bounded backpressure/drop reporting, and handle disposal without touching the
   VIO pull grant or loss state. Wire this envelope through a dedicated callback,
   not `onEvent`/`NativeSourceEvent` v1.
4. In the owning live viewer, append immutable raw observations and the generated
   core pressure events. Magnetic vectors remain journal data with unknown heading.
   Preserve failed/unknown mapping and reported loss fields. A synchronous append
   may establish in-memory ownership; archive completion is a separate result and
   must not be inferred from native ACK.

No native API change, AAR acquisition, permission expansion, Kotlin rebuild, new
physical axes, or production provider eligibility relaxation is required. End-to-end
wiring still needs actual owner/receiver lifecycle tests before adoption. Real phone
availability, cadence, accuracy and pressure-to-height behavior remain unmeasured.
