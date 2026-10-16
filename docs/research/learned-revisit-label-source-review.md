# Revisit reference-label source review

The cached NCLT reference can support a **new, explicitly cross-modal provided-
trajectory benchmark**. Zero exact covariance/pose joins is a sampling-grid
mismatch, not evidence of an epoch/unit/parser error or absence of a reference.
The original exact-join result and its failed/unknown graph tier remain intact.
This review does not turn published poses into bounded physical truth or create
an independent-trial population false-positive estimate.

## Actual timing inspection

One timestamp-only pass completed in **8.906196 seconds** under a 20-second cap.
It read the first CSV column and counted columns in the cached 115,860,468-byte
pose file and 457,841-byte covariance file. No pose or magnetic values were
parsed, no matcher/scorer was replayed, and nothing was downloaded.

- 835,469 pose rows have seven columns; 1,297 covariance rows have 22 columns.
  Every timestamp is integral decimal text, strictly increasing, below 2^53.
  Exact Decimal parsing and `int(float(text))` disagree on **zero** rows.
- Exact timestamp joins remain **0/1,297**. The first covariance stamp is 7,171
  microseconds before the first pose stamp; the remaining 1,296 are bracketed.
- Nearest pose offsets range from 1 to 6,013 microseconds, upper median 1,747.
  Nearest-past ages range from 1 to 11,939 microseconds, upper median 3,390.
  Their containing pose brackets span 1,141–16,526 microseconds.
- Across the full pose file, positive timestamp intervals span 1,000–60,883
  microseconds. The covariance intervals span 3.400–58.001 seconds. These are
  different sample schedules in the documented common UTIME clock.

These observations do not estimate or correct a clock offset. Small differences
in recorded timestamps are not measured synchronization error. The aggregate
and source identities are in `learned-revisit-label-source-review.json`.

## What the primary sources establish

1. Official [read_ground_truth.py](https://s3.us-east-2.amazonaws.com/nclt.perl.engin.umich.edu/python/read_ground_truth.py)
   says high-rate poses are interpolated using odometry between graph nodes
   about every eight metres, identified by covariance timestamps. The example
   explicitly evaluates `interp1d(..., kind='nearest')` at covariance timestamps,
   calling interpolation a convenience. Exact row identity is **our former
   tier's policy**, not the author's documented requirement. The example needs
   explicit out-of-range handling for this cache's first covariance stamp.
2. The [NCLT paper](https://robots.engin.umich.edu/nclt/nclt.pdf), §5.5, says one
   computer timestamps all sensors, with documented synchronization methods.
   §7 defines 16-digit UTIME microseconds since the UNIX epoch. Table 8 describes
   magnetic fields in Gauss; the timestamp parser's integer-microsecond contract
   agrees with the actual files.
3. Paper §6 describes a multi-session graph using lidar scan matching and RTK
   GPS, with odometry interpolation between nodes. §4 and equation 10 describe
   wheel/FOG prediction and IMU roll, pitch and angular-rate updates. They do
   **not** describe magnetic sequence matches or magnetic place labels entering
   the graph. Calling every reference "mag-derived" would be unsupported.
4. Instrument errors are not statistically independent merely because the
   reference is cross-modal. The IMU internally filters its signals (§2.2), its
   proprietary internal cross-coupling is not established here, and graph
   odometry shares inertial hardware. Absolute pose, timing and interpolation
   error bounds remain unreported. The covariance is not a guaranteed error
   envelope or proof of a three-sigma bound.
5. Source Table 4 does provide body-to-sensor transforms, including Microstrain
   and RTK origins. The previous evaluator did not apply them. A body-position
   benchmark must name that origin; it must not silently call it the exact
   magnetometer sensing-element trajectory or invent a lever-arm error bound.

The corrected distinction is **cross-modal, not explicitly magnetic-feature
derived**, while retaining source correlation and unmeasured errors. Independent
label construction means the new adapter reads pose/covariance only and never
magnetic values, candidate scores or learned features. It does not imply that
the physical sensors or repeated query windows are statistically independent.

## IPIN remains sparse, for a different reason

The cached IPIN [organizer package](https://doi.org/10.5281/zenodo.17087349)
README describes 51 evaluation points. The technical annex, "Dataset types",
explicitly warns that movement between POSI landmarks is not guaranteed linear
and test movement can visit unknown areas. Its app and sensor timestamps are
different references (annex p.4); the existing native-clock replay joins each
endpoint to app time by observation identity rather than fitting epochs.

The saved 106/85 native candidate pairs have no independent sparse labels near
both endpoints under the existing rule. Interpolating paths between these
landmarks cannot manufacture complete-window negative labels. NCLT's dense
provided trajectory therefore offers a different viable benchmark; it does not
repair IPIN's missing path labels.

## Next executable task, before any replay

Implement a separate stdlib adapter under
`experiments/learned-revisit-reference-labels/` and freeze its policy in source
before reading pose values. Keep the existing evaluator and historical results
unchanged. Root authorized source and light authored controls separately.

- Keep the original chronological training split, feature policy, whole-window
  30-second separation, near/far cutoffs (3/8 metres), and query-before-enroll.
  Do not enroll held-out windows or select a seed/session/cutoff from outcomes.
- Construct labels only after **all** causal predictions complete. Label input
  has no magnetometer columns or candidate-score fields. Official nearest
  correspondence is a new approximation tier, not a retroactive exact join.
- Preserve both pose bracket timestamps and rows' identities. Reject missing
  boundary brackets, nonfinite positions, nonincreasing time and gaps exceeding
  the existing 100,000-microsecond reference availability bound. Do not fit an
  offset, relabel units, extrapolate the first covariance node or substitute a
  future pose into the model. Offline reference interpolation is explicitly
  distinct from causal prediction inputs.
- For an entire query window and every eligible enrolled window, form bounding
  envelopes of the **provided trajectory** including boundary brackets and all
  interior reference points. For a declared piecewise-linear reference, line
  segments stay inside those envelopes. Declare a non-revisit only when every
  query/training envelope is separated by at least the unchanged eight metres.
  This conservative test may abstain; endpoint-only distances do not suffice.
- Include every complete held-out query, including low-information/no-match/
  ambiguous abstentions. Unknown training coverage blocks the query's negative
  label. Publish nominal reference-defined negatives separately from physical
  truth, covariance quality and missing timing/origin error bounds. Population
  FPR, hardware relocation and automatic-fix authority remain unknown/false.

A future single fixed cached replay can use a 300-second whole-attempt cap, with
all feature outputs external and label access afterward. No such replay is
authorized or performed in this review. Direct NovAtel RTK is also present in
the already-cached sensor archive and is a possible later instrument-separated
cross-check; no RTK bodies were extracted/read here and no extra session or
download is proposed now.

NCLT credit: Carlevaris-Bianco, Ushani, Eustice (2016), DOI10.1177/0278364915614638.
Dataset [ODbL1.0](https://opendatacommons.org/licenses/odbl/1-0/), contents
[DbCL1.0](https://opendatacommons.org/licenses/dbcl/1-0/); no raw or derived pose
database is published. The timestamp-only transformation reads column 1 as
Decimal→integral microseconds, counts syntax/intervals, and uses bisect on those
integers; `experiments/nclt-magnetic-reference/audit_join_timing.py` supplies the
existing machine-readable timing method. IPIN is CC BY 4.0, Joaquín
Torres-Sospedra et al.; neither dataset is relicensed as code.
