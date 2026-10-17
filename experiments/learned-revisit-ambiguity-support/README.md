# Exhaustive match support, with unchanged predictions

This opt-in diagnostic observes the frozen NCLT magnetic matcher. It does not
change matching, enrollment, grouping, thresholds, labels, application behavior,
or authorization to correct a location. No cached sensor/reference replay has
been performed for this implementation.

`observer.py` checks the exact five original/transitive source files before
executing their checked bytes. Four uniquely asserted insertions copy primitive
metadata at the actual query, directional comparison and grouping sites. The
transform must reverse to the original bytes exactly. The old files remain
untouched. Both directions are retained even when the safe envelope prunes DTW;
such a distance is explicitly not computed, rather than a fabricated score.
Actual finite distances/bounds use binary64 hex. Every actual index alternative
is identified with source/temporal eligibility. Every threshold-matched group,
sequential grouping edge, additional interval-overlap edge and original result
is recorded. A cap or callback failure aborts, rather than silently truncating.

`predictions.predict_compare` runs one original baseline pass and one observed
pass on the same rows. It compares every status/winner/raw anchor/direction and
actual returned binary64 distance, plus all original counters and split metadata.
It can additionally require exact equality with the historical sealed prediction
metadata. These are two diagnostic passes, not independent additional queries.
Neither function accepts reference coordinates or a reference filename.

`SupportObserver.seal` reconciles the observed actual index/query scope against
the unchanged reference adapter's sealed batch, including low-information
abstentions which never call `Index.query`. It durably writes predictions and
support before producing a hash-bound reference-access handle.
`summarize_reference_support` verifies persisted support and the exact batch
again before invoking the reference factory. It labels all queries using the
unchanged adapter and checks all pairs of matched alternatives within each
group. It does not infer positive revisits from overlapping envelopes. Missing
full-window reference coverage stays unknown.

An authored A[0,8], B[6,14], C[12,20] second chain retains the original single
candidate and both grouping edges. In a separately authored trajectory A and C
are 20m apart while B spans both; the reducer reports that separated alternative
pair. This demonstrates the diagnostic's ability to expose ambiguous support.
It does not establish the cause of any of the 37 old real false candidates.

## Actual authored checks

Run `python experiments/learned-revisit-ambiguity-support/run_controls.py`.
The runner uses CPU1, a 512MiB address-space limit, one BLAS thread, a 60s whole
bound with 10s cleanup reserve, a verified pre-spawn child subreaper and a 0.5s
best-effort resource watcher. The shared 15GiB check uses anon+shmem+kernel,
with explicit own/other-node/safety growth allowances; it is no OS reservation.
All 21 controls passed, including source drift, reversible derivation, direction
and winner ties, reverse anchors, safe pruning, extreme finite inputs, causal
boundary, disconnected/transitive groups, low-information denominator, hard
output/direction caps, persisted-seal corruption, full two-pass parity and
all-alternative reference reduction. Earlier 17/19-control successful checkpoints
are retained separately; they do not qualify the later source by themselves.
See `results/actual-controls.json` for exact hashes and limits.

## Prospective real run remains held

`PLAN.json` freezes the next experiment's source/input/denominator policy. The
actual 1,374-query cached run requires the parent's separate runtime release.
Raw vectors, reference coordinates, per-window times, scores and full support
metadata remain external. Git receives only source, authored logs and aggregates.
The old 950 low-information/277 ambiguous/40 candidate/107 no-match statuses,
171 training windows, 1,127 nominal provided-reference negatives and 37 old false
candidates remain historical unchanged evidence, not a new result.

The official reference uses LiDAR/RTK/odometry and is independent of magnetic
matching, but has unreported clock/origin/physical-error bounds and shares inertial
hardware. The unchanged 8m full-window envelope criterion defines a benchmark,
not physical truth or population false-positive rate. No RTK solution-quality
assumption, survey, offset fit, threshold tuning, new label interpolation policy,
heldout training, paid service or automatic fix is introduced.
