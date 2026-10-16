# Executed causal activity candidate on an independent dense-label source

**A working original activity-eligibility stage now runs on real, independently
annotated measurements. It is not reliable enough to confirm walking.** The
fixed rule activates on 89.31% of held-out walking queries, but also on 86.88%
of cycling-while-standing queries. Those failures remain in the result. No
threshold was changed after either training or held-out execution, and no owner
phone test was needed.

The runnable [activity experiment](../../experiments/activity-eligibility/README.md)
uses four HARTH v1.2 subjects, lower-back acceleration magnitude, a past-only
four-second nominal window and a separately isolated label scorer. It does
not produce signed heading, position, floor or handheld-carry qualification.

## Source choice, actual rights and acquisition

Actual HAPT acquisition exposed an included **commercial-use prohibition**
despite the current UCI page's CC BY wording. That supersedes the site-only
audit; no HAPT sensor classifier/performance evaluation was run. Exact notices,
CRC/hash and metadata are in [the HAPT acquisition report](hapt-activity-results.md).
No author was contacted and no restriction was silently waived.

MotionSense was considered next: its author repository has MIT software terms,
while the author-linked Kaggle entry calls its license "Database: Open
Database, Contents: © Original Authors". The MIT code label alone was not used
to settle measurement rights. No MotionSense classifier evaluation occurred.
The original WISDM source was briefly inspected for rights, without performance
evaluation. These are source-selection findings, not additional tracker tests.

The selected source is **HARTH v1.2**, the 22-subject release identified by
the [pinned author README](https://github.com/ntnu-ai-lab/harth-ml-experiments/blob/4b4eefa27db111665c23c697005916703eac0a2c/README.md) and [UCI dataset 779](https://archive.ics.uci.edu/dataset/779/harth),
DOI [10.24432/C5NC90](https://doi.org/10.24432/C5NC90). The UCI dataset grant is
explicitly **CC BY 4.0**. The pinned author README contains no contrary use
notice. The author's MIT code license remains separate; this implementation
imports no upstream estimator, parser, feature code or model.

Attribution: Aleksej Logacjov, Kerstin Bach, Atle Kongsvold, Hilde Bremseth Bårdstu
and Paul J. Mork, *HARTH: A Human Activity Recognition Dataset for Machine
Learning*, Sensors 2021, DOI [10.3390/s21237853](https://doi.org/10.3390/s21237853);
HARTH measurement data, UCI DOI 10.24432/C5NC90, CC BY 4.0. Transformations here
use only lower-back acceleration magnitude and original causal features.

The current author repository has a newer 31-subject version; it was **not**
silently substituted. The actual source is the author's v1.2 tag, pinned commit
`4b4eefa27db111665c23c697005916703eac0a2c`. Four individual CSVs were downloaded
anonymously with a combined 90,000,000-byte cap. Their actual total is
**73,136,530 bytes**. Both byte counts and published Git blob hashes matched;
actual SHA-256 values are below. The full 310 MB UCI ZIP was unnecessary.

| Subject | Partition | Bytes | Observed SHA-256 |
| --- | --- | ---: | --- |
| S024 | Training diagnostic | 16,722,098 | `a1788db2dc0b74b180575ea529fe6a78b704fbbea4a021cd3aea1fb22df30056` |
| S025 | Training diagnostic | 21,695,989 | `1768410a124abc54df63971050463eca773fee4b36cc429c05aeed8f7867d5d6` |
| S026 | Held out | 18,844,878 | `f777c7594c717692a218ea5f01169552b2ee894ffc3ff6da09cca22407955877` |
| S027 | Held out | 15,873,565 | `8a741a8502a3bed0250c54db0e36abc9cef8a145ca5b831b328b016c19b08251` |

Raw CSVs remain outside Git in `/workspace/scratch/harth-activity-data`.
The committed JSON contains derived aggregate results and input/source hashes,
not sample-level measurements, activity sequences or real coordinates.

## Contract and frozen method

The [protocol](../../experiments/activity-eligibility/protocol.md) was committed
as `0a8620bcc8c6d5a8f77ba9a26b5a471c579a578c` before reading the selected sensor
files or running held-out predictions. S024/S025 and S026/S027 are disjoint
subjects. The original rule is fixed, not trained or tuned on either split.

Each input uses lower-back XYZ in g, including gravity, and the distributed
CSV timestamp. Magnitude gives rotation-invariant features without pretending
to know world or PDF axes. Five-sample block means feed a 40-block window;
normalized autocorrelation checks lags 3–10 blocks. Deviation ≥0.04 g and
correlation ≥0.50 produces `locomotion_candidate`; deviation ≤0.015 g produces
`stationary_candidate`; other/startup/failed states are unknown. These are
candidate names, not verified physical states.

The parser's explicit input whitelist excludes label and thigh values.
The scorer later accesses professional video-derived sample labels. Known
positive classes are walking/running/stairs (1/2/4/5); every known negative
class remains in the false-activation counts. A one-second guard excludes
both sides of every label/source segment for primary class metrics; unknown
outputs inside the scoring region remain in recall denominators.

The source consists of Axivity accelerometers fixed to the back and thigh.
The [primary paper](https://www.mdpi.com/1424-8220/21/23/7853) describes heel-drop
synchronization with video, one session downsampled from 100 to 50 Hz and a
second session captured at 50 Hz. The published timestamps are recording/
synchronization evidence, not captured phone acquisition-and-receipt pairs.
Naive dates receive no invented timezone. Gap >40 ms, missing/invalid samples
or a frame/clock/epoch change clears the window. No interpolation bridges a
source gap. Four seconds is the nominal 200-sample lookback at 50 Hz; this is
not a measured hardware delivery-latency bound.

## Actual outcomes

All **756,019 rows** across the four files were replayed. There were no invalid
acceleration/parse rows; **56 source resets** occurred on timestamp gaps.
The first two subjects produced 80,440 output queries; held-out subjects
produced 70,741. The declared label/source boundary guard excluded 6,767 and
4,782 queries respectively. No unknown labels were silently scored.

| Guarded per-query result | Training diagnostic | Held out |
| --- | ---: | ---: |
| Pedestrian-locomotion support (walking/running/stairs) | 40,972 | 35,538 |
| Candidate activation on those positives | 38,435 / 93.81% | 34,801 / 97.93% |
| Unknown on those positives | 2,514 / 6.14% | 737 / 2.07% |
| Known non-locomotion support | 32,701 | 30,421 |
| False candidate activation on known negatives | 3,160 / 9.66% | 8,346 / 27.43% |
| Unknown on known negatives | 13,070 / 39.97% | 17,345 / 57.02% |

Running dominates the held-out positive support, so the combined positive rate
is **not** a walking accuracy figure. Selected held-out class results:

| Actual class | Support | Candidate activation | Unknown |
| --- | ---: | ---: | ---: |
| Walking | 4,679 | 89.31% | 10.69% |
| Running | 28,364 | 99.85% | 0.15% |
| Upstairs | 1,116 | 94.44% | 5.56% |
| Downstairs | 1,379 | 90.36% | 9.64% |
| Standing | 534 | 3.93% false | 53.56% |
| Sitting | 2,800 | 3.96% false | 12.75% |
| Lying | 2,200 | 0% false | 1.32% |
| Shuffling | 277 | 15.88% false | 84.12% |
| Cycling while sitting | 18,881 | 25.23% false | 74.77% |
| Cycling while standing | 3,659 | 86.88% false | 13.12% |

All twelve classes, counts, per-subject results, reasons, source resets and
input hashes remain in the committed
[training](../../experiments/activity-eligibility/results/train.json) and
[held-out](../../experiments/activity-eligibility/results/test.json) aggregates.
No failing class or unknown output was removed to improve a headline score.

The separately declared transition scorer checks the first matching output
after an observed binary locomotion-label switch, within its new label segment
and at most ten seconds. It excludes recording starts and cross-gap switches.
Onsets require a candidate; stops require any non-candidate, including unknown.

| Held-out label-switch diagnostic | Events | Observed | Censored | Observed median / p90 |
| --- | ---: | ---: | ---: | --- |
| Onset | 43 | 34 | 9 | 0.13 s / 2.58 s |
| Deactivation after leaving locomotion class | 38 | 15 | 23 | 0.06 s / 1.92 s |

These conditional medians must accompany the misses. A detector already
falsely active before an onset can match immediately, and one already inactive
before leaving locomotion can also yield a near-zero deactivation delay. Leaving a walking class
for cycling does not imply the body physically stops. Thus these label-switch
diagnostics are not independent physical reaction-time measurements. HARTH has
no dedicated HAPT-style postural-transition class or handheld-annotation class.

## Verification, practical limit and next step

Executed commands:

```sh
python experiments/activity-eligibility/acquire.py --cache /workspace/scratch/harth-activity-data
python -m unittest discover -s experiments/activity-eligibility -p 'test_*.py' -v
python experiments/activity-eligibility/replay.py --cache /workspace/scratch/harth-activity-data --split train --output /workspace/scratch/harth-activity-data/train-final.json
python experiments/activity-eligibility/replay.py --cache /workspace/scratch/harth-activity-data --split test --output /workspace/scratch/harth-activity-data/test-final.json
git diff --check
```

**17 meaningful unit tests passed**, covering causal block/startup behavior,
rotational invariance, identical periodic hand/walk inputs, stationary and
irregular motion, immutable prefixes, label isolation, source resets and
watermarks, malformed/nonfinite/overflow handling, parser contract, disjoint
subjects, uncertainty denominators and censored lag scoring. Both actual
replays exited zero. No application dependencies or JavaScript files changed.

The original implementation was committed as `1e52a1efd9e698429a25a92ba41ba5ec940e7871`.
A provenance-only correction `c628836f8eef004b1c824f0d152d099632b560a2` adds output units/gravity fields and fixes
an author name; the declared classifier, thresholds and subject split did not
change. Both final replays record that code commit and SHA-256 hashes of each
executable source and protocol. Their per-subject metrics, pooled metrics,
input hashes and configuration were asserted exactly equal to the first runs.
No repeated run was used to select a better threshold or discard a failure.

An independent read-only audit reproduced every guarded per-class support,
query count and boundary exclusion without importing this candidate. It also
rechecked all four source hashes and found exactly 20 ms valid timestamp deltas
apart from the reported 13/22/7/14 gaps. These independent checks qualify parser
and scorer counts, not the detector's physical correctness.
This original candidate can now be wired behind a typed activity interface as
**provisional evidence**, while explicit user pause/position fixes and other
available sources remain independent. Its actual false positives prohibit
using it alone to authorize a location update or declaring that annotation hand
motion has been solved. The authored alias/hand/transient controls remain a
separate evidence tier.

Next run a separately predeclared, subject-held-out improvement using permitted
signals and compare against these frozen counts. Add held-phone negative
evidence when a source with suitable labels/rights is found; do not keep
retuning this two-subject test partition. Source/device cadence adapters must
be qualified before a 20 Hz phone stream can reuse a 50 Hz sample-count method.
No new owner walk is required to implement the activity interface or continue
those cloud experiments.

First-party source snapshots: HARTH UCI API SHA-256
`a68e530592762e9552e2ac12d025f2eeeb75378495ccf089598000b1e514bebd`;
pinned v1.2 README SHA-256
`23a4d6b08e509cf723cb3071c8e5d7ce5aaa7f5b325bfec5b953c2f52262ea33`;
separate MIT code notice SHA-256
`7301aa6b2865afa1ef72cc84e3f6564815b08d36489b1134c5ba304253ff8b30`.
The primary paper HTML was read directly for source semantics; no billed
research tool, account, service, model or customer-document upload was used.
