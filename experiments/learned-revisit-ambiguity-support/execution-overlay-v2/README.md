# Overlay-output version, still held

This is a NEW source-only plan. The earlier 12f195f5747de779… plan and its runner
remain byte-identical and unexecuted. Neither version is an automatic retry or
fallback after a failure. Only the parent's explicitly selected version may run.

The actual support namespace is
`/workspace/scratch/learned-revisit-support-actual-output-v2`, outside every source
checkout. A local ignore marker is created only at actual launch. All raw support,
scores and timestamps stay external; no source/cache/raw data is removed or moved.

Fresh admission uses `statvfs` on that **exact existing output directory**, not an
assumption that it shares `/tmp`'s or the source checkout's filesystem. Receipts
record both source and output device IDs. Before spawning, output free space must
be at least 192MiB prospective output + 128MiB untouched reserve + 32MiB margin =
**352MiB**. During execution and terminal publication it must remain at least
**160MiB** (the reserve plus margin). `/tmp` independently remains at least 512MiB
at admission and runtime, and the source filesystem separately retains 128MiB.
The parent may recover reviewed clean backup worktrees; this plan assumes no
recovery occurred and never self-admits from a reported old free-space number.

All memory/OOM guards, CPU1/one BLAS thread, 2GiB child address-space cap,
300s whole/280s work/20s cleanup, 192MiB combined/128MiB file/32-file output limits,
and the owned-group/adopted-child cleanup contract are retained. The output guard
is checked again at terminal and after first receipt publication; a violation
corrects the status to failed. Timing fields remain explicit lower bounds.

`source-commutation.json` pins byte-identical `worker`, `verify`, `load`, `write`,
`sha`, `limits` and `check_outputs` functions. Only resource observation, storage
admission/terminal checks, output-root selection and ignore-marker creation change.
The one-pass matcher, all 171 alternatives, all 1374 query statuses, historical
metadata/counter comparison, no-extra-DTW/training rule and durable pre-reference
seal remain exact. Historical binary64 score equality is still unavailable.
No threshold, split, label policy, physical qualification or automatic fix changes.

## Controls prepared, not executed

Ten authored controls in `test_overlay_plan.py` cover:

- 352MiB admission boundary and one-byte-below refusal;
- 160MiB runtime boundary after spending the entire 192MiB allocation;
- independent 512MiB `/tmp` and 128MiB source reserves;
- large `/tmp` not hiding output-filesystem shortage;
- 15GiB memory equality refusal and both OOM counter changes;
- `statvfs` called on the actual output path;
- byte-identical numerical/seal/verification/cleanup-limit functions.

After the full gate, run this small command **inside the parent's fresh resource
and owned-process wrapper**, CPU1/512MiB/60s, retaining log/exit/source hashes:

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -B -m unittest discover -s experiments/learned-revisit-ambiguity-support/execution-overlay-v2 -p test_overlay_plan.py -v
```

It imports only the prospective stdlib runner definitions; `main`, source/tool
verification, CSV readers, matcher and reference callbacks are not invoked. The
filesystem arithmetic observations are authored mocks, not real admission proof.

## Exact later actual command

Only after controls, full-gate completion and a separate parent runtime release:

```sh
cd /workspace/scratch/generic-web-cache-admission
/workspace/scratch/rgbd-odometry-venv/bin/python -B experiments/learned-revisit-ambiguity-support/execution-overlay-v2/run_actual.py --execute --expected-plan-sha256 06b689bf64a0bf476c14c32e016a4ea9a57773931a8f7f03c690d7cfabcb6996
```

The new plan pins 15 source/aggregate/control files plus the same interpreter and
cached NumPy wheel metadata. Actual package-file checks occur only during future
admission/postguards. No cached vector/reference body, package body, runtime or
real filesystem admission was executed for this source preparation.
