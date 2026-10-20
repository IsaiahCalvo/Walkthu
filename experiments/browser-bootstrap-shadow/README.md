# Observational browser bootstrap shadow

`shadow.mjs` reconstructs only actual pre-seed numerical deliveries from complete
H10 authored input ledgers and joined responses. It uses the unchanged browser
bootstrap, exact init options and longer browser resource profile. It requires
waiting reason/phase/count parity, and maps bootstrap completion to the actual
provisional-seed phase with equal landmark count. UNKNOWN/seeded pre-seed reads
remain inputs. Post-seed absence/geometry is excluded; actual new map generations
start independent shadows. Unanswered terminal posts remain explicitly unknown.

This is baseline observation, not an alternate-policy simulation, confirmation
clock replay or proof of browser throughput. Root's independent unchanged-runtime
replay first qualified the matched input/response prefix. Raw messages, feature
IDs, source clocks, geometry and per-map identity remain external. Output contains
aggregate counts/bins and source/input hashes only. The authored phase is the
phase recorded at the original request, not a physical movement classification.

The CLI accepts seven argument pairs: `--ledger`, `--ledger-sha256`, `--trace`,
`--trace-sha256`, `--pins`, `--pins-sha256`, `--output`. Supply exact sealed bodies
and reviewed manifest hash, use a new external output path, and run under the
parent's explicit compute admission. It checks the finite source manifest and
input bodies before/after; Node/OS/toolchain attestation is outside this scope.
It never overwrites inputs or an existing result. The source manifest covers the
29 reviewed CLI/control/codec/runtime dependency files; it is not a generic
resource supervisor or dependency installer.

Four actual controls pass: real seed→absence→fresh-ID loss→new-map UNKNOWN;
wrong numerical joins/reasons; duplicate joins/incomplete ledger; and an
unanswered tail excluded from numerical work. Controls use the actual runtime,
geometry and existing analytic nonplanar fixture mechanism, not injected results.

## Actual continuous C baseline

The final run passes in 3.21 s (CPU1, one Node process, 512 MiB heap, 180 s outer
timeout). All 29 source pins and the sealed ledger/trace hashes hold before and
after. Total peak RSS was not sampled; the heap bound is not total-memory proof.
The first launch failed before Node because `/usr/bin/time` was absent; a prior
completed 6.33 s baseline remains recorded. A final repeat added only requested
phase attribution of the same selected-anchor runs. Original inputs are intact.

352 matched responses / 354 posts reproduce: 340 frame inputs comprise 332
pre-seed, six post-seed geometry deliveries and two post-seed absences. Two
unanswered terminal posts remain unknown. There are five Workers, seven map
generations, 330 waiting matches and two exact provisional-seed matches.

The shadow performs 201 original bootstrap attempts: 187 rotation-explained,
12 homography-dominant and two genuine proposals. Every attempt has 64–80 common
IDs. Seven repeated-anchor runs cover 200 attempts; the longest is 59 consecutive
solver attempts. Nonsolving reads do not break this explicitly defined run.

| Original request phase | Attempts | Rejections within repeated-anchor runs | Largest contribution to one repeated run |
| --- | ---: | ---: | ---: |
| baseline | 5 | 4 | 5 |
| fix-A | 51 | 50 | 51 |
| fix-B | 59 | 59 | 59 |
| fix-C | 42 | 41 | 41 |
| future | 44 | 44 | 25 |

Repeated oldest-anchor rejection therefore occurs during the moving-fix request
phases, especially the 59-attempt fix-B run. These counts do **not** establish
that any alternative pair would pass geometry or improve later tracking. No
alternative pair was solved or ranked in this baseline. The separately admitted
fixed pair-selection experiment must preserve that distinction.

Safe source-bound results, raw control TAP and execution details are retained in
`results/baseline-continuous-c/`. The original real H10 negative tracking result
is unchanged.

## Rejected oldest/middle experiment

Source commit `278777a3` prospectively froze one policy: alternate the oldest
and middle eligible anchor by actual solver-attempt parity, with the same
64-delivery window, one solve/current and unchanged geometry. Canonical thirteen
core cases pass untouched; thirteen candidate equivalents and one exact source-
inverse control pass, as do the four shadow controls. The candidate's declared
anchor assertion is exact (49 in its fixed stationary-prefix control); the
canonical assertion remains 18. Only protocol/receipt aliases adapt those
authored fixtures to the existing browser owner.

The admitted CPU1 run passes in 8.313 s, maximum child RSS 182,592 KiB, 512 MiB
Node heap, 150 s child / 180 s outer bound. All 44 source pins and original input
hashes hold. The independent baseline shadow first reproduces its sealed safe
result exactly. A cloned, frozen in-memory observation hook exposes only those
332 verified original pre-seed inputs; it cannot change baseline inputs.

Across the same seven original map prefixes and 201 candidate attempts, the
candidate emits exactly the same two proposals on the same original reads.
There are zero earlier proposals, zero new proposals on the other five prefixes
and zero inputs beyond an original seed boundary or candidate first proposal.
No post-seed outcome is simulated. This prescription therefore supplies no
observed availability improvement and is **rejected for integration**. Keep the
canonical selector. No other anchor variant was tried. A middle anchor can reduce
baseline/parallax, so repeated oldest-anchor rejection was not itself a defect.

The frozen policy, candidate-only code/controls and safe evidence are retained
in `candidate-policy-freeze.json`, `candidate-source-pins.json` and
`results/oldest-middle-continuous-c/`. The original baseline manifest remains a
historical pin set for `aac14f15`; the new candidate manifest binds the later
observational hook and both unchanged baseline and candidate dependencies.

## Actual post-seed loss metadata

The same matched continuous ledger/trace has two different loss mechanisms.
No extra solver ran for this classification; raw feature-ID sets were compared
in memory only, with membership and source-ordinal gaps exported as bins in
`results/continuous-loss-metadata-c/safe-bins.json`.

The fix-A loss is `pnp-insufficient-ransac-support` after three actual successful
tracking inputs. All 76 current observations match all 76 old landmarks; the
frontend retains 76/76 with ratio 1, no retired IDs and no delivered absence
since the preceding geometry reply. The source-ordinal gap is in bin 2–3.
The next two fresh observed inputs in the same Worker/source context retain
every ID from that losing cohort, with zero new IDs. Their source-ordinal gaps
from loss are each in bin 2–3. The default owner has already restarted, so both
are waiting for a new bootstrap. This makes a bounded private-old-map retry
experiment a concrete falsifier: retained IDs supply actual correspondences,
but whether unchanged PnP accepts either later input remains unmeasured.

The fix-B loss is `pnp-insufficient-map-matches` after one actual successful
tracking input. It has 80 current features, zero old-map matches and 76 private
landmarks. Delivered upstream transitions establish the turnover directly:
UNKNOWN with `receipt-gap` retires the old 64–80-ID cohort; SEEDED with
`features-reseeded` emits no observations; then OBSERVED supplies an entirely
new 80-ID cohort. The gap from the last geometry input is in bin 4–7. Its next
two observed inputs preserve this new cohort, not the old map's associations.
A retry with the original landmarks alone cannot restore those associations.

The source's immediate failure policy is in
`kernel/ordinal-monocular-streaming-tracking/tracker.mjs:113–118`: one rejected
actual PnP call retires the owner. Any future retry candidate must keep failed
reads pose/fix/projection-free, leave existing PnP/convergence gates intact,
bound future observed attempts and retain chronology/ID retirement rules. No
such policy was implemented or qualified by this metadata audit. In particular,
preserving feature IDs does not prove that the first failure was transient or
that an old-map solve will recover.

The trace does not record per-trial RANSAC residual/support diagnostics, nor all
frontend callbacks dropped before Worker posting. Those remain unknown; neither
physical motion nor scheduling cause is inferred from these software gap bins.
