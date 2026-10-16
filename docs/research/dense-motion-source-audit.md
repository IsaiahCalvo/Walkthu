# HAPT website-only activity-source audit — superseded rights finding

**Superseded October 16, 2026 UTC:** bounded acquisition and inspection of the
actual HAPT archive found README v2.1 stating “Any commercial use is prohibited.”
That conflicts with the current website's CC BY 4.0 label. HAPT sensor-performance
evaluation was stopped; this earlier website-only audit does **not** clear reuse.
See [the archive rights report](hapt-activity-results.md). The separately acquired
CC BY 4.0 HARTH author v1.2 data was used for the fixed causal activity replay;
see [actual methods, failures and source hashes](motion-activity-results.md).
The remainder below is retained as historical website-source evidence, not a
current licensing recommendation.

Audited October 15, 2026 (America/New_York; October 16 UTC). **UCI HAPT is an actionable independent dataset for
walking versus static-posture/postural-transition checks. It cannot establish
stationary phone handling, arbitrary carry or pedestrian heading.** Its
video-derived activity intervals provide a useful missing evaluation layer
between authored counterexamples and IPIN's sparse location references.

The candidate is *Smartphone-Based Recognition of Human Activities and Postural
Transitions*, UCI dataset 341, DOI
[10.24432/C54G7M](https://doi.org/10.24432/C54G7M). This is a new source audit,
not a completed replay or classifier result. No dataset archive, model or new
phone recording was acquired, and no accuracy metric was computed.

## Existing evidence checked first

Read the earlier `research/indoor-free-dataset` report
`docs/research/indoor-free-multisensor-data.md` at commit
`235624e`, and the RoNIN section of `research/indoor-engines`'s
`docs/research/indoor-tracking-engines.md`. The former already acquired IPIN;
the latter already identifies separate restrictions on RoNIN data/weights.
Neither finding is presented as new here. Current foundation source checks and
axis controls remain unchanged. This report adds a separate activity-label
source; it does not replace those sensor/frame and positioning audits.

## What the primary source actually says

The [UCI dataset page](https://archive.ics.uci.edu/dataset/341/smartphone+based+recognition+of+human+activities+and+postural+transitions)
and its [public metadata API](https://archive.ics.uci.edu/api/dataset?id=341)
describe 30 volunteers aged 19–48, each wearing a Samsung Galaxy S II at the
waist. Recorded accelerometer and gyroscope cadence is nominally **50 Hz**.
The experiments were video recorded for manual activity labeling. Activity
classes comprise walking, upstairs, downstairs, standing, sitting and lying,
plus six transitions between the static postures.

The current site embeds its own file inventory, independently inspectable via
the public [files metadata endpoint](https://archive.ics.uci.edu/api/trpc/files.findByDatasetId?batch=1&input=%7B%220%22%3A%7B%22json%22%3A341%7D%7D).
Parsing that inventory, rather than assuming the number of files from a paper,
finds:

| Item | Source-reported value, not downloaded-file verification |
| --- | --- |
| Inventory entries | 133 files |
| Raw acceleration files | 61, totaling 65,320,755 uncompressed bytes |
| Raw gyroscope files | 61, totaling 67,724,276 uncompressed bytes |
| Subject identifiers in those filenames | 1–30 |
| Raw activity interval table | `RawData/labels.txt`, 22,300 bytes |
| README | `README.txt`, 7,975 bytes |
| Compressed archive size | 79,596,192 bytes; website displays 75.9 MB |
| Total uncompressed size | 252,705,125 bytes |

The API documents the exact raw organization:

```text
RawData/acc_expXX_userYY.txt:  one three-axis sample per row, nominal 50 Hz
RawData/gyro_expXX_userYY.txt: one three-axis sample per row, nominal 50 Hz
RawData/labels.txt columns:
  experiment ID, subject ID, activity ID, start sample index, end sample index
```

This supplies **dense activity intervals**, not dense 3D pose or a continuously
measured route. No world heading, floor coordinate, device attitude, pressure,
radio, native acquisition timestamp or callback-receipt timestamp is documented
in those raw files. A sample index can support an explicitly **nominal** 50 Hz
replay; it cannot establish actual timing jitter, dropped samples, clock
synchronization or real callback delay. Never label that synthetic index clock
as a captured Android SensorEvent clock.

The metadata notes acceleration units as **g** and gyroscope units as **rad/s**;
it also explains that acceleration has body-motion and gravity components.
The prose summary loosely calls the captured channel "linear acceleration."
Consequently the next acquisition must read the actual README and validate the
raw-file contract before any SI/gravity transform. A plausible magnitude must
not choose the convention. There is no documented orientation provider that
could turn these raw XYZ channels into qualified world-horizontal acceleration.

Likewise, the API describes sample start/end labels but does not explicitly
settle zero-versus-one-based indexing or inclusive-versus-exclusive endpoints.
Those details remain unverified until the included documentation/labels are
inspected. Do not silently import MATLAB indexing assumptions. Any unresolved
boundary needs an explicit policy and excluded boundary region in evaluation.

## Rights: data, code and models remain separate

- **Data:** the current first-party UCI page explicitly states **CC BY 4.0** and
  says sharing/adaptation is allowed for any purpose with appropriate credit.
  This is an affirmative dataset grant, rather than a permissive code license
  being assumed to cover downloaded measurements. Retain the authors, dataset
  title, DOI, license link and description of transformations. The next archive
  inspection should preserve its README and any additional notices as evidence.
- **Code:** this audit reads the published data description. It incorporates no
  author parser, benchmark implementation or feature extractor. CC BY data
  terms are not a blanket software license. Implement a small original parser;
  inspect any separate code license before reusing software later.
- **Models/weights:** no pretrained model is required for the proposed
  eligibility benchmark. The listed package is raw/derived text data; no model
  artifact or model license was verified or adopted. Do not import a pretrained
  HAR model from an unrelated repository under the dataset's license.

Suggested attribution: Jorge Reyes-Ortiz, Davide Anguita, Luca Oneto and Xavier
Parra, *Smartphone-Based Recognition of Human Activities and Postural
Transitions*, UCI Machine Learning Repository, 2015,
DOI 10.24432/C54G7M, CC BY 4.0. Confirm the archive's complete author/citation
notice during acquisition rather than substituting a third-party mirror.

## Leakage and what this source cannot qualify

The authors report an original 70%/30% **subject** division and provide
`Train/subject_id_train.txt` and `Test/subject_id_test.txt` for their derived
feature sets. Those feature vectors use 2.56-second windows with **50% overlap**
and preprocessing including a 0.3 Hz Butterworth gravity separation. They are
not a causal-input contract for our current estimator. Do not random-split their
overlapping windows or assume the preprocessing avoids future samples.

For a new causal benchmark, associate all raw experiments from each subject
with one partition. Read the official subject-ID files to reproduce the author
split, verify disjoint sets, and keep entire subjects/experiments/windows out of
the other partition. Reserve the test activity labels for a scorer. Choose
parameters only on the declared training partition; preserve abstention, motion
onset lag and false activation on postural transitions. Report class support
and uncertainty near label boundaries rather than an aggregate accuracy alone.

Waist mounting is a substantial transfer limitation. Standing/sitting while a
waist-mounted device stays in place is **not** someone typing, rotating a phone,
pointing it at equipment or taking notes. Transitions provide real nonwalking
body-motion negatives, but not the arbitrary periodic hand-shaking negatives
that already fool our synthetic spectral candidate. No dense position/body
orientation reference is documented, so **HAPT cannot score pedestrian heading,
floor-plan localization, carry-invariant axes or registration**. It can help
falsify an activity gate; it cannot validate the overall tracking promise.

## Acquisition observations and reproducible next task

The anonymous [current direct ZIP URL](https://archive.ics.uci.edu/static/public/341/smartphone+based+recognition+of+human+activities+and+postural+transitions.zip)
and [legacy ZIP URL](https://archive.ics.uci.edu/ml/machine-learning-databases/00341/HAPT%20Data%20Set.zip)
both answered HEAD with HTTP 200 but no Content-Length. A bounded request for
the last 65,536 bytes returned **HTTP 200, not 206**; it was closed without
reading the archive body. Direct standalone README/label URLs returned 404.
No ZIP payload or archive checksum was acquired. The 79.6 MB figure is UCI file
metadata, not a measured download. Do not claim remote ZIP-member extraction
works on this endpoint or silently let a range probe consume a whole archive.

Next bounded implementation:

1. Download the current ZIP anonymously into a scratch cache with an explicit
   byte cap slightly above the source-reported compressed size. Check HTTP
   status, actual length, ZIP CRC and a newly computed SHA-256; retain the UCI
   CC BY source notice and included documentation. No published archive hash
   was found in the inspected metadata, so an observed hash alone proves later
   identity, not independent publisher checksum verification.
2. Inspect raw README/interval labels, pair all accelerometer/gyro files, check
   lengths/finite values and settle label boundaries/units without fitting to
   activity performance. Keep gaps and unlabeled spans unknown. Declare the
   nominal index clock explicitly.
3. Build a separate **activity eligibility** replay using raw device-frame
   magnitude or other declared rotation-invariant motion features. Keep native
   body-to-world/PDF direction unavailable; do not feed raw XYZ directly to the
   existing world-axis candidate. A future source-qualified orientation model
   would be a different explicit experiment.
4. Before test execution, freeze subject partitions, causal window/latency,
   thresholds or training procedure, label-boundary exclusion and scorer.
   Evaluate moving-versus-static support, false activation on six postural
   transitions, unknown coverage and onset/stop lag. Label these results
   **waist-mounted activity evidence**, while retaining authored hand-motion
   counterexamples as a separate test tier.

This next step needs neither another owner walk nor an upstream model, service,
account or paid build. A separate dense handheld-motion/pose source is still
needed before claims about stationary annotation handling or walking direction.

## Exact evidence snapshots and verification limits

Small first-party responses were fetched directly with Python `urllib.request`
and inspected with standard-library JSON/HTML parsing. The captured source
responses live outside Git in `/tmp/walkthu-dense-motion-audit/`:

| Snapshot | Bytes | SHA-256 |
| --- | ---: | --- |
| UCI metadata API response | 66,213 | `c7514bb4cfaf2bb9deafb13715ef486a1ae4a787b707d1057704e460e0d39d77` |
| UCI dataset HTML | 229,252 | `983d57ce80d0025528fa28275751fe189b95d476a26b0e8db422dda9980c9b4f` |
| Extracted first-party file inventory JSON | 14,736 | `a723825a0186b01ba120960410750a3e2a0a65bba2151fbbce2168591315df86` |

UCI supplies a DOI and mutable HTTP metadata rather than a Git commit for this
dataset. The hashes identify these audit snapshots, not a fictional pinned
dataset revision or archive checksum. The website's own JSON `filesInfo`,
`totalSize` and `totalCompressedSize` fields produced the inventory totals above.
No billed research tool, author contact, signup, private trace or customer plan
was involved. This commit contains only this report; no code tests or physical
results are claimed. `git diff --check` is the applicable documentation gate.
