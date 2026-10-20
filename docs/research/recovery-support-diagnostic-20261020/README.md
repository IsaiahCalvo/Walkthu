# Recovery's next experiment needs current source, not more historical counters

The descriptor bottleneck and two requested adversarial controls already ran.
Do not repeat the old 905 replay or describe its descriptor distribution as
unknown. The later
[`actual2107` diagnosis](../../../experiments/ordinal-monocular-map-recovery/diagnostics/results/actual2107-v1/README.md)
reproduced the original 905 outputs, then exercised 601 wrong-image and 601
shuffled-descriptor requests. In nominal data, 209 post-loss frames have at
least 24 extracted descriptors, but the largest mutual candidate cohort is 16.
Distance above 64 accounts for 11,902 forward rejections; border suppression is
secondary. Wrong-image reaches at most two candidates and shuffle at most 16.
Neither adversarial case reaches PnP. Zero emitted poses therefore does not
qualify geometric or physical-revisit false-positive rates.

The subsequent
[`actual305` distinct-support audit](../../../experiments/ordinal-monocular-map-recovery/pool-audit/results/actual305-v1/README.md)
already compares two genuine mapped checkpoints. Maximum conflict-excluded
union is 19, and the optimistic union before conflict exclusion is also 19,
below the unchanged 24-point gate. Pooling these exact views is not a justified
next implementation. Descriptor distance 64, strict ratio .75 and PnP support
24 remain unchanged.

There are two current-source gaps:

- All three historical recovery closures contain PnP body `91dd3d59…`, while
  current canonical v4 is `134e0016…`. Their evidence is historical; executing
  those copied backends again would not qualify the current browser kernel.
- `camera-observations.ts` strips pixel data before `onFeatureFrame`, the gauge
  controller sends only the sidecar and observations, and runtime rejects a
  pixel-bearing frame. The selected runtime uses private-map retry rather than
  the descriptor-recovery owner. The retained feature ledger cannot be treated
  as a descriptor-image source or used to invent old/new landmark associations.

The small read-only audit here actually verifies 601 cached source-image hashes,
all four sealed journal hashes, calibration and the original frontend-plan hash.
It also checks 12 exact a148 source bodies and their post-read hashes. All pass.
None of the four old recovery raw-output files are present at their recorded
paths. Pixels were not decoded and no descriptor extractor, matcher or estimator
ran in this audit. This is fresh cache/source evidence, not a new numerical
replay. Exact journal/source/plan hashes and actual duration are in
`safe-audit.json`; no images, coordinates, descriptor bytes or clocks are copied
into Git.

The next bounded qualification should derive the existing telemetry owner and
matcher from **current v4 source**, prove exact inverse except telemetry/import
aliases, and run the same nominal 601 cached pixels plus sealed feature inputs.
Current public v4 already has a genuine PnP reply absent from the old baseline,
so count whether it creates a second usable archive view and whether any
unchanged 24-candidate cohort now reaches current PnP. Compare telemetry-stripped
output with a fresh current-source owner on the same complete inputs; the missing
old raw outputs are not current parity targets. Run each fixed wrong-image and
shuffled-descriptor intervention in the same current source scope, without
lowering gates. Record no-attempt results as unavailable geometric qualification.
Each case should stay within CPU1, Node512MiB and a separately admitted 120s
budget; stop and retain failure rather than silently extend or change inputs.

Only a positive current-source recovery result plus meaningful negative checks
would justify a browser handoff change. That later change would need a distinct
local volatile pixel/descriptor message, exact same-ingress provenance and
missingness, bounded ownership and notices, no pixels in journal/network, and
actual responsiveness checks. Sending pixels or doing ORB work now could add
latency without recovery gain. No app protocol or numerical source changed here.
