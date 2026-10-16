# Causal source-cadence activity admission v1

Frozen before this lane opens selected sensor/label rows or computes new 20Hz
metrics. Existing historical 50Hz HARTH results and source implementations were
read to identify the cadence mismatch. All four subjects and their old held-out
partition are therefore known regression inputs, not an untouched new validation
set. No label-driven threshold selection or repeated held-out tuning is allowed.

## Scope, inputs and rights

Own only this experiment and its separate report. No application/shared/lab/QR,
production, dependency, source-cache, inbox or capture changes. No downloads,
paid services/AI, customer upload, required survey or new owner walk. Current
parent V4 has exclusive execution: source preparation only until explicit release;
no tests, imports, replay or full data/SDK/source-closure hashing during that hold.

HAPT is NOT an evaluation input: the actually acquired archive prohibits
commercial use, contradicting the site grant. Do not choose the convenient terms.
Use the already cached HARTH v1.2 four files only, source tag commit
4b4eefa27db111665c23c697005916703eac0a2c, CC BY4.0 (separate MIT author code).
Attribution: Logacjov, Bach, Kongsvold, Bårdstu and Mork, HARTH, Sensors2021,
DOI10.3390/s21237853; UCI DOI10.24432/C5NC90. No upstream trained model imported.
Existing source hashes/bytes are checked on eventual replay, never redownloaded:

| Subject | Role (unchanged) | Bytes | SHA256 |
|---|---|---:|---|
| S024 | diagnostic | 16722098 | a1788db2dc0b74b180575ea529fe6a78b704fbbea4a021cd3aea1fb22df30056 |
| S025 | diagnostic | 21695989 | 1768410a124abc54df63971050463eca773fee4b36cc429c05aeed8f7867d5d6 |
| S026 | original held-out regression | 18844878 | f777c7594c717692a218ea5f01169552b2ee894ffc3ff6da09cca22407955877 |
| S027 | original held-out regression | 15873565 | 8a741a8502a3bed0250c54db0e36abc9cef8a145ca5b831b328b016c19b08251 |

Cache /workspace/scratch/harth-activity-data; combined73136530bytes,90MB cap.
Raw CSVs, input/decision/activity sequences and raw source timestamps remain
outside Git/messages. Candidate receives only whitelisted lower-back XYZ in g,
gravity included, original raw row index and exact source timestamp/scope. No
thigh, label, yaw, floor, equipment, map or user browsing input. Labels enter only
a separate scorer after predictions finish. Private phone data is NOT opened or
replayed in this stage; existing aggregate says configured50ms/~49.793ms median,
not a measured hardware ceiling or a qualified native clock/carry contract.

## Separate genuine20Hz and derived20Hz contracts

Original five-sample/40-block HARTH candidate stays immutable. Its40ms gap gate
cannot admit ordinary50ms phone callbacks, and five20Hz samples would mean250ms,
not100ms. Never relabel20Hz as50Hz or upsample it to manufacture observations.

This new candidate has fixed declared profiles20Hz or50Hz. Genuine20Hz input is
passed directly with untouched source clocks/frames/indices. A different public
adapter derives a20Hz RETAINED-SAMPLE regression stream from the50Hz CSV. Anchor
schedule at the first valid source sample, then every50000000ns. When an observed
raw sample reaches/passes a schedule target, select the latest actual sample at
or BEFORE that target, maximum age20000000ns. Preserve selected raw index/time,
scheduled target and current source-domain availability separately. Do not
retimestamp selected samples, use future-nearest interpolation, repeat one raw
sample for multiple targets or emit unbounded catch-up. Raw gaps>40000000ns,
rollback/duplicate/index or scope changes clear selection history and increment
an ADAPTER continuity epoch without replacing the raw clock/frame/epoch.
Resampling emits at most one selected sample per ordinary raw callback; any
catch-up needing more than one target is unknown/reset, not padding.

At nominal50Hz the retained raw intervals alternate40/60ms, schedule20Hz and
possible source-domain availability lag differ. Those exact distinctions must
be reported. This is causal point retention without a claimed anti-alias filter
or reconstruction theorem. A downsampled body-mounted source does NOT qualify
native20Hz hardware, acquisition clocks, sensor filtering, handheld carry or
cross-device performance. Unknown source-to-session mapping remains null.

## Fixed causal time-bin method (same rule at both rates)

Accept only bounded explicit source-clock/frame/epoch strings, original integer
sample indices, canonical nonnegative signed-int64 decimal nanosecond timestamps,
finite three-axis g acceleration including gravity. Source clock kind must be
explicit distributed-recording or native-source; receipt-only/nominal-index/
unknown clocks return unknown and cannot qualify acquisition cadence. That source
claim is a conditional input contract, not actual hardware attestation. No world
frame or captured acquisition/receipt pair is inferred. Native availability time
may be unknown; do not invent it from receipt time.

Profile interval admission is fixed20Hz:[30,70]ms,50Hz:[12,28]ms. These are
predeclared engineering tolerances, not trained reliability thresholds. A gap
>2nominal periods (100/40ms respectively) or any out-of-profile interval clears
the window; gaps and mismatch remain separately counted unknowns. Retain strict
per-scope time/index watermarks across failures. No silent source rewind; at most
8distinct scopes, each identifier<=128characters; overflow requires a fresh
candidate. Reject malformed/untrusted extras without deep-copying caller objects.

Anchor100000000ns half-open bins at the first valid sample after reset. Mean
acceleration MAGNITUDE per completed bin, using only samples in that bin. Close a
bin only when a subsequent actual sample reaches its end. The closing sample
belongs to the next bin, not the completed result. Keep exactly40complete bins
(four source-clock seconds), no startup padding or skipped/empty-bin filling.
At most10samples per bin; overcapacity/empty/skipped bins are unknown/reset.
Require40-bin observed sample totals64..96for20Hz or160..240for50Hz before
returning a cue. These are observed delivery/cadence checks, not proof of all
physical acquisitions. A nominal exact stream uses80or200samples respectively.

Compute centered RMS of those40unweighted bin means and normalized overlap
correlation at fixed lags3..10bins. Exactly preserve original thresholds:
stationary_candidate if deviation<=.015g; locomotion_candidate if deviation>=.04g
and maximum correlation>=.50; otherwise unknown. No fitting, threshold tuning,
learned classifier, future smoothing or retrospective decisions. Finite input
can overflow derived arithmetic: report unknown/reset, never nonfinite JSON or
an invented sensor ceiling. Fixed tie handling chooses the first lag.

Each output preserves actual query/availability and last USED raw sample scope,
raw timestamp/index and adapter epoch, the derived window interval and count.
The current closing sample is not falsely counted as used. Units/gravity remain
explicit; acquisition/session mapping, walking heading, displacement/position,
floor, native hardware qualification and physical stationary proof stay null.
A candidate never authorizes movement, proves walking or clears tracking loss.

## Fixed comparison and independent labels

Run three frozen methods: original50Hz sample-count reference, new50Hz time-bin
method, and new20Hz retained-sample/time-bin method. Do not feed genuine20Hz to
the old candidate in a way that disguises resets; a short authored mismatch
control must show the old40ms reset behavior. Primary new50/20 comparison uses
matching100ms source-clock query bins within each source segment. Count unknown,
startup/reset, unmatched queries, all source rows and malformed/boundary exclusions
explicitly. Old50Hz query phases differ (block ends .08,.18,...); report it as
historical/reference context, not falsely paired identical target times.

Keep original labels1/2/4/5positive and3/6/7/8/13/14/130/140separate negatives;
other/missing labels unscorable. Preserve original1second guard at BOTH ends of
contiguous label/source intervals. The four-second window can straddle a label
boundary beyond that guard; do not call guarded queries pure-activity windows.
Report per-subject and pooled support, activation, stationary and unknown counts,
per-class false positives, paired50/20 disagreements and query lag/availability.
Keep diagnostic S024/S025 separate from S026/S027; no retuning after either split.
No newly independent validation/generalization or handheld-gait accuracy claim.

## Authored controls and execution bounds

Before any source replay, author checks for exact4s bin closure/used-source identity,
50/20time admission,40/60ms retained intervals, past-only target selection,
future-prefix invariance, gap/rollback/duplicate/scope/unit/gravity/unknown-clock
failures, bounded contexts/bin/magnitude overflow, immutable snapshots and label
isolation. Include stationary, actual authored direction turn with unchanged
magnitude, pure phone yaw changes, periodic hand/walk byte-identical signals,
DC/handling pulse and18Hz-at20Hz alias counterexample. No heading or movement is
allowed from activity in any case. Synthetic aliasing is not observed phone
anti-alias behavior. Preserve failures; do not select a nicer result.

Prepared commands remain unexecuted until source freeze/independent review and
parent's explicit serial lease. New standard-library candidate/parser/scorer only,
no dependencies/downloads. Declared later unit/control phase<=60s; public fixed
four-subject replay+scoring<=240s inclusive source hashes/parsing/cleanup, -j1,
with persistent pending/failed/complete receipts and cumulative failed costs.
Raw input/decision rows external, stage artifacts<=256MiB, each<=32MiB, reserve
1GiB. Only source, input/source hashes and derived aggregate evidence enter Git.
No application verify while root's V4 exclusive application gate is active.

## Pre-data source-review amendment

See amendment-source-review.md. Initial572e880/source5cec53c5 and independent
initial review remain preserved before any target data/execution. Exact raw
clock/frame/raw epoch/clock kind and [window_start,window_end)/query identify
primary actual window pairs; each method's distinct first/last used source and
adapter/candidate segments are retained and validated, not forced equal. Warmup,
reset, one-sided and scope/window mismatch stay explicit.

A separate observed-source100ms evaluation schedule supplies UNKNOWN coverage
when admission has no usable cue. It does not fabricate feature samples, bins or
measured windows, and does not recreate a sealed candidate. Label support includes
these UNKNOWNs. A cue available only after the original evaluation callback/index
cannot backfill that earlier query. Actual full-window pairing is distinct from
coverage counts. Raw watermark scopes exclude derived adapter epoch; raw monotonic
time/index still cannot rewind across a derived window reset. At most8raw scopes
remain; ninth seals UNKNOWN permanently. Nonzero(.3,.4)→(-.4,.3)turn controls
replace the no-op lateral rotation; identical hand/walk ambiguity remains separate.
No numeric classifier/window/gap threshold, split or physical qualification changes.
