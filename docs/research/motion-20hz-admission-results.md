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
