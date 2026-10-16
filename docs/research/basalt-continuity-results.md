# Original backend continuity and unsupported-tail diagnostics

The original Basalt backend keeps emitting finite states after the wrapper's
conservative loss latch. An exploratory audit of its existing outputs finds
useful full-resolution tails and substantial errors in bounded low-resolution
cases. **No support gate or loss latch changed; no pose was recovered or newly
qualified. Native-qualified positions remain zero.** These results justify
measuring actual graph/optimizer health before considering a recovery rule.

## Frozen, existing-output experiment

The [protocol](../../experiments/basalt-continuity/protocol.md),
[final pre-tail freeze](../../experiments/basalt-continuity/freeze.json) and
[independent preflight](../../experiments/basalt-continuity/results/preflight-independent-audit.json)
precede inspection of unscored numeric tails. This is an exploratory analysis
of the already known TUM-VI room1 regression, not a held-out accuracy test.
It includes all eleven existing cases from original-public, grid11 and JSfeat
replays, with their original complete sequence/prefix policies. No new image,
IMU, download, candidate execution, source rebuild or source math change occurs.

Each existing source-valid, finite, clock/frame/revision-valid pose is compared
only with source-time nearest-past reference within 20 ms. The first emitted valid
originally non-lost pose alone establishes one fixed origin. No later origin,
trajectory, scale, endpoint fit, interpolation or future truth is used. Original
supported counts and loss flags remain unchanged. The separately labelled raw,
loss-tail and feature-subset residuals **do not authorize eligibility**.

## Descriptive raw residuals, all unqualified

| Existing nominal case | Original support | Raw outputs | Scored raw outputs | Raw translation RMSE / max (m) | Scored original-loss tail / RMSE (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original stereo, full resolution | 513 | 2,821 | 2,767 | 0.167784 / 0.381187 | 2,253 / 0.185848 |
| Original mono, full resolution | 513 | 2,821 | 2,767 | 0.153946 / 0.356577 | 2,253 / 0.170455 |
| Original grid40, 160x120, <=8Hz | 0 | 941 | 922 | 0.518565 / 1.171981 | None: support never established |
| Grid11, 160x120, <=8Hz | 4 | 941 | 922 | 0.832369 / 1.930170 | 913 / 0.836457 |
| Actual JSfeat IDs, 160x120, <=8Hz | 2 | 941 | 922 | 2.354830 / 9.081486 | 850 / 2.452475 |

These new raw-output residual summaries grant no additional diagnostic
eligibility; their constituents include both original supported states and
unsupported states. The original-loss column is specifically unsupported. A wrapper loss flag does not prove the original
backend's following poses failed. Equally, a finite pose or restored feature
count does not prove recovery: the 17 JSfeat queries meeting the unchanged
30-current/30-shared/.05-bbox subset, if the latch is ignored for descriptive
grouping, have RMSE 4.860877 m and maximum 8.956425 m. Fifteen of those 17 were already
latched unknown; they remain unknown. The grid11 feature subset has 449 queries,
443 independently associated and RMSE 0.673946 m; that count also grants no recovery.

Reference association leaves 54 full-resolution and 19 low-resolution raw outputs
unscorable in each nominal case. The original-loss group contains 2,307 outputs
in each full-resolution case (2,253 scored), 932 grid11 outputs (913 scored),
and 869 JSfeat outputs (850 scored). Original grid40 low resolution never gained
support, so its wrapper never entered the post-support loss state. All missing
associations are preserved; none borrows a later origin or reference.

Across all three frontend lanes, each empty control has 121 finite outputs,
all source-invalid and unscorable. Each repeated-image control has 121 finite
outputs, 120 source-invalid; its lone source-valid first origin has tautological
zero residual and supplies no tracking evidence. Every negative control retains
zero original support and zero recovered/native-qualified positions. All eleven
cases retain zero missing/unexpected targets, nonfinite outputs and clock/order
violations. No graph-health proof exists in these old output schemas.

These are existing-output diagnostics on one calibrated room sequence. They do
not establish arbitrary-carry phone performance, a low-resolution accuracy
ranking or an independent comparison of frontends; the JS preprocessing also
uses a different pinned OpenCV version from the original native image pipeline.

## What the actual source establishes

Pinned original `sqrt_keypoint_vio.cpp` shows:

- Initialization establishes a local world once; the inspected implementation
  does not dynamically clear `initialized` or advertise a trustworthy recovery
  generation. World state surviving numerically is not a graph-health proof.
- `connected0` counts current camera0 IDs already present in `lmdb`;
  `num_points_connected` groups observations by host keyframe. These are
  association counts, not geometric inliers. Stereo host counts may include the
  same landmark in more than one camera.
- New landmarks require actual multi-observation triangulation and baseline.
  Lost landmarks are marginalized/removed under the shipped configuration.
  The source explicitly notes that rediscovering lost tracks is not implemented.
- `optimize_and_marg()` runs before state emission, but `measure()` returns true
  and emits state without a convergence or visual-observability qualification.
  Convergence, termination, accepted/rejected iterations and linearization
  numeric validity are local solver facts, not supplied by the old pose output.
- `get_current_points()` in `ba_base.cpp` appends literal 1 for every visualization
  `point_id`. That visualization field cannot identify graph continuity.
  `computeProjections()` carries actual landmark IDs, but projection membership
  alone still does not establish inlier validity or observability.
- The input `KeypointId` type is `size_t`, but `measure()` narrows IDs to `int`.
  The checker therefore limits internal graph identities to INT32_MAX. Existing
  executed room1 IDs are small; this is a future ingress constraint, not an
  observed aliasing explanation for these results.

These source distinctions are pinned by hash in the freeze. The actual-source
support-observer lane separately exposes diagnostic graph and solver metadata;
it explicitly leaves geometric-inlier verification, visual observability and
same-world recovery qualification unknown. This audit does not synthesize those
missing fields from favorable reference errors.

## Implemented causal contract, authored evidence only

The [recovery checker](../../experiments/basalt-continuity/recovery.py) preserves
30 current IDs, 30 actual shared IDs, bbox>=.05, original clock/gap/revision gates
and an immutable source/clock/frame/world epoch. Its first packet must declare
an empty prior intersection; later packets corroborate actual shared membership.
Source invalidity, repeated/empty pixels, nonfinite output, reset, clock or epoch
failure is terminal unknown in that world.

After soft visual loss, the checker requires three consecutive packets with at
least 30 distinct, triangulated, geometrically verified current map landmarks
bridging the last qualified pre-loss graph, without retired-ID reuse. It also
requires matching declared observer-source provenance and original solver numeric
validity, convergence and accepted-step evidence. Continuous tracking requires
a real verified graph intersection too. The checker itself does not measure or
verify geometry or attest a binary; its inputs must come from a qualified
observer. Missing health remains unknown. These conservative contract choices
are frozen experimental requirements, not calibrated confidence thresholds.

All 24 authored tests pass: collapse, empty/repeated pixels, unrelated new graphs,
false reused-ID bridges, false shared-ID claims, absent inliers/solver evidence,
clock/frame/source changes, world reset, interrupted recovery streak, strict
integer clocks, first-origin/no-fit reference boundaries and fresh fail-closed
receipts. A synthetic declared-health bridge succeeds only in the contract
state machine; it emits no metric pose and never native qualification. This is
not an executed native recovery test. All actual old outputs remain unqualified.

The offline pass completes all 11 cases in 11.921 s under the frozen 120 s deadline,
with a fresh UUID and per-run receipt. Previous receipts are preserved and all
case denominators exist even on failure. Initial freeze/mechanical amendments
are retained. Derived receipts are bounded at 1 MiB and the folder at 8 MiB; raw
inputs remain external and verify unchanged before/after. No C++ job or replay
ran. The CPU slot was released after process exit/no-child confirmation.

The next concrete dependency is source-proven current graph connectivity and
optimizer status, followed by independent geometric verification and authored
collapse/false-bridge tests through the actual estimator. Good reference errors
cannot substitute for that causal evidence, and removing the latch globally
would admit the demonstrated JSfeat counterexamples.
