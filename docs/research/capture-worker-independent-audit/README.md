# Independent offscreen geometry bridge audit

Source-only review of the first generated worker found a real freshness defect:
`host-bridge.mjs` defined currentness using `now() - flight.enqueuedMs`. The
producer's original readback receipt precedes frontend processing and enqueue.
A source read already several seconds old could therefore receive a fresh
1000ms display deadline from a quick worker response. The actual transform,
source/model/frame checks do not establish temporal freshness.

The proposed fix preserves the original raw receipt and distinguishes original
same-parent-realm receipt age from queue age and worker processing-only timing.
Native acquisition remains unknown. A negative/expired receipt cannot authorize
current display; expiry includes prequeue frontend time. The implementation
owner accepted this finding and is preparing genuine actual-PnP controls.
The disjoint `stale-receipt.test.mjs` is an independent regression, currently
**UNRUN**; source review is not an actual RED/GREEN result.

Other inspected boundaries are sound in this source review: held immutable
producer scope; exact read/model/owner/estimator-source joins; newest queued
ordinal and bounded FIFO/one flight; explicit overflow/ack timeout; known retired
generation rejection; finite mutually consistent arbitrary-gauge transforms;
pose withdrawal on new reads and suspension; graceful lazy native require; and
an actual main wrapper that imports the host bridge/model, not the estimator.
The generated bundle runs the actual consumer only inside its separate HTML
realm. This is not a native process/thread/device attestation.

The generated first program is128,302B with SHA-256
`95de22924191dc192404544277c1710a249e2c1a7b0c166f47db5d8019788993`.
Its sibling19-control pass belongs to the source owner. No independent numerical
or generated-realm execution is claimed by this review. Final source/hash and
budget admission are prerequisites for the independent runtime check.

A saved-public305 responsiveness run needs a clearly labelled compatibility
adapter. The sealed individual-support records use a provided-public protocol,
`partial-observed` state and policy/quality metadata. The production worker
accepts the canonical Go protocol/observed state. Rewriting that wire contract
must not be presented as exact original inputs or qualified native Go capture.
Original feature coordinates/IDs can remain exact, but any declared research
scope/model and allowed owner-label normalization must be explicit, and original
clock/frame provenance must remain external and unchanged. The clean alternative
is original canonical zero-pose public rows plus authored positive controls.

Next: inspect corrected freshness/callback-lifetime source and preserved RED/
GREEN evidence, then run the independent freshness regression and one exact
final generated-program responsiveness qualification under root-approved bounds.
