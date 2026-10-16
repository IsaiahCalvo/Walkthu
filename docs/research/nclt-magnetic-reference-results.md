# Magnetic sequence matches conflict with separated robot-reference places

The unchanged magnetic sequence candidate now has an executed large-spatial-
separation stress test. On the first NCLT robot session, **all 40 frozen-history
verification candidates conflict with the dense provided reference**, with
upper-median separation 253.7 m. The continually learning mode emits 34
verification candidates: 33 dense-reference conflicts and one unknown.
These are conditional counterexamples to applying this candidate as an automatic
fix. **They are not a calibrated false-positive rate or pedestrian/device
qualification.** The reference is source-correlated SLAM/odometry, magnetic
calibration and acquisition timing are unknown, and the stricter graph-node
reference tier cannot score these inputs.

## Frozen experiment and exact input

The [pre-data protocol](../../experiments/nclt-magnetic-reference/protocol.md)
SHA256 `01257d28732487269339f52b6999298f4922a3188a2c39d8544b6a458d988120`
was posted to the coordinator before acquisition. It fixed the first session,
budget, thresholds, enrollment modes and two reference tiers. No later session,
favorable prefix, reference alignment or tuned magnetic threshold was selected.
This slice changes no app/shared code, phone lab, QR, backend or deployment.

The [NCLT author source](https://robots.engin.umich.edu/nclt/) publishes data
under ODbL 1.0 and individual contents under DbCL 1.0. The original license
texts explicitly permit commercial use subject to their conditions. The
[associated data notice and complete alteration-method offer](../../experiments/nclt-magnetic-reference/DATA-NOTICE.md)
apply to this report and all derived aggregate artifacts; data rights are
separate from our original MIT code. See the publication check below.

Exactly session `2012-01-08` was downloaded anonymously from the author S3
bucket. No image/radio files, other sessions, customer data or phone walk were
acquired. Only `ms25.csv` was extracted as a signal file.

| Author artifact | Actual bytes | Observed SHA256 |
| --- | ---: | --- |
| `2012-01-08_sen.tar.gz` | 119,476,983 | `13a0d43bd41402a38bbedf7d59e4ebf37bb304f535fdae3e69828dac0f12414c` |
| `groundtruth_2012-01-08.csv` | 115,860,468 | `4a4f3406026a3b65b858eb0a75e22a5192c209a67619cb301605de1333f8e941` |
| `cov_2012-01-08.csv` | 457,841 | `61151fc3ee48067a7711b8555afa5c1a89899fb2d0068e32b6c7acf98bb2ba5f` |
| Extracted `ms25.csv` | 50,152,674 | `a83c295e2f266e915e25fab58e739ea3393707c1807d412cd5c91dec42d6da0c` |

New input downloads total **235,795,292 bytes**, below the 250 MB cap. Selected
signal extraction is about 50.2 MB, below the 1 GB cap. Archive inventory and the
internal 1,298-byte README were inspected; no conflicting data restriction was
found. Raw signals, poses, covariance rows, matched coordinates and traces stay
outside Git. The two large S3 ETags are multipart identifiers, **not** raw-file
MD5s. SHA256 values are measured identities, not claimed publisher-published
checksums. Exact URLs, headers, notice hashes and source evidence are retained.

## Actual signal and clock contract

The author [paper](https://robots.engin.umich.edu/nclt/nclt.pdf) and
[magnetic reader](https://s3.us-east-2.amazonaws.com/nclt.perl.engin.umich.edu/python/read_ms25.py)
identify the first field as Unix microseconds and the next three fields as
Microstrain magnetic components in **Gauss**. Original parser code was read
for this contract; it was not adopted or executed. Our original parser retains
raw timestamp text and exact integer microseconds, then uses integer differences
and converts Gauss to microtesla by multiplying by 100. No float Unix-epoch
subtraction, clock fit, pose frame fit or device-yaw direction is used.

The actual magnetic file has **269,979 finite magnetic rows**, spanning
5,633.142484 source seconds. Source interval upper median is 19,986 us; minimum
2,841 us and maximum 80,729 us. These are observed source-clock intervals, not
claimed native sensor cadence/latency. The paper says all sensors are logged
on one Segway computer and use source synchronization; acquisition/receipt
semantics and synchronization error are unreported. The values use the
Microstrain internal filter. Magnetic calibration state remains unknown; the
new path never constructs a falsely calibrated detector event or qualified
relocation. Declared source-clock/frame changes cannot match the old index; unreported
calibration changes cannot be detected from this file.

The Segway robot has rigid sensor placement and mixes indoor/outdoor travel.
This is not arbitrary hand/pocket/tablet carry or a pedestrian motion test.

## Reference provenance: exact nodes versus dense interpolation

The author [reference reader](https://s3.us-east-2.amazonaws.com/nclt.perl.engin.umich.edu/python/read_ground_truth.py)
explicitly warns that graph nodes occur about every eight metres. The roughly
100 Hz reference stream is created by odometry interpolation between nodes.
The paper describes a graph using wheel/FOG/IMU odometry, lidar scan matching
and RTK GPS, including constraints across sessions. Those shared inputs and
postprocessing prevent a blanket independent-absolute-truth claim.

Our two frozen tiers remain separate:

- **Exact graph timestamp tier:** use only covariance timestamps with an exact
  timestamp in the provided pose file, then nearest-past node within one second
  at both magnetic anchors. Any such value would still be a node-position proxy:
  the robot can move during the age interval and timing/reference/lever-arm error
  is unbounded here. No future/nearest-row substitution is allowed.
- **Dense provided tier:** nearest-past provided row within 0.1 seconds; explicitly
  odometry-interpolated and source-correlated. It is useful as a stressor, not
  independently calibrated source-time sensor truth.

Actual reference inventory is **835,469 pose rows**, one with nonfinite position,
and **1,297 covariance timestamps**. There are **zero exact covariance-to-pose
timestamp joins**. Consequently every candidate is unknown in the graph tier;
no dense row is silently substituted as an exact graph-node pose.

A separate **timing-only, post-generation** diagnostic finds 1,296 covariance
timestamps with an earlier dense row: upper-median age 3.390 ms, maximum
11.939 ms; one has no earlier row. These near coincidences do not establish
exact node poses or a measured clock error. A nearest-any timing offset is
reported separately without using its future rows as score labels. Missing
position rows remain unknown, without interpolation or nearest-finite backfill.
No floor identity or sensor-to-body lever-arm correction is invented.

## Executed causal candidates and conditional proxy outcomes

All candidates are generated before either reference file enters scoring.
The original 16-sample/0.5-second/four-sample-stride windows, 30-second separation,
information gates, 1.5 uT threshold, forward/reverse DTW band and 1,024-window
index bound remain fixed. Conservative envelope pruning only avoids DTW calls
that cannot meet that threshold. A thousand authored comparisons reproduce the
original utility's exact decisions/distances, including reverse direction and
explicit threshold-boundary checks.

Frozen first-half history enrolls 171 informative windows. It never enrolls
verification windows. The continually learning run queries before every
informative enrollment and separately reports first-half and verification
outcomes. Its first-half outputs are **not** folded into the verification table.
Both modes emit the same 2,751 windows and 2,156 low-information abstentions.

| Verification result | Frozen first-half history | Continually learning |
| --- | ---: | ---: |
| Low-information windows | 950 | 950 |
| Multiple-episode ambiguity abstentions | 277 | 348 |
| No-match windows | 107 | 42 |
| Provisional candidates | 40 | 34 |
| Exact-graph scored pairs | 0 | 0 |
| Dense-proxy conflicting pairs (>=8 m) | 40 | 33 |
| Dense-proxy compatible / indeterminate | 0 / 0 | 0 / 0 |
| Dense-proxy unknown | 0 | 1 |
| Dense-proxy separation **upper median** | 253.714 m | 271.237 m |
| Dense-proxy separation maximum | 377.109 m | 613.767 m |
| Maximum matched reference-row age | 0.739 ms | 0.928 ms |

Across the full continually learning stream there are 48 candidates, including
14 in the first half: 47 dense-proxy conflicts and one unknown. These correlated
window pairs are neither independent trials nor a population false-positive
rate. All 40 frozen-history and all 34 continual verification graph-tier outcomes
are unknown. Source calibration, timing, reference error and sensor/body offset
remain unqualified; all candidate outputs stay provisional.

Unlike the earlier small rotation pilot, the provided-reference support here
contains widely separated places. The frozen-history informative-window universe
has 72,504 temporally eligible old-end/current-end pairs: 71,649 have finite,
fresh provided references, including **71,531 separated by at least eight
metres**, 38 within three metres, 80 between those cutoffs and 855 unknown
reference pairs. This separate
support diagnostic does not reproduce online matching/ambiguity and is not
recall or independent truth. The exact graph-node support universe remains empty.

The full single-thread replay, generation, scoring and support audit finished
in **35.63 seconds** under the 300-second cap. NumPy/BLAS thread settings were
one. Runtime source and input checksums were verified; no threshold changed.
Fields named `median` in the retained executed JSON use sorted `values[n//2]`:
for even counts they are **upper medians**, not averaged middle values. The
[summary convention](../../experiments/nclt-magnetic-reference/summary-conventions.json)
keeps this explicit without altering executed result/source fingerprints.

## Validation, publication and next task

Twenty-one focused checks pass: raw clock/unit preservation, unknown-source
qualification rejection, reverse START anchors, causal prefixes and query-before-
enrollment, frozen verification exclusion, real index FIFO capacity, clock/frame
isolation, alias/gap failures, exact graph joins, past-only age boundaries,
missing positions, distant-place collision and conservative pruning parity.
Independent review is recorded alongside the results; its initial reporting
finding about upper medians is retained. Application checks were not run in this
checkout without installed application dependencies. No physical device result
is claimed.

**Publication check:** this report and derived JSON carry the source/license
notice required by ODbL4.3. Any derivative database remains ODbL1.0. Instead of
publishing coordinates or sensor subsets, all machine-readable alteration
methods, complete input URLs/checksums and fixed configuration are freely
provided alongside the output under the ODbL4.6(b) alternative. Original code
is MIT; that does not relicense NCLT data. No hidden additional measurements,
weights or manual coordinate edits are needed to reproduce the aggregates.
See DATA-NOTICE.md and artifact `.license` sidecars before redistributing.

Keep raw magnetic capture and sequence candidates available, but keep them out
of automatic position/floor corrections. This specific candidate fails a useful
conditional separated-place stressor; that does not establish that every magnetic
technique or multi-signal method fails. Next freeze an independent reference-
qualification task: recover actual graph-node pose semantics from published
source artifacts or explicitly keep node-proxy uncertainty, and verify magnetic
calibration/source-clock/error contracts before promoting a follow-up matcher.
Any new matcher/veto must keep this session as a regression and use a separately
predeclared held-out recording for evaluation, rather than tuning against these
40 observed conflicts and calling that validation. No extra acquisition or
owner walk is required for the other active implementation lanes.
