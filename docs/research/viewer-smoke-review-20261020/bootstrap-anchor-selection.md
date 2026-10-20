# Conditional bootstrap anchor experiment

Source-only follow-up while H10-C owns execution. No test, solver, browser,
application, kernel or harness change ran. This does not identify H10-C's cause.
Paths below are relative to `apps/web/src/components/viewer/indoor-tracking/browser-gauge/`
unless prefixed `experiments/`. The inspected kernel is the previously hashed
review source; root reports its current runtime bytes are unchanged.

`kernel/ordinal-monocular-streaming-bootstrap/bootstrap.mjs:49` keeps anchors
whose accepted request distance is less than 64. Lines 53–55 iterate them in
insertion order and break on the oldest with at least 24 actual common IDs.
Lines 58–62 spend the sole solve on that pair. On rejection, line 73 appends the
current read but does not remove or reorder the rejected anchor. Selection is
unaffected by geometry rejection. Therefore the same eligible anchor can keep
winning until ID loss or eviction, while later eligible anchors are untried.

This is bounded monopolization, not indefinite stale-frame use: a stored anchor
can remain eligible for at most the next 63 accepted deliveries. Original source
ordinal gaps do not advance that eviction clock. An old anchor with too few
common IDs is skipped; no common IDs cannot be repaired by changing this policy.
“Rotation-only anchor” is imprecise: it is the selected anchor/current pair whose
measurements are explained by rotation (`initializer.mjs:126–128`). The same
anchor can become informative later. Planar and low-parallax pair rejections
remain correct (`initializer.mjs:129–151`).

Before a candidate, the complete continuous ledger must establish repeated
selected-anchor identity, at least 24 common current IDs, unchanged rejection
reasons and existence of a later eligible anchor on those same actual reads.
The ordinary runtime's high-level reason alone does not establish the alternate
inventory or alternate pair's viability. An unchanged-runtime observational
replay must first reproduce the baseline. Keep original request/frame/clock/ID
joins and all waiting, absent and lost rows; publish no raw arguments or poses.

One exact candidate, only if that mechanism appears: form the chronological
list of eligible anchors using the same actual common-ID join, then alternate
**oldest** and **middle** on actual solver-attempt parity. Let `n` be the count
of solver calls already performed: choose eligible index 0 when `n` is even,
otherwise `floor(eligible.length / 2)`. Empty/no-eligible reads perform no solve
and do not advance `n`; a singleton selects itself. Keep one solve/current,
all current IDs/coordinates, the 64-delivery window, call/frame ceilings,
`current.readOrdinal + 1` solver seed, current-after-attempt insertion order,
terminal completion and every geometry threshold unchanged. Declare a distinct
processing/policy identity rather than silently changing the canonical policy.

This gives alternate inventory opportunities while preserving oldest-baseline
opportunities. It is a falsifier, not a recommended product repair or exhaustive
search: its selected middle can still be uninformative. A naive cursor that
advances to the next chronological anchor each read can chase the newly appended
adjacent anchor forever under a growing window, replacing the oldest monopoly
with a small-baseline problem. It should not be described as guaranteed fairness.

Freeze this one policy before replay; do not tune the midpoint/parity using
H10 results. Replay the identical full ledger against baseline and candidate.
The concrete claim is falsified if the prescribed alternate pairs fail unchanged
geometry, or only create seeds with no later independent PnP survival. A different
seed chooses a different camera-gauge origin, so exact pose-coordinate equality
between policies is not a meaningful gate. No physical scale/direction or
reference-pose fit is introduced. Product integration still needs actual viewer
delivery and unchanged current-confirmation rules afterward.

Existing negatives that must retain their meaning:

- `experiments/ordinal-monocular-vo-v2/initializer.test.mjs:22–28,35–44`:
  static, pure rotation, planar translation, insufficient parallax, collapsed
  spread, unrelated correspondences and planar support diluted by outliers.
- `experiments/ordinal-monocular-streaming-bootstrap/bootstrap.test.mjs:17–22,34–38`:
  stationary no-proposal, one solver per eligible current, bounded window/eviction.
  Preserve canonical exact oldest-anchor assertions at 28/37 as historical
  baseline tests; new policy tests need their prospectively specified index,
  not a weakened generic anchor assertion.
- Same file 40–69,71–122,124–155: no proposal replay or reseed, explicit close,
  private ownership, chronology/skips, retired-ID refusal and fresh-ID joins,
  foreign context/raw capture rejection, prefix equality, empty budget bounds,
  reentry/close and unknown physical authority.
- `runtime.test.mjs:121–210`: genuine 23-map-match loss, independent ingress/
  numerical counters and map restarts, empty measurement absence, retired-ID
  reuse refusal, source-clock rollback, bootstrap budget and stale confirmation.
- Add one candidate-specific authored control with at least two eligible
  anchors where the prescribed oldest pair is genuinely rotation-explained
  and the prescribed middle later pair has independently valid nonplanar
  parallax. Show the exact alternating source choices and later PnP, plus a
  second control where every eligible pair is rotation-only and no seed emits.
  Use real geometry, not an injected solver answer. These controls are unrun.

No new generic research runner is needed or proposed by this audit.
