# Actual gyro-seeded flow: no availability improvement

All8 cases/610 source queries completed in65.611349s/600. The active gyro-seeded
frontend did not improve conditional tracking availability: both canonical and
seeded config15 runs emitted125 candidates at source indices33–157 and lost
support at158. This is a retained negative result, not a long-walk success.

| First201 method | Candidates | First loss | Previous / forward / FB-retained | Retained ratio |
|---|---:|---:|---|---:|
| Canonical baseline,16 attempts | 125 | 158 | 44 / 43 / 17 | .38636 |
| Gyro-seeded,16 attempts | 125 | 158 | 44 / 43 / 16 | .36364 |

Both losses have0 current/persistent support,0 bbox, support_lost=true and
no graph associations. Both actual optimizers converged/terminated after5
attempts/2 rejections; last157 candidate lineage32/streak3. Observer metadata is
complete and raw-clock/order/drop fault counters are0. Current mature-lineage
values are not inferred after an earlier rejection gate. Raw source_valid=true
still denotes accepted image/source input; it does not override lost tracking.
No later state restores this sticky lost provider or old registration.

This was real active seeding:197 of201 nominal frames have nonidentity causal
rotation guesses,10,855 forward and10,858 inverse-backward projected initial
points,49 fallback points and0 raw watermark-contract failures. Forward seeds
only initialize real LK; backward seeds inverse-project the actual forward LK
output. Observations remain measured outputs passing original statuses/border/
1px FB and.5 retention. None of the30/30/.05 +8landmarks/3transitions, convergence,
source-clock, revision or source-loss gates changed. No product default changed.
A starting-location hypothesis alone did not remove this observed FB failure.

Both independent first101 prefixes exactly match101/101 logical records, including
current source/consumed clocks, graph, optimizer, candidate and seed metadata.
Only four declared actual host receipt/emission timing fields are excluded.
All four empty/frozen cases complete with0 candidates and actual source-poison
retirement. Both methods' raw input digests agree for all four cases. Prefix
and nominal candidate spans overlap; they are not extra independent trajectory
coverage. No accuracy, inlier/observability or walking-heading metric is inferred.

## Original control failure and bounded correction

Initial source4928a80 failed its authored controls:4 Python passed,8 Node passed,
6 positive availability tests failed. Its source-scope whitelist had a hardcoded
supposedly sorted key string with imuFrame before imageTransformId. Valid keys
sort in the reverse order, so every valid scope returned unavailable. No public
query ran with that defective source. Disabled tracker parity already passed.
The original receipt/logs and source plan66c4... remain immutable under
results/initial-controls-failure and source-history/4928a80-*.

The correction sorts the declared whitelist itself (abb6f7c); no numeric/gate/
case/budget change. ddc77ce excludes generated Python bytecode from the source
checkpoint. Actual corrected18/18 controls pass8.465177s:14 Node and4 Python.
They cover exact disabled and zero-rotation canonical packet/ID parity, real
signed rotation LK and analytic raster matches, inverse/extrinsic/order math,
future-rate invariance, irregular exact ns, unavailable clock/bias/calibration,
source lifecycle, DS domains, licensed LK source delta and full causal counts.

The failed execution10.410106s plus corrected execution8.465177s sum18.875283s.
Receipt mtime-based wall estimate including amendment is63.602953s (<120s),
explicitly not an independent monotonic anchor. The corrected supervisor's cap
is109s after charging the initial10.410s; no original failure is reclassified.
Both before/after source inventories match, and owned-child lists are empty.
Mock/synthetic rasters are software controls, not a physical camera simulator.

Corrected control receipt SHA256:
5181ed687a72fb60933841fd31bc443395659e6654b7cc32753cfc13c2cd738f.
Source checkpoint ddc77ce, proof37ba8a0, caller-pinned amended plan SHA256:
f088f7782e31eaa586c62e77a6f3b5df4c1e0122778e84477c28b7afe05c62d6.
Old frozen source protocol saying UNRUN records preparation; these separate
actual receipts establish matching-source execution after the retained failure.

## Actual source inputs and evidence limits

The prospective201/101/empty/frozen schedule,320x240 INTER_AREA public room1
profile, provided DoubleSphere/pixel-center calibration, corrected exported IMU,
module922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f
and host8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223
are unchanged. Both config15 exact SHA256
ede9b2987b8962877a7b3447964b23fe00a353d6eec61e9f47869a36c5794de9.
No quota/O3/native-resolution factor is combined. No download, GT read/fitting,
new owner walk, calibration substitution or phone-source clock mapping occurs.

Seed integration reads only actual angular rates at/before current image time,
with exact integer NS subtraction and declared10ms prior/gap/tail bounds. The
already-ingested first-later rate is ignored for current seeds. Integrated
positive-duration gyro watermark is separate from an endpoint sample merely
read. Author affine correction is not repeated; remaining zero bias is an
explicit unmeasured prior. Relative camera rotation is not walking direction,
physical gravity, floor, camera acquisition accuracy or native qualification.

External attempt:
/tmp/walkthu-gyro-seeded-flow-external/71fe07e7-708a-477c-885e-cbf64de38a36,
receipt ID9e4cfce8-a765-48d5-8fc8-b69fd6137f51, receipt SHA256
3e1731d5cd756d3171b6b1537824e333d44e33bafdb072737ce98e8d9fa833a9.
All82 source/runtime pins match before/after. All8 cases/final owned lists are
empty; exact-module /proc scan finds0 live Node/producer/supervisor processes.
Post-seal metadata took1.587227s/30, SHA256
26f50a983db4cfe1208845498425b27c1d63985c4498db42a4172bacac543969.

Small receipts,8 summaries, sanitized metadata and69 external file identities
are retained. Noncircular13-artifact publication SHA256:
599fe2330621203fea7e3e642eda8cfb0088eac71248381b7b716d28b1033912.
Raw images, feature/IMU/pose rows and exact incoming ABI tapes remain external.
Nominal baseline tape SHA256
b865e80139578802b57670159f665e2653abcfa9a264985a7cf601740428e609
(1,222,006B); gyro tape2e106ff28c0b736ca9a31ef11d8c4430b20c182018547a802495be2b2cfb1dc0
(1,212,874B). Both have2403 ordered attempted calls and complete footers.
These are config15 tapes, not the original7 inputs admitted by the first O3 plan.
Internal host.dispose is separately reported, not fabricated as a wrapper call.

Root viewer checks ranCPU0,1 and O3 compilationCPU3 while this used logicalCPU2.
Timing includes decoding/tapes/source checks; different resource conditions mean
the65.611s versus earlier399.677s totals are not an optimization comparison.
No live/browser latency, native camera envelope or hardware accuracy claim.
The native120/240-square studies have separate profile/solver failures and must
not borrow this320x240 availability or its source158 cause.

Next executable work: bounded per-track diagnostic instrumentation in this local
LK/FB path, preserving the same numerical solver and gates, to distinguish
forward/backward status,1px FB residual distribution, border/eigen/iteration
rejections and patch-appearance disagreement near this fixed chronological
loss. Rotation-only initialization has now been tested; do not rerun it unchanged
or relax FB/support thresholds to manufacture continuation. An affine/rotated-
patch variant needs new source evidence and authored controls before any replay.
