# Independently owned whole-command watchdog

Source preparation only. No controls, cached matcher or reference execution has
occurred. The old 355 implementation, 12f195 and 06b689 plans, and the concrete
`runner-review/findings.json` are retained unchanged.

This version places **all closure verification and inner publication** in a child
command watched by a separate outer process. Slow preflight and postflight hashes
are inside the same deadline as matching. A tiny stdlib bootstrap owns directory
creation/one-shot publication, emits readiness, then waits for a fresh output-
filesystem admission credit before execing the inner command. The outer never
opens magnetic/reference bodies, package files or a verification manifest.

The exact overlay filesystem must still have 352MiB free before the heavy command
starts (192MiB output + 128MiB reserve + 32MiB margin), then retain 160MiB. `/tmp`
remains 512MiB and source storage 128MiB. Memory/OOM observations remain 0.5s
best-effort. The prospective growth budget is 3200MiB: numerical child 2GiB,
inner controller 256MiB, outer 512MiB, root 128MiB and 256MiB safety. The independent
receipt publisher is 512MiB and starts only after job ownership is terminal;
remaining owned job processes block that spawn. Actual resource admission remains
required, with other jobs separately forecast; no OS reservation is claimed.

The 300s whole envelope is explicitly divided into:

| Phase | Maximum |
| --- | --- |
| Entire bootstrap/inner command, including pre/postverification and inner receipt | 280s |
| Owned TERM/KILL/adoption/reaping cleanup | 12s reserved |
| Independent receipt/log publisher child, including receipt verification/fsync | 6s |
| Publisher retirement, nonblocking terminal and actual return | 2s reserved |

Early job completion does not grant a longer publication phase. Signals mark
failure and still trigger owned cleanup. The outer establishes a Linux child
subreaper before spawn, validates PID/start-tick ownership before signals and
counts all remaining process states, including zombies. The publisher is itself
deadline-controlled; a slow fsync cannot return a successful overall command.
Unkillable ownership or inability to publish is a failed/incomplete result, never
an inferred absence or fabricated receipt.

The receipt deliberately says `evidence-published-final-owner-tail-pending`.
Successful admission requires **all three**: that receipt with verified inner
receipt, final terminal `status:passed` with final owned processes empty, and
actual caller-observed exit 0 within the whole cap. No file timestamp pretends to
include its own final fsync or the final interpreter tail. A missing receipt or
terminal invalidates a zero inner exit. Terminal output is small/nonblocking.

The inner reference factory now distinguishes attempted open, successful open and
open failure. Seal rejection occurs before factory entry and cannot set
`reference_access_started`. A successful open followed by parsing failure records
that actual access occurred. The original reference reader, matcher, directional
scores, training, status denominator and label policies remain unchanged.

The single observed pass still compares all 1374 historical statuses/selected IDs/
directions/raw anchors and all 171 frozen alternatives/index counters before
durable support sealing and any reference read. No extra DTW or baseline replay
is introduced. Historical binary64 score equality remains unavailable; authored
two-pass parity is separate evidence, not real score reconstruction.

`test_watchdog.py` contains authored stdio/file fixtures for slow preflight, slow
postflight, slow/failed publication, missing terminal, a valid provisional receipt,
adopted-child cleanup, corrupted seal before reference callback, failed open and
successful open followed by parse failure. It never reads cached vectors/poses.
All controls remain **UNRUN** pending review and a root CPU/memory grant.

Exact later command, still requiring parent runtime release:

```sh
cd /workspace/scratch/generic-web-cache-admission
/workspace/scratch/rgbd-odometry-venv/bin/python -B experiments/learned-revisit-ambiguity-support/execution-watchdog-v3/run_actual.py --execute --expected-plan-sha256 424215d7396ff3398fd22d90a8a62492fe467c8eab0873cc282dae9131a25889
```

Prepared control command under the later bounded CPU1/512MiB parent wrapper:

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -B -m unittest discover -s experiments/learned-revisit-ambiguity-support/execution-watchdog-v3 -p test_watchdog.py -v
```
