# Causal20Hz motion-admission source checkpoint

The new isolated experiment implements an explicit20Hz activity-admission path.
It has not executed tests, imports, public replay or target-row/hash inspection.
Parent's full application V4 owns the execution lease. The source checkpoint and
prepared commands will be independently reviewed before any execution.

The existing sample-count candidate is nominal50Hz: five samples per block,
40blocks and a40ms gap gate. Ordinary50ms callbacks would repeatedly reset it;
calling them50Hz would misstate source cadence and window duration. Current
private trace aggregate reports a requested50ms interval and49.793ms median native
interval under documented source-clock assumptions. This is the current setup,
not a hardware cap or fully qualified session-clock/carry contract. No private
recording, new inbox record, customer document, app/QR or production was touched.

`experiments/motion-20hz-admission` now has a bounded four-second source-time-bin
candidate, an explicit past-only public retention adapter and a pipeline that
keeps genuine20Hz identity distinct from derived20Hz. Selected raw timestamps and
indices never become fictitious schedule timestamps. Nominal50→20retention gives
40/60ms selected intervals; scheduled targets and observed source-domain
availability remain separate. This is point retention without an anti-alias or
actual native-delivery qualification claim.

The rule keeps existing .015/.04g and .50 periodicity thresholds. Added cadence
interval/window-count gates are predeclared engineering choices, not trained
reliability. Frames, clock/adapter epochs, watermarks, gaps, rollback, overflow,
context/bin bounds, unknown/receipt-only clocks and caller-owned snapshots have
explicit failure states. Queries close completed100ms bins without using the
closing sample. Heading/position/floor, physical stationary proof, native hardware
qualification and source-to-session mapping stay null in all candidate states.
No periodicity, yaw or activity result authorizes movement or clears tracking loss.

HAPT is excluded: its actually acquired archive prohibits commercial use despite
the UCI site wording. The permitted reused source is HARTH v1.2, source commit
4b4eefa27db111665c23c697005916703eac0a2c, CC BY4.0 data, separate MIT code.
Attribution: Aleksej Logacjov, Kerstin Bach, Atle Kongsvold, Hilde Bremseth Bårdstu
and Paul J. Mork, HARTH, Sensors2021, DOI10.3390/s21237853; UCI DOI10.24432/C5NC90.
Four cached checksummed files total73,136,530bytes; none were read or rehashed in
this new source-only phase. No HAPT sensor evaluation is performed.

Protocol declaration commit3bc12c2 predates this lane opening target rows or
20Hz metrics. Historical50Hz results/source were read, so S026/S027 are an existing
held-out REGRESSION partition, not an untouched new independent validation set.
The method is fixed without training or held-out retuning. The three prescribed
comparisons are original50Hz reference, new50Hz bins and new20Hz retained bins;
label access follows completion of all predictions. Label/source boundary and
unknown denominators, per-class cycling/shuffling failures, unmatched paired
queries and availability distinctions stay visible. Body-mounted/downsampled
performance will not qualify native20Hz handheld walking.

Twenty-four authored unit checks and a fixed21-case negative/control matrix are
written, unrun. They cover true20/50cadence mismatch, exact4s closure/last-used
sample, past-only selection, source/epoch/unit/clock invalidation, bounded memory,
finite overflow, immutable prefixes/snapshots and hand/walk/turn ambiguity plus
alias/handling controls. Candidate-activation failures will remain in aggregates.
No numerical pass or physical accuracy result is claimed in this checkpoint.

Prepared execution is the two supervise.py phases in the experiment README:
60s cumulative controls, then240s cumulative public prediction+scoring. All actual
failed costs persist, OS child file cap32MiB, stage raw accounting256MiB with
metadata reserve and explicit free-space reservation. Independent source ACK
and parent's separate CPU release are required; current application verification
must finish first. Nine source files passed static AST text parsing without import/execution; this
is syntax inspection, not test execution. No test, replay, source module import
or large-data hash ran.

## Pre-execution review correction

The initial independent source audit f27978acf0ad501b08d2c979a1b9c0729c80ae42c651f524a40172dedfbe92b2
records23 source/AST/small-pin checks and two findings. Compact output previously
omitted exact windows/used-source scope, and the turn probe rotated zero lateral
components. Initial572e880/freeze5cec53c5 are preserved. No target rows, labels,
new20Hz metrics, tests or source imports were run before correction. The suspected
execution-helper import issue was explicitly retracted after following its guard.

The amended code preserves query, first/last-used source scope/time/index, exact
four-second window and candidate/adapter/raw continuity segments. Primary actual
50/20pairs require the same exact raw scope/window/query; method-specific used
indices and adapter epochs remain distinct. Nonzero(.3,.4)lateral vectors now
rotate to(-.4,.3)in the authored turn, with unchanged magnitude and no heading.

Independent100ms observed-source evaluation slots keep missing/reset/capacity/late
activity cues UNKNOWN inside class support. They do not invent measured windows
or samples. Late arrivals cannot retrospectively change an earlier UNKNOWN. Raw
watermarks are keyed separately from derived adapter epochs: an adapter reset
clears its window but cannot rewind raw time/index or consume a new raw-clock
entry. Ninth distinct raw scope still seals UNKNOWN; it is never silently evicted
or recreated. This is source/coverage hardening, not held-out tuning. All24unit
checks and21controls remain unrun until independent ACK and parent CPU release.

## Actual controls and interrupted public replay

The final independent source review873b96784418dd6370e9e750f0ef4895fa6c3565fe1173c71e1b9b54fe7f8fd9
passed35 static/hash/AST checks at7b60f62. Under the subsequent exclusive CPU
lease, all24 authored tests and21 fixed controls actually passed. Their complete
supervised cost was4.411955824994948s/60s, both children exited0, with zero live
owned descendants or process-group members after cleanup. Periodic hand and
walk-like inputs deliberately remain indistinguishable and both activate: this
is a retained negative result, not a walking qualification.

The controls also expose actual failure modes: the authored18Hz point-sampled
signal activates all81 complete20Hz windows (both genuine-authored and derived
profiles), while the50Hz profile labels those81 windows stationary-candidate.
The abrupt DC step produces31 locomotion-candidate windows in each profile.
Neither temporal binning nor the unchanged autocorrelation rule proves
anti-alias filtering, physical stationarity or walking. These counterexamples
must remain negative qualification evidence, even though execution tests pass.

The public replay FAILED. The child was terminated with actual exit-15 after
238.1735719290009s, exceeding its declared inclusive236.87117687800492s command
cap. Complete supervision/cleanup cost238.5195671239926s/240s; the overall budget
was respected and no children remained. This does not become a replay pass.
Only S024 and S025 finished prediction checkpoints. S026 has partial external
files and no serialized candidate state; S027 did not start. The saved public
aggregate remains pending with predictions_complete_before_label_access=false.
No labels or20Hz per-label performance were accessed, and no scoring ran. Exact
interrupted sample/operation is unknown; the proven phase is prediction before
the all-subject label-isolation boundary. Original receipts and partial files
are retained unchanged, and no restart occurred in the original240s experiment.

The two complete subjects preserve actual20ms raw intervals, derived40/60ms
retained intervals, source gaps and source-domain availability separately.
These are input/processing diagnostics, not native20Hz phone or tracking results.
A separately reviewed completion must reuse both completed predictions, charge
the original failed cost, and explicitly label any restarted S026 processing as
duplicate interrupted work. No private attachment rows have been accessed.

The prepared additive completion has a600s cumulative ceiling including the
original238.519567s failure; maximum new measured time361.480433s includes
admission, ten authored checkpoint tests, missing predictions, all scoring,
hashes and cleanup. The original256MiB active-output bound is retained. A new
explicit512MiB combined history+completion bound accounts for all preserved
partials without eviction. Its new source/plan requires independent review and
a separate CPU lease. No completion tests, imports, labels or replay have run.

Pre-execution review caught that the shared process helper's OS file limit is
128MiB; direct completion children would have bypassed the promised32MiB limit.
A new fixed launcher now explicitly narrows file/core limits before either
child. One of the ten authored completion checks asserts those actual inherited
limits. Earlier completion freezes/plans are preserved. Supplemental checks use
a separate non-test-glob file, keeping original24-test discovery unchanged.

Final completion source review8eb08efbe650d8e415f97022762e74ec46c4494d05699eef4b344cf8dd16a616
passed38 static checks at completion-freeze3fd7b97f and plan3657b0d1.
It did not execute imports, checks, candidates, labels or large hashes. The exact
prepared command is `PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/motion-20hz-admission/completion_supervise.py`
from the isolated lane checkout. Source review is complete; execution remains
held pending the parent's next exclusive CPU release.

## Actual bounded completion

The separately authorized completion passed. Ten supplemental controls passed,
including actual inherited32MiB/core0 limits. Their supervised child cost was
5.835717038004077s/20s; the fixed completion child exited0 in217.50304189699818s.
Admission, both children, hashes and cleanup cost225.8292558069952 new seconds.
The combined experiment cost464.3488229309878s/600s, including the original failed
238.5195671239926s verbatim. Both children/groups were absent after cleanup.
The original240s attempt remains FAILED and was not overwritten or retried.

Actual launch Git HEAD was7b60f62: completion source was still untracked but
already bound by source-freeze3fd7b97f and independent source ACK8eb08efb.
The identical bytes were committed as a859094 during the running child, before
its terminal result. That later commit is not claimed to have existed at launch.

S024/S025 predictions were reused byte-for-byte. Only the interrupted S026 was
recomputed from its original first row, explicitly marked duplicate processing;
S027 ran once. All four predictions finished before label scoring. Reused/new
output, source input and original partial hashes passed before/after guards.
Preserved historical output plus new output totals251,413,579B/512MiB;
114,742,203B reused plus100,458,618B new complete outputs are below the original
active256MiB limit with32MiB reserve. Interrupted partial files remain untouched.

The fixed four-subject pass processed756,019 source rows and56 source gaps.
Independent100ms evaluation retained151,165 slots and their UNKNOWN coverage.
There were149,349 primary50/20 pairs with exact raw-scope/four-second-window
identity, zero one-sided/window-scope mismatches and6,907 state disagreements.
This is source-order availability, not measured native phone timing.

On the original held-out REGRESSION subjects S026/S027, activation is:

| Fixed method | Positive activation / support | Negative activation / support | Positive UNKNOWN | Negative UNKNOWN |
| --- | ---: | ---: | ---: | ---: |
| Original50Hz phase reference |34,801/35,538 (97.93%)|8,346/30,421 (27.43%)|737|17,345|
| Exact time-bin50Hz |34,796/35,541 (97.90%)|8,346/30,427 (27.43%)|745|17,354|
| Past-only retained20Hz |34,614/35,541 (97.39%)|7,571/30,427 (24.88%)|927|18,193|

UNKNOWN is included in support, not silently removed. Positive labels include
walking, running and stairs; the pooled positive figure is dominated by running.
Four-second windows overlap at100ms evaluation intervals; these counts are
correlated source queries, not independent walks or accuracy-trial counts.
Retained20 walking-only activation is4,136/4,681 (88.36%); downstairs is1,114/1,378
(80.84%). Standing-cycling negatives activate3,154/3,655 (86.29%). These failures,
the DC-step/hand/alias counterexamples and body-mounted source mean this cue
cannot authorize a walking step, carry heading or metric motion. The modest
negative-rate change is not a deployment qualification or fresh validation.
All12 class counts, zero-support classes, subject results, pair differences,
exclusions, source/reset/availability aggregates and exact hashes are retained
in public-replay-completion.json and completion-aggregate-summary.json.

No threshold, seed, split, query or numerical decision source changed after the
freeze. Original50Hz uses its historical query phase and is a reference rather
than a falsely identical-window comparison. Actual20Hz handheld performance,
acquisition/receipt mapping, anti-alias behavior, heading and physical position
remain unqualified. HAPT remains excluded; HARTH licensing/attribution above
still applies. No private attachment data was read.

The next executable task is a separately frozen audit of the existing private
trace through its actual PhoneLabAdapter/source-clock/unit contract: measure
cadence, gaps and conditional20Hz cue availability without fabricated labels,
native clock mapping, walking truth or signed displacement. Only aggregate
counts/hashes/qualification states may be saved. Another owner walk is not
required. Parent CPU authorization remains separate from this saved next task.
