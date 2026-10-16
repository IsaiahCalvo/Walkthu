# Speed and reverse magnetic recurrence stays provisional

A bounded forward/reverse dynamic-time-warp candidate now runs causally on the
existing public Android recordings, starting with fresh state at the first
explicit fix time. It recognizes an authored local-speed warp that the original
fixed-index distance rejects, and preserves the correct old START endpoint for
a reverse approach. **These capabilities do not qualify location corrections.**
An authored distinct-place signature still passes both magnetic and radio gates.

The separately frozen [protocol](../../experiments/magnetic-speed-reversal/protocol.md)
SHA256 is `c848266ce326bfe6cb501668cc5014878100018d337270a1dac685d69b9a3a99`.
It was recorded and sent to the coordinator before public data access. The
baseline implementation and every threshold remain unchanged. This is a new
candidate, not a claimed reproduction of a proprietary product.

## Exact inputs and temporal boundary

Both complete IPIN 2025 Track 3 logs use the already-local archive SHA256
`120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77`.
Credit Joaquín Torres-Sospedra et al., CC BY 4.0,
[DOI 10.5281/zenodo.17087349](https://doi.org/10.5281/zenodo.17087349).
Trial members are `IPIN2025_T3_ScoringTrial03.txt` and
`IPIN2025_T3_ScoringTrial04sorted.txt`, with separate corresponding GT CSVs.
Raw records, vectors, radio identifiers, coordinates and paths stay outside Git.
The derived result identifies original sensor members and all implementation
inputs by SHA256, without copying their contents.

The first reference TIME ONLY stands in for the user pressing I am here. Every
previous observation, including Wi-Fi, is withheld. Neither detector receives
positions or floors. A fresh detector and radio history are constructed for
each method. The shared loader sorts receipt timestamps, so this runner first
audits original source-line order and refuses any receipt regression; it does
not silently accept a rearranged source stream. Native sensor time drives
windows; receipt and native columns remain separate raw text in local context.
No clock mapping or sensor calibration epoch stability is invented.

The same retained rows feed both methods. Only after candidate generation does
the independent existing endpoint scorer inspect references, using +/-1 second
at both endpoints, <=3 m same-floor compatible, >=8 m or different floors
conflicting, and all other cases indeterminate/unknown. Reverse recurrence
pairs current END with old START; the old-end label/radio context is never
substituted. No truth-selected feature audit is presented as online recall.

## Implemented method and limits

The new code reuses baseline validation, segmentation and information gates:
16 samples, 0.5-second cadence, four-sample stride, 1.5-second maximum gap,
30-second whole-window separation, >=1 uT population standard deviation and
>=3 uT span. Only informative prior same-provenance windows are indexed; query
precedes enrollment. Multiple separated matching episodes abstain. One temporal
episode is not proof of one physical place; overlapping windows remain correlated.

Both forward and reversed prior signatures are evaluated using an endpoint
monotone DTW path inside a four-sample Sakoe-Chiba band. Cost minimizes summed
squared absolute-uT difference; the displayed RMS normalizes that chosen path,
not an asserted optimal average-cost path. The threshold stays 1.5 uT. No
mean/scale normalization or label fitting is used. A 124-cell bound per direction
and 1,024-window FIFO give at most 253,952 visited cells per emitted query;
pruning can reduce that work. This is bounded local-warp tolerance, not arbitrary
speed or whole-route invariance. Python replay time does not qualify phone CPU.

Past radio context is captured at each event, bounded to 4,096 sample contexts
and 1,024 start/end window anchors. The unchanged strongest-12, >=-85 dBm,
trailing-five-receipt-second Jaccard>=0.5 gate corroborates observations only.
Eviction is explicit. A new reverse-anchor fixture proves that old START radio
is used even when old END has a different observed AP set. Future radio cannot
change prior decisions. Nothing connects to Wi-Fi or adds an iOS scanning API.

These are **detector/index and context FIFO bounds**, not a fully bounded
streaming pipeline. The offline runner materializes all public input events and
retains emitted decision identities for hashing. The reused baseline radio
helper prunes expired IDs on magnetic snapshots, so a Wi-Fi-only gap could
accumulate older IDs before the next magnetic event. Before a runtime adapter,
add explicit radio capacity with unknown-on-overflow and streaming output; do
not count a truncated AP set as valid corroboration. The baseline remains
unchanged and this experiment is not connected to the tracking runtime.

## Executed paired full-log results

| Trial | Emitted windows, both methods | Baseline candidates / radio pass | DTW candidates / radio pass | DTW forward / reverse | Ambiguous baseline / DTW | DTW / total wall with load |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 03 | 836 | 97 / 9 | 70 / 6 | 41 / 29 | 147 / 469 | 27.56 / 45.49 s |
| 04 | 843 | 70 / 2 | 59 / 1 | 27 / 32 | 73 / 538 | 26.19 / 38.93 s |

Both complete first-fix runs stay inside the predeclared 120-second per-trial
wall budget. No fallback or replay failure occurred. All 61.5 seconds of source
preparation are excluded; retained observations are 555,893 and 524,234, including
83,920 and 84,584 magnetic readings. Baseline candidate counts and radio outcomes
exactly reproduce the immutable first-fix baseline. Every emitted DTW pair,
including its radio-passing subset, remains unscorable because independent
references are missing near one or both correctly chosen endpoints. There is
**no measured false-positive rate, recall or accuracy gain**.

Both methods emit the same window counts and low-information abstentions.
DTW resolves fewer single-episode candidates while substantially increasing
ambiguity. That is compatible with a looser matcher finding more past episodes;
it does not establish which candidate is correct. Zero causal overlap violations
and zero missing anchor contexts were observed. Sample-context FIFO eviction
occurred 79,824/80,488 times as expected, without losing the retained window
anchors. There were no original receipt-order regressions or invalid native
clock resets. Source calibration epoch stability remains unverified.

An initial complete replay and a corrected-arithmetic replay also completed,
then the final guarded replay reproduced **all candidate decision identity
hashes, aggregate counts, baseline outputs and sparse outcomes exactly**.
Timing varies with shared cloud CPU. Source, protocol and archive consistency
checks pass. These repeated executions are software reproducibility evidence,
not independent visits or device validation.


## Validation and retained failures

Twenty-two new Python checks and all 65 unchanged magnetic baseline checks pass.
New checks cover forward/local-speed/reverse observations, raw timestamp and
frame identity, reverse radio anchor, future radio and causal-prefix invariance,
query-before-enrollment, nearby-time exclusion, episode ambiguity, constant and
calibration/gap/invalid-clock abstention, excessive warp, numeric overflow and
bounded history, frozen-protocol rejection and post-worker source tamper rejection.
The separate synthetic scorer calls the intentionally identical
signature at two distinct places conflicting, while magnetic and radio both
pass. This is an explicit failure of identifiability, not a measured real-world
false-positive rate.

An adversarial huge-finite-value check initially raised Python `OverflowError`
from exponentiation. Multiplying the difference by itself instead saturates to
infinity and safely prunes; a regression passes. No threshold changed. A tuple-order comparison optimization matches the prior
DTW function exactly on 1,000 deterministic authored pairs (seed 721912), including
distance, chosen path length and visited-cell count; this is software evidence. The final
public replay uses the corrected source, with hashes in the result manifest.
An initial FIFO-capacity fixture was manually interrupted because it performed
unnecessary quadratic matching; it now exercises 1,030 complete visits with
distinct explicit frame identities, preserving the capacity test while avoiding
unrelated comparisons. No failed assertions or public replay failures are hidden.

This isolated checkout has no installed JS dependencies; only experiment paths
changed. `npm run verify` and physical device tests were not run here. Python
syntax compilation also passes. The result and validation manifests record exact
commands, source checksums, execution environment, actual budgets and limitations.

## Decision and next executable task

Keep this code in the replay lane. Do not feed its candidates to position,
floor, registration or automatic calibration. More flexible sequence matching
can create more unresolved aliases; radio is not independent place proof.
Next use a permitted dataset with dense independent pose and magnetic observations
to evaluate matched enrollment/verification visits and the known false-match
controls, before considering a runtime adapter. Keep the current thresholds and
first-fix baseline frozen rather than retuning against these same sparse logs.
The ongoing camera/causal estimator work can advance independently; this lane
adds no owner-walk dependency and changes no app, schema, phone lab, QR or deploy.
