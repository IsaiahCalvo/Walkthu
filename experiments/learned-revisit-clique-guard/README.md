# Complete overlap clique: a separate research confidence guard

This code is frozen before reading candidate-level reference labels. It is not
the original classifier, an application default, or a location-correction API.
Actual saved-support evaluation is still held. Controls are authored intervals
and serialized fixtures only; their execution status is recorded separately.

The original matcher source SHA 1acfc116… joins source-ordered threshold matches
when `next.start_us <= previous.end_us`; equality joins. It returns a candidate
when those adjacent edges make just one connected component. A chain A[0,8],
B[6,14], C[12,20] is connected while A and C do not overlap.

The NEW criterion uses that **exact original closed-interval relation for every
pair**. For intervals this is equivalently `max(start_us) <= min(end_us)`. No new
distance threshold, temporal tolerance, learned rank, fraction, duration cap,
reference label or fitted parameter is introduced. A complete clique retains only
the original software hypothesis; a non-clique withdraws confidence with reason
`non-clique-temporal-support`. Missing/corrupt/foreign/incomplete accounting is
unknown. Original abstentions never revive. The original status, selected ID,
direction, raw anchor, query denominator and all raw support remain unchanged.

The existing aggregate found four accepted candidates whose same-component
training alternatives have full-window provided-reference separation >=8m. Such
separated full-window envelopes cannot have overlapping source-time intervals
under the provided trajectory; those pairs therefore demonstrate why the exact
clique criterion is meaningful. Their IDs and candidate-level reference labels
have not been inspected to select this policy. This is **development research
on already observed data**, not independent heldout validation or a claim that
four, or all 37, old false candidates are fixed. Singleton/overlapping magnetic
aliases can still be false. Clock/origin/trajectory error bounds remain unknown.

`guard.py` accepts exact window metadata and complete original group membership,
not scores or coordinates. It checks source scope, source order, frozen cutoff,
original 30-second eligibility, current/winner identity, duplicate/foreign IDs and
single-component consistency. Unknown counts are null, never invented zeros.

`saved_support.py` is the prospective hash-bound adapter. It reconciles all
direction records, actual index/eligibility, source intervals, original grouping
and interval-overlap edges, results and explicit low-information records with
the complete saved prediction batch. It rejects truncated/foreign support rather
than silently shrinking denominators. It does not invoke DTW, the classifier or
any reference function.

`evaluate_saved.py` will classify all 1374 saved queries using all 171 original
training alternatives, then durably seal new decisions before any future label
join. Its only inputs are the admitted prediction/support hashes; no reference
path is configured. It must run inside the parent's bounded source/resource/
ownership wrapper. The source worker's cooperative 50-second check is not an OS
hard quota; the external 60-second owner/actual exit is mandatory. Raw decisions
stay in a NEW external namespace and only aggregate counts may enter Git.

The meaningful 24 authored controls cover transitive chaining, complete cliques,
equality versus one-microsecond non-overlap, singleton limits, preserved original
abstentions, missing completeness/groups/winner, duplicate/reordered/foreign IDs,
mixed clocks, cutoff/causality, malformed exact timestamps, rejection of reference/
score fields, input immutability, whole input hashes, missing directions/results,
fabricated edges and preservation of low-information queries.

The separately frozen controls wrapper reuses the already checked v4 owner. It
requires a fresh memory/storage/OOM admission and an explicit active full-gate
growth reserve, or explicit root-declared inactive mode. No controls or actual
saved-support execution is implied merely by this source freeze. No paid tool,
new dataset, private trace, survey, autoFix or native/app/default change occurs.

Frozen controls command (root-selected active-gate3GiB allowance shown; root must approve a fresh lease or explicitly declare inactive mode):

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -B /workspace/scratch/generic-web-cache-admission/experiments/learned-revisit-clique-guard/controls-wrapper/run.py --execute-controls --expected-plan-sha256 b39336398f185f18c9092dc513988e3eb8e743d4a5ab63ebea4cc71c8bb22c69 --full-gate-growth-reserve-bytes 3221225472 --full-gate-reserve-basis proposed-root-active-gate-remaining-growth-3GiB
```

Frozen saved-support command, still held (zero requires root-declared inactive gate):

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -B /workspace/scratch/generic-web-cache-admission/experiments/learned-revisit-clique-guard/run_saved.py --execute --expected-plan-sha256 bb71a2b5a7f8d37655109e909fbe991919cc261a8411f283bb3a0530d4269fe0 --full-gate-growth-reserve-bytes 0 --full-gate-inactive --full-gate-reserve-basis root-future-saved-support-only-lease
```
