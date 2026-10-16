# Conservative temporal monocular geometry v2

The new variant implements rotation-only explanation, planar/homography
abstention, stronger bootstrap geometry and causal multi-frame qualification.
V1 and all its severe drift/rotation false-init evidence remain intact.
This is an **unqualified geometry experiment**, never a metric or walking-heading
provider. No application, stable phone QR, phone-lab deployment or inbox changes.

Protocol SHA256, frozen before any variant run or fr1_xyz index/image/truth access:
`b1649bd771f5a24845557af7645a2fd4a10920d62f09b452a81f5fdb0d149a78`.
Desk and planar are known development regressions after v1; only xyz was untouched
for this monocular lane. No new downloads, owner walk, private data, AI, paid
service or required separate survey. Both geometry and temporal thresholds were
declared before authored controls. No tuning after xyz is permitted.

The estimator imports checksummed original MIT v1 core/scorer without modifying
them. Calibrated unit-ray Kabsch and homography support reject explainable
rotation/planar ambiguity. Remaining essential candidates require landmark count,
median parallax, source-image coverage and rotation consistency. A candidate
remains provisional for >=3 subsequent PnP frames and >=100ms source duration,
with strict inlier/lineage and angular-step gates. It emits a pose only for the
current consumed frame at promotion, never a retroactive initialization pose.

Every result retains a raw consumed source-clock/frame/epoch/calibration
watermark. Invalid/duplicate packets cannot advance it or qualify a provisional
map. Future-input lookahead is zero; acquisition-to-publication wall delay and
session-clock mapping remain null/unknown. This does not claim zero physical
latency or qualified capture timing. Position scale, physical floor and walking
heading remain unknown; no arbitrary-unit values enter shared metric xM fields.

Authored controls completed before the one real replay: all three prior noisy
rotation-only fixtures return **zero** tracking poses (v1:14/22/20 of30). Static
and blank also abstain. Nonplanar translation retains17/30 accepted poses;
planar translation abstains30/30. These rounded, fixed-size/orientation raster
patches are not physical camera simulations or real-world false-positive rates.
Ten focused tests pass, including analytic rotation, explicit temporal delay/no
backfill, clock identity versus geometry, rejected-watermark preservation,
prefix causality, budget nonexecution and retained failure output.

## Single frozen real replay and availability cost

The combined real run lasted **300.296067 seconds**, OpenCV and BLAS/OMP/MKL/BLIS
thread counts1, with a 300-second monotonic budget checked between queries.
All three requested v2 prefixes completed. The final matched v1 planar baseline
stopped six queries short when the budget expired, so the command correctly
saved the aggregate and **exited2**. It was not repeated. Source hashes are
unchanged before/after the run. A small between-query budget overrun is visible;
there is no claim of a completed full baseline gate.

| Sequence and role | v2 processed | v2 tracking | Initializing / lost | Matched v1 availability |
| --- | ---: | ---: | ---: | --- |
| desk, known development | 180/180 | 22 (12.22%) | 154 /4 | 176/180 (97.78%) |
| planar, known development | 180/180 | 0 | 180 /0 | 149/174 processed;6 unprocessed |
| xyz, held out for monocular v2 | 180/180 | 164 (91.11%) | 16 /0 | not requested |

Planar's common first174 cohort has0 v2 poses versus149 v1 poses; the six
unprocessed v1 queries are not classified as failures or unknown emitted events.
The conservative variant rejects earlier plausible geometry at a substantial
availability cost. It remains unsuitable as a reliable general floor tracker.
The first180 native RGB queries are a fixed prefix, not a chosen clean interval
or full-sequence/full-walk evaluation. XYZ was unused for design in this
monocular lane; the separate RGB-D lane had already used that public dataset.
No thresholds changed after these results.

## Independent pose diagnostics, not metre accuracy

GT coordinates were parsed only after every causal estimator/baseline run ended.
References are nearest-past within20ms, without future interpolation. Only the
first tracking segment is scored and origin/orientation align once at its first
matched pose; no later-segment stitching or global fitted rotation.

| First tracking segment only | desk | xyz |
| --- | ---: | ---: |
| Matched poses / total source queries | 19/180 | 164/180 |
| Contiguous scored duration | 0.599846s | 5.432071s |
| Orientation RMSE | 2.659610° | 0.945372° |
| Orientation maximum | 3.941460° | 2.169937° |
| Orientation endpoint | 3.941460° | 0.959736° |
| Offline future-oracle scale-fit diagnostic RMSE | 0.050209m | 0.016817m |
| Offline future-oracle scale-fit endpoint | 0.080836m | 0.017349m |
| Oracle metres/arbitrary-unit scalar | 0.035006797 | 0.147617971 |

Planar has no tracking pose and no pose score. Desk's short19-pose segment and
v1's much longer/different accepted first segment cannot support an apples-to-
apples orientation/position improvement claim. The small xyz oracle error is
**not metric accuracy available to Walkthu**: the scalar uses future truth and
never enters the estimator; absolute scale, gravity alignment, capture-age bound
and physical carry/device calibration remain unknown. There is no walking
heading, physical-floor inference, calibrated confidence or phone qualification.

## Audits and durable evidence

An independent read-only reviewer verified the frozen protocol and source,
reran all10 tests, and used wrapper-isolated probes for inclusive100ms versus
1ns-before, minimum three subsequent valid frames, current consumed
pose/watermark and no retroactive poses,
null physical latency/session mapping and unknown metric/heading. The authored
scene/render function ASTs exactly match v1, so the rotation counterexample
comparison retains the same source fixtures. No raw dataset replay/download was
needed for that audit.

Final aggregate inputs, source/dependency/runtime hashes, exact commands and
actual exit codes are recorded in
`experiments/monocular-odometry-v2/results/manifest.json`; `real.json` retains
the incomplete-baseline gate and every sequence's observed/unprocessed counts;
`controls.json` retains all authored controls. Logs contain aggregate counts
only. Source/manifest and recursive no-pixel/no-trajectory/coordinate-row checks
are performed before commit. No customer document or private trace is present.

The next bounded task is to compare pose quality on explicitly paired query
sets and test additional untouched rotation/blur/dynamic-scene sequences under
a new protocol, preserving this abstention/availability baseline. A separately
qualified scale/frame/timing bridge and real portable estimator execution are
still required before any live viewer/phone metric provider integration.
The observed synthetic rejection and short unseen-sequence geometry success
do not complete the indoor tracking MVP.

No npm application gate was run in this isolated research checkout, whose
monorepo dependencies are absent. This does not replace the parent branch’s
required application verification or its recorded baseline failures.
