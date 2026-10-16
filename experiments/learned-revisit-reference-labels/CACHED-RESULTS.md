# Actual cached cross-modal reference-negative check

The single released NCLT 2012-01-08 attempt completed with **37 candidate outputs
among 1,127 nominal reference-negative queries (3.2831%)**. The other 1,090
negative queries abstained. This is a conditional fraction for correlated
windows on one known robot route, not a population false-positive rate, a phone
accuracy result or authority to correct a pose.

The method was committed as `08e5915` before execution. Policy SHA256:
`c6facdd12ad80ae76b925c8da757f0e48312cf042c0c993c735edd1448ebbb54`.
No source or policy changed during the attempt. No retry or tuning occurred.

## Complete held-out denominator

The original matcher/configuration was reused from verified source bytes. Its
entire frozen-first-half diagnostic agreed with the saved historical aggregate:
2,751 complete windows, 171 informative enrolled training windows, three
midpoint-crossing windows, and all **1,374** complete held-out windows. No query
was enrolled or used to fit features, train PCA, select a threshold or fit a
clock offset. The actual retained training index remained unchanged.

| Complete held-out status | Queries |
| --- | ---: |
| Low information | 950 |
| Ambiguous | 277 |
| Candidate | 40 |
| No match | 107 |
| Total | 1,374 |

All predictions and actual old-window identities/directions were sealed before
any trajectory or covariance file was opened, stat'ed or hashed. Full-window
reference labels considered **every** eligible enrolled old window, not only
the matcher-selected candidate. Missing/reference-unavailable coverage was
not dropped. The unchanged 30-second separation and fixed 8-metre conservative
box-separation rule were applied without tuning.

| Provided-trajectory label | Queries |
| --- | ---: |
| Nominal reference negative | 1,127 |
| Unknown reference coverage | 22 |
| Not established as negative | 225 |
| No eligible training opportunity | 0 |
| Total | 1,374 |

Among the 1,127 negatives, 37 were candidates and 1,090 were abstentions. The
remaining three candidate outputs are **not certified true revisits**: this
labeler establishes negatives or uncertainty, not positive identity. Per-query
unknown reasons were not serialized, so the 22 unknowns are not retrospectively
attributed to a particular missing row by this report. No recall, precision,
confidence interval, independent episode count or population FPR is inferred.

## The old exact join remains a different failed tier

All 1,297 covariance nodes were retained. There were **zero exact trajectory-row
joins**, 1,296 explicit official-nearest approximations and one out-of-range
UNKNOWN. Absolute nearest-sampling offsets were 1–6,013 microseconds, with upper
median 1,747 microseconds. No epoch offset or clock error was fitted. Reported
covariance diagonals were nonnegative on matched nodes; no PSD verification,
confidence region or guaranteed error bound was claimed.

The historical 0/1,297 exact-identity join and 40/40 dense endpoint-proxy conflict
results remain unchanged. The official reader's nearest-row convention and
independently described lidar/RTK/odometry position graph enabled this separately
declared cross-modal tier. The new result does not rewrite the old tier or claim
individual historical candidate-pair byte parity: those old pair files were not
retained. All original aggregate diagnostic fields did agree.

## Actual execution and retained evidence

All **16 new authored orchestration controls passed first**, with zero failures,
errors or skips; their actual unittest log reports 0.034 seconds. They tested
the new orchestration and fault paths, not hardware or public-data accuracy.
The earlier 25 reference-adapter controls were not repeated. All five work phases
then completed, with actual child exit **0** and outer tool exit **0**.

The worker's post-write clock observation was 43.489041 seconds. The controller's
mandatory terminal observation after its durable final receipt was
**44.255998 seconds**, below the fixed 300-second attempt cap; its final return
gate also passed. These are explicitly lower-bound observations. A separately
measured caller whole-wall time and the exact final-return tail were not
retained, and no stronger timing precision is claimed. Work had a 280-second
deadline with a 20-second cleanup/publication reserve, 2 GiB address-space limit,
32 MiB per-file limit and 64 MiB external-output limit. All generated artifacts
totalled 1,123,451 bytes across six external files.

Initial and final owned-group residue were empty, and a subsequent process
inspection found no worker group members or exact runner/worker commands. All
input read/post-read hashes and all nine source pins passed. The small saved
result reconciliation rechecked external artifact hashes, source pins and count
arithmetic without reopening raw pose/magnetic rows or running the matcher or
labeler again. This is an owner-produced reconciliation, not a claim of another
independent replay.

Run UUID: `3ee1fba0-bb3d-4c16-adc0-28382ba592d4`.
Controller receipt SHA256:
`e64b45ea1481a1186f0db514656adfe5eafbb23c3051021f97157ad64ed9905c`.
Aggregate SHA256:
`393a887b719d3a5ffcccd06cd013c8a4bc687f826518142e59cfa58dafafda4e`.

The complete prediction metadata, node correspondence, source logs and cached
data remain external under the fixed run directory documented in CACHED-RUN.md.
Git contains only the sanitized aggregate, receipts, controls log and artifact
identities. No raw magnetic samples, pose rows, covariance values or per-window
times/coordinates are committed.

| Cached input | Bytes | SHA256 |
| --- | ---: | --- |
| `ms25.csv` | 50,152,674 | `a83c295e2f266e915e25fab58e739ea3393707c1807d412cd5c91dec42d6da0c` |
| `groundtruth_2012-01-08.csv` | 115,860,468 | `4a4f3406026a3b65b858eb0a75e22a5192c209a67619cb301605de1333f8e941` |
| `cov_2012-01-08.csv` | 457,841 | `61151fc3ee48067a7711b8555afa5c1a89899fb2d0068e32b6c7acf98bb2ba5f` |

## Limits and practical implication

This is the official **provided piecewise-linear body trajectory**, not exact
sensor-origin or absolute physical truth. Dense poses use odometry interpolation
and share inertial hardware with the source; clock semantics, error bounds and
sensor/body lever-arm errors remain unqualified. The documented graph does not
use this magnetic place descriptor, but that is not proof of independent noise.
Conservative boxes enclose the declared curve, not every possible physical path.
The same NCLT route has been examined before, so it is a known-regression check,
not a newly held-out session or arbitrary-carry pedestrian validation.

The 37 reference-negative candidates are concrete false-place counterexamples
for this frozen magnetic matcher. The result supports retaining abstention and
requiring additional independent evidence before any revisit correction. It
does not authorize auto-fixes, select new thresholds or qualify heading/floor/
phone tracking. NCLT data rights remain ODbL 1.0 / DbCL 1.0; see DATA-NOTICE in
the original NCLT experiment and the source-method offer in this folder's README.
