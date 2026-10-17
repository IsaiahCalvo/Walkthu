# Owned 53-control runner — unrun

Port of the actual-reviewed 42/27/34-control v4 runner, with count/schema/output
and commands changed for 26 unchanged lineage plus 27 streaming tests. Root's
original v4 ownership helper is unchanged. Budgets are 50 work / 4 cleanup /
4 publication / 2 tail = 60 whole, CPU1, 256 MiB forecast (not measured RSS quota).
Node old heap is 128 MiB and semispace 16 MiB per process, one serial test worker.

The root lease must pin final `plan.json` SHA and supply fresh joint other-growth
bytes/reserve basis. The Bash reserved `time -p timeout --signal=TERM
--kill-after=5s 65s taskset -c 1` launcher invokes pinned Python and this `run.py
--execute --plan .../checks/plan.json --sha256 ... --other-growth-bytes ...
--reserve-basis ...`. `released:false` is not an execution authorization.

All transitive relative imports/fixtures/licensing, new source metadata, exact
owner/Python/Node/native-ps are pinned. Large tool pins are copied unchanged from
previously verified metadata; actual bounded pre/post guards freshly read their
bodies. Plan-body guards prevent drift. No inherited Node/Python/LD flags enter
the workload; output/cache/TMPDIR are owned workspace paths. The observer must
see itself/live owned leaders, with pinned native-ps fallback if /proc is
incomplete; absent /proc/task/children never implies cleanup.

The same conservative shared 15 GiB monitor, tmp512/source128 MiB floors and
workspace384 MiB prospective admission apply. The unchanged owner has output
admission352/live160 MiB; output cap16 MiB and individual files <8 MiB are retained.
Actual caller must capture live PID/start/group, then verify entry/child/group
absence, all three OOM counters and final resource/disk/output after tool exit.

Success requires actual external exit0 and Bash whole <60, full v4 matching
terminal/worker/owner hashes and phase/cleanup evidence, all53 unskipped passing
methods and three genuine-proposal positive names. Worker self-report alone is
insufficient. Failures are preserved without automatic retry or source retuning.
No camera/public images, reference, native/Basalt build, app mount, map
consumption or tracking qualification executes here.
