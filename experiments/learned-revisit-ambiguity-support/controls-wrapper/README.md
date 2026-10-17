# Exact authored-control wrapper

This wrapper actually completed the 24-control batch. It dispatches only the two
fixed unittest commands, checks exact 10+14 counts/zero exits, and verifies all 24
reviewed source/aggregate/plan hashes before and afterward. The checked v4 owner
provides subreaper cleanup, observed phase gates, a bounded publisher and mandatory
provisional receipt + final terminal + actual exit. No magnetic/reference command,
NumPy import or package-body hash is dispatched by this control worker.

The 60s budget is 50s work + 6s cleanup + 3s publication + 1s tail. CPU1, 512MiB inherited
per-process AS, 8MiB/file and 32MiB external outputs apply. The 512MiB process-tree
increment is an explicit estimate for these serialized small authored fixtures,
not a sum-of-AS bound or an OS memory reservation. Actual 0.5s cgroup observation
uses anon+shmem+kernel plus 512MiB own + 128MiB root + 256MiB safety **and the selected
active full-gate remaining-growth reserve**. It rejects a forecast at 15GiB, any
OOM counter increase, source storage below 128MiB, or `/tmp` below 560MiB (512MiB
untouched plus 32MiB output and 16MiB margin).

An active full gate requires a positive explicit CLI reserve and basis. Zero is
accepted only with `--full-gate-inactive` and the root's terminal/release basis.
The actual run used reserve 0 and `root-V13-terminal-outerexit1-owned-empty`, as
explicitly leased after full-gate resource release. A future gate must be jointly
forecast or coordinated before another control batch. This does not infer that
the full gate is inactive from memory usage.

The immutable plan SHA is
`9c05cb8d13901600f5cf62faf2bbb5248f21708dc1f63452e8b5637e09300664`.
Actual command:

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -B /workspace/scratch/generic-web-cache-admission/experiments/learned-revisit-ambiguity-support/controls-wrapper/run.py --execute-controls --expected-plan-sha256 9c05cb8d13901600f5cf62faf2bbb5248f21708dc1f63452e8b5637e09300664 --full-gate-growth-reserve-bytes 0 --full-gate-inactive --full-gate-reserve-basis root-V13-terminal-outerexit1-owned-empty
```

See `../results/qualified-watchdog-v4` for copied safe logs/receipts/terminal,
exact source pins, limits and actual results. The original frozen preparation
plans are historical; their `unrun` status is not silently rewritten.
