# Actual longer comparison failed; first loss is optimizer exhaustion

The changed-storage attempt exited1 after573.685880768s/600. All12 cases were
attempted; four completed and eight hit their frozen per-case timeouts. It
retained1,873/2,715 complete raw source records;842 queries remain missing.
All37 source/runtime pins match before/after and all per-case/final owned and
adopted process inventories are empty. No GT was opened. Raw records/poses stay
outsideGit in the exact sealed/tmp attempt. This is not a full comparison pass.

|Nominal method|Processed/planned|Conditional candidates|First sticky loss|
|---|---:|---:|---:|
|Baseline|581/601|106|140|
|Prior future80|236/601|39|73|
|Future60 quota|401/601|109|143|

The quota gained only three candidate frames over baseline, not sustained
walking. Unequal missing tails prevent a complete601-query availability result.
These candidates are conditional on the explicit software model, not measured
physical accuracy, carry heading, observed inliers or same-world recovery.

The decisive first-loss fields are preserved from the actual current packet:

|At first loss|Baseline140|Prior80 ordinal73|Quota60 ordinal143|
|---|---:|---:|---:|
|Current / persistent IDs|48/48|78/78|60/57|
|Pixel bbox area ratio|.330775|.535208|.570100|
|Actual FB retained ratio|1|1|1|
|Pre / post LMDB associated IDs|35/35|47/47|48/48|
|Last prior candidate continuous landmarks|35|47|36|
|Last prior candidate supported streak|3|3|3|
|Actual active states / attempts|3/8|3/8|3/8|
|Rejected attempts|0|0|1|

All three first-loss reasons are exactly `optimizer-not-converged`. Each has
tracked/pixel-correspondences-only frontend, source_validtrue, support_lostfalse,
eight numerically valid linearizations0..7, attemptedtrue and finish
convergedfalse/terminatedfalse. Source reason is empty, reason_bytes0 and not
truncated. All observer fault/drop/duplicate/clock counters are0 and metadata
complete. The current count/area/FB gates pass comfortably. Current mature
lineage is not emitted because the solver gate returns first; the table labels
the previous actual candidate, not an invented current healthy graph.

Thus these first losses are not the31/80 ratio-dilution counterexample or a
30-count/coverage failure. The solver exhausted its configured inclusive budget.
The exact provided config3b4d has `config.vio_max_iterations:7`, and original
sqrt_keypoint_vio.cpp1097/1159 use `it <= config.vio_max_iterations`: up to eight
attempts. Accepted steps, graph counts and finite output do not replace actual
convergence. The unchanged conditional gate correctly retains lost state after
non-convergence; no default gate or recovery policy was altered.

Baseline's independent301 prefix completed; legacy80/ quota60 prefixes reached
139/211 before timeout. Official planned601/301 comparisons remainNOTEXECUTED.
Separate post-seal descriptive equality checks using the same frozen host-time
projection find301/301,139/139 and211/211 available pairs equal, respectively.
The three nominal runs' common236 available inputs also match exactly. These
checks do not fill missing tails or restore a whole pass. All complete raw row
counts equal the last saved processed counter; no truncated rows were discarded.

Baseline empty1/frozen2 and quota empty1 completed withzero candidates and the
actual poisoned-host retirement witness. Legacy empty/frozen and quota frozen
timed out before source processing, so their negatives areUNKNOWN, not passes.
The cold initialization/per-case limits and simultaneous verification/native
jobs constrain timing interpretation; no latency causality or transfer to
browser900/1000/250ms gates is claimed. No source was changed during execution.

The original failed/workspace preflight5.106421s/zeroqueries is retained
separately. Storage changed only to/tmp with6,145,150,976B available before
launch;2GiB reserve, numerical code, cases, gates and per-attempt bounds stayed
unchanged. Shared cgroupRAM/reclaim remains a possible contention channel,
not a measured sole cause. There is no combined600s success claim.

Executed plan SHA256
b9d2ee7cda1ba4de6dbd83b75f2e4f1cca2f3e1f5fbbf994b818441690ab5234;
receipt7ab275e081a956c3ac2d0b645fb31ca6d1c3463d8f981e711af9785695a63911.
Derived count/equality analysis took7.707351354s/30 onCPU2 after all cases exited,
without module/estimator/GT execution. It retains rawfile identities and first
loss fields, not coordinates. Exact source/receipt/aggregates are published in
results/long-actual; all raw artifacts remain in the external inventory paths.

Next bounded implementation: a distinct source-only runtime-config experiment
may double the solver opportunity to16 actual attempts by changing ONLY the
inclusive config value7→15. Preserve all convergence/graph/loss criteria,
original8-attempt failure and original9224 module; this is an explicit compute
budget hypothesis, not an accuracy fix or a product default. Parent/JS coordinate
its later source-matched comparison separately from the native120square camera
envelope and O3 build lanes. No replay, capacity increase or gate change occurs
as part of this result publication.
