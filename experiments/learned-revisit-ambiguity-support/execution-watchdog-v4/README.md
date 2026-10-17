# Conservative observed phase completion

Source preparation only; all new controls and real replay remain held. The v3
source/plan is retained unchanged. This lane reuses the exact checked v3 inner
bytes through a small guarded wrapper, so matcher, reference-open provenance,
single-pass behavior and seals do not change.

The outer now observes the real monotonic clock **after** seeing job exit+EOF and
**after** each successful publisher `communicate()` return. Equality or lateness
against that phase deadline fails even when the actual child exit is zero. Work
cannot consume cleanup reserve and still pass; receipt publication cannot consume
the final owner tail and still pass. Final success also requires explicit passing
observations for both phases, not just absence of an exception.

The final terminal retains `phase_observations` with absolute-from-start deadlines,
actual completion-observation times, `within_declared_phase` and actual child exit.
It also retains raw `actual_inner_exit` and `publisher_exit`. An earlier provisional
receipt does not claim to know its own publication completion; terminal plus
actual caller exit remain mandatory. The whole envelope stays 280+12+6+2=300s.

The two new regression controls use real authored observation stalls after a
zero job exit and a zero publisher exit. They do not override clocks, run matcher
inputs, or change candidate timing. The prior 12 watchdog cases run against this
corrected owner; the prior 10 overlay guard cases are separately included in the
bounded controls plan: **24 authored controls**, not real magnetic queries.

`controls-plan.json` fixes the two exact Python commands, source hashes, expected
counts, one CPU1/512MiB process budget, 60s whole/50s work/10s cleanup, 0.5s best-effort
memory/OOM/storage observation and external logs. The parent must review that
plan and grant controls after the current full gate. The controls import stdlib
runner definitions and authored fixtures only; no NumPy or cached vector/reference
reader is executed. The dummy child process limits narrow to inherited caps.

The actual output namespace is separately versioned under
`/workspace/scratch/learned-revisit-support-actual-output-v4`. Exact output
filesystem 352MiB admission/160MiB reserve, `/tmp` 512MiB, source 128MiB, all memory/OOM
guards and the future actual 300s envelope are unchanged. No current free-space
number is used as admission. General kernel/proc/statvfs observation latency is
best-effort; this does not claim an OS quota or latency guarantee.

Actual command remains held:

```sh
cd /workspace/scratch/generic-web-cache-admission
/workspace/scratch/rgbd-odometry-venv/bin/python -B experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py --execute --expected-plan-sha256 9aa3eb0908018bbd4aaa226bc2419d280707fae43bced5fb321ed6edd117c985
```

The separately caller-pinned controls plan SHA256 is `2df446221b7de8af6afc542cbdc1dc89d54d148ad876fb320afce88561c1c368`.
