# Causal learned-window revisit qualification

This implementation exercises the **actual existing magnetic window-learning
detector**, with unchanged defaults, against a strict train/held-out boundary.
There is no neural model or embedding artifact in the existing path. It adds no
position, heading, floor or automatic correction API.

`FrozenHoldout(cutoff_s)` must receive a cutoff fixed before generation. Inputs
strictly before it enroll; after it, the original baseline matches only the
frozen training deque. Because the original API always enrolls, the adapter
uses a pinned private deque snapshot, restored after every validation call.
The exact original source digest is mandatory. A crossing window is excluded;
it never enters the frozen index or the held-out query denominator. The wrapper
does not alter matching thresholds, sampling, information checks, ambiguity or
the 30-second whole-window separation. Its 2,048-query cap fails explicitly
rather than silently dropping outcomes. Training outputs are enrollment-only.

Close generation before calling `score_closed_holdout`. The scorer accepts full
independent place intervals separately. A non-revisit query needs a label for
its entire window and **every eligible frozen training window**. Missing old
labels, partial/sparse endpoints, clock-scope mismatches, overlapping conflicting
labels and source-correlated proxies stay unknown. All complete held-out query
windows count, including low-information/no-match/ambiguous abstentions. A false
candidate fraction among fully labeled negative queries is conditional, not a
population FPR; overlapping windows and repeated episodes remain correlated.

The authored same-signature/different-place counterexample deliberately remains
a false candidate. A second held-out visit does not become newly learned data;
the unmodified continually learning baseline becomes ambiguous on this fixture,
while the strictly frozen index still returns the original false alias. No
gate suppresses this failure after seeing its label. These are synthetic
mechanics/alias controls, not actual public-route labels or a phone result.

Run the small checks (standard library only, no source archive extraction or
replay). Existing raw data are never copied into this experiment:

```sh
python3 -m unittest discover -s experiments/learned-revisit-qualification -p 'test_*.py' -v
python3 experiments/learned-revisit-qualification/check_cached_evidence.py --output /tmp/revisit-label-readiness.json
```

The cache checker reconciles saved real IPIN/NCLT aggregates, hashes only the
small already-cached sparse-label/covariance files and abstains. It does not
hash/read the large magnetic or pose files, open archives or claim fresh whole
cache verification. IPIN's 191 native-clock emitted pairs have zero independent
endpoint-scored pairs; full-window non-revisit coverage is therefore unavailable.
NCLT's frozen 40/40 conflicts use an odometry-correlated dense proxy; none joins
an exact graph timestamp. Neither supplies independent public false-positive
qualification. The missing evidence is saved as a machine-readable result.

Next usable experiment requires a predeclared independent full-window negative
universe with provenance and episode separation. No new dataset, label fitting,
threshold change, extra phone walk or download is part of this change.

## Actual bounded checks

`python3 -B experiments/learned-revisit-qualification/run_checks.py` passed all
18 controls and the cached-evidence check in 0.890 seconds of its 20-second
cap. Both child exits were zero, their groups absent, and the Python/baseline
source hashes unchanged. The authored result preserves two false candidates
among two complete negative query windows, with no automatic correction.

The initial run exposed four missing-zero-field errors when all labels were
unknown; the scorer now emits explicit zero denominators. That initial failure
log is retained (its shell scaffold printed the log rather than propagating the
unittest exit, so the unittest exit code was not separately recorded). An earlier
successful corrected check is also retained under `results/history`; the final
repeat clarified that small label files were read only to hash bytes, rather
than saying no coordinate bytes were read. No source signal/pose rows were
parsed and no public feature or scoring replay was performed.
