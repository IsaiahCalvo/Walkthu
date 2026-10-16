# Causal activity eligibility: fixed HARTH pilot v1

This declaration is committed before reading selected HARTH sensor/label files
or executing held-out predictions. HAPT acquisition revealed contradictory
rights (UCI CC BY 4.0 versus an included commercial-use prohibition); no HAPT
sensor performance evaluation is authorized by this protocol.

## Source and split

Use HARTH **v1.2**, author repository
`ntnu-ai-lab/harth-ml-experiments` tag v1.2, resolved commit
`4b4eefa27db111665c23c697005916703eac0a2c`. UCI dataset 779
(DOI 10.24432/C5NC90) explicitly grants the measurement dataset CC BY 4.0.
The author README has no contrary use notice. The repository's MIT software
license is separate; no upstream classifier, code or model is adopted.

This bounded pilot selects four original-release files by identifier and byte
budget, not observed labels/performance: **S024, S025, S026, S027**. Their total
author-reported CSV bytes are 73,136,530. Preserve pinned Git blob hashes and
actual SHA-256, enforce a combined 90,000,000-byte cap, and keep raw files out of
Git. Do not download the full 310 MB UCI ZIP or current 31-subject v2 release.

Training/diagnostic subjects are **S024/S025**; held-out subjects are
**S026/S027**. All trials/windows from a subject stay in its partition. The
method below is fixed, original and **not fitted**, so even training diagnostics
do not change any threshold. This is a four-subject feasibility pilot, not a
full-dataset benchmark or a population generalization result.

## Signals, clocks and limitations

Use only the lower-back accelerometer XYZ in **g**; do not use the thigh sensor,
activity label or future sample as an estimator input. The source axes are
down/left/forward and contain gravity. The estimator uses magnitude, never raw
XYZ as a world direction. No attitude/world registration, signed heading,
position or floor is produced. A back-mounted accelerometer does not qualify a
handheld phone or distinguish note taking from walking on arbitrary devices.

The CSV timestamp describes the distributed synchronized/resampled recording,
nominally 50 Hz. Parse it, preserve source identity and derive relative seconds
without claiming a captured phone-native clock or measured delivery latency.
No timezone is invented for naive source dates. Acquisition/receipt separation
cannot be reconstructed; replay follows source row order. Duplicate/backward
time, nonfinite/missing acceleration or a source gap exceeding **40 ms** clears
the moving window. A new frame/epoch has independent history. Missing labels
affect scoring only, never the estimator's state.

## Fixed candidate

1. Compute each valid acceleration magnitude in g. Average each successive
   **five samples** into a causal 100 ms block; retain **40 complete blocks**
   (four seconds). Do not interpolate gaps or pad startup.
2. At each completed block (10 Hz), center those block means and compute their
   RMS deviation. Compute normalized autocorrelation for lags **3 through 10
   blocks**, comparing overlapping past values only. Maximum correlation and
   its selected lag are periodicity diagnostics, not proven gait cadence.
3. Return `locomotion_candidate` when magnitude deviation is at least
   **0.04 g** and maximum autocorrelation is at least **0.50**.
   Return `stationary_candidate` when deviation is at most **0.015 g**.
   Otherwise return `unknown`. Startup/gaps/failures are unknown.
4. Preserve source-clock/frame/epoch provenance, raw unit declaration and
   last used sample identity. No signal's availability or periodicity is a
   calibrated confidence score. No retrospectively revised decisions.

These parameters are fixed before this pilot. No test-driven tuning,
pretrained model, additional input or imported feature extractor is allowed in
the first comparison. Periodic hand acceleration, cycling and other nonwalking
movements can satisfy the same statistics; retain those failures explicitly.

## Scorer and latency

Use source labels **1/2/4/5** (walking/running/upstairs/downstairs) as pedestrian
locomotion positives. Treat **3/6/7/8/13/14/130/140** as separate known negative
classes; shuffling and cycling deserve explicit false-activation reporting.
Other/missing labels remain unscorable. Labels never enter `accept`.

For the primary per-query class metrics, exclude a **one-second guard on both
sides of every contiguous label interval** and recording/gap boundary. Report
counts, candidate activation rate/recall on positive classes, false activation
by each negative class, stationary-candidate rate, unknown rate, and the number
of boundary/unlabeled exclusions. Unknown is not silently counted as a correct
negative or removed from positive recall denominators. Keep per-subject results
and pooled counts for both partitions.

Separately score onset/stop lag without the boundary guard: at an observed
negative-to-positive switch, time to first `locomotion_candidate`; at a
positive-to-negative switch, time to first non-locomotion output, including
unknown. Search only within that new segment and at most **10 seconds**;
report misses as censored counts, not dropped examples. Do not score recording
starts or switches across missing/invalid source data as observed transitions.
The four-second window plus at most one 100 ms output step gives an explicit
causal lookback and output cadence, not a universal four-second detection bound.

## Required checks

Tests cover rotational invariance, identical periodic hand/walk inputs,
nonperiodic and stationary controls, exact startup/block timing, future-prefix
invariance/snapshot immutability, unit/frame/clock changes, missing samples,
nonfinite/extreme finite arithmetic, parser malformed rows, label isolation,
subject disjointness, class metrics and censored onset/stop events.

Real outputs must be saved as aggregate JSON only, with exact input hashes,
source/protocol/code revision, method configuration and evidence limits.
Existing authored hand/alias/transient controls remain a separate evidence tier.
