# Pre-execution mechanical orchestration amendment

The initial full preflight audit474ec0cf... found orchestration defects before any
native compilation, authored generation or candidate execution. Component source,
ABI, original-math reconstruction, six fixed controls, parameters and all tracking
qualification gates remain byte-identical. Prior method b149629b... and changed
orchestration files remain in history, with the audit preserved unchanged.

A durable exclusive attempt ledger writes pending state, UTC/boot/monotonic start
and deadline before children. Build900s and runtime60s count cumulative wall from
failed as well as successful attempts, including orchestration/cleanup. This is
stricter than summing candidate CPU alone. Hard interruption leaves pending/lock
and blocks reuse until a separate explicit process/elapsed-budget audit. Normal
caught failures finalize actual cost only after no active child group remains.
Never delete a pending ledger to reset its budget.

Every child retains actual signal/exit code, timeout flag, command, wall and log
hash. Cleanup always TERM then KILLs the process group, including when the leader
has already exited. A bounded /proc check retains active post-cleanup descendants;
any remaining active group prevents ledger finalization. Zombie processes are not
active work. The harness never substitutes a synthetic124 for the actual exit.

Per-child RLIMIT_FSIZE128MiB and disabled core dumps bound individual output files.
Pre/during/post checks enforce1GiB combined external artifacts+results/logs,4096
files, and2GiB free disk reservation plus one128MiB file. Fixed source event inputs
are additionally bounded16MiB/3000rows by candidate. File/total/free violations
kill and fail the attempt; these are experiment limits, not a general OS sandbox.
No sensor data is written to repository results; candidate/generator stdout,
including original initialization matrices, stays external. Compiler logs contain
only compiler output. Source-side checks use no real sensor or reference rows.

Fresh pending results preserve prior results as immutable attempt-history and
include all6×121 camera query and4 admission-probe denominators before validation.
Missing/not-executed cases stay unknown. Output integrity requires exact ordered
source target coverage, no missing/unexpected/duplicate/revised targets, strict
integer revision and nonnegative integer consumed/emitted/receipt clocks in order.
Python booleans cannot alias integer0. Mechanical regression controls exercise
these failures without invoking compiler or estimator.
