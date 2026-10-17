# Fixed-map ordinal PnP controls: execution not released

This runner executes the unchanged `8d927d77`/`ea12c68c` authored suite only.
It uses the exact reviewed 42-control/v4 ownership runner, changing its namespace,
TAP denominator to 27, four required positive names and budgets to 100 seconds
work, 8 cleanup, 8 publication and 4 tail (120 whole). No camera, dataset,
OpenCV, NumPy, Basalt kernel, native library or application is executed here.
Actual numerical PnP execution and completion are recorded separately.
The new runner also rechecks the externally pinned plan body at every source
guard; the immutable original owner/template files are not modified.

`prerequisites.py` checks actual source-pinned worker/owner/independent caller
observations for the 42-control run, SAME-A NumPy diagnostic and ten-scene/600-pair
OpenCV comparison. It joins exact plan, worker and owner hashes, phase completion,
publication and cleanup. It checks original positive TAP names, active SVD facts,
comparison predicates and all seven sealed input/method outputs. It does not
rerun references, tune thresholds or turn a caller Boolean into authority.
The old four original bootstrap failures remain historical failures.

The full transitive algorithm imports, new runner, unchanged owner, exact Python,
Node and native-ps tools and prerequisite evidence are pinned. Large tool pins
are copied from previously verified metadata; fresh body verification happens
inside the bounded run before and after controls. `released:false` requires an
external root resource lease; the plan is not a release itself.

CPU1 and 256 MiB prospective growth are retained. Node uses 128 MiB old heap and
16 MiB semispace; 256 MiB is not a measured RSS quota. The unchanged owner checks
the shared conservative 15 GiB budget and declared joint other growth. Required
floors: tmp 512 MiB, source 128 MiB; owner output admission 352 MiB/live 160 MiB.
Workspace prospective admission is 384 MiB, output 16 MiB, each file below 8 MiB.
TMPDIR and Node cache are private workspace outputs; no inherited Node/Python/LD
flags enter the worker. `/proc` ownership must observe itself and live leaders;
the pinned bounded native-ps fallback does not promote an empty ledger.

Proposed invocation after a fresh explicit lease, using the final plan SHA and
joint reserve from root (the placeholders are not executable authority):

```sh
time -p timeout --signal=TERM --kill-after=5s 125s taskset -c 1 \
  /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python -B \
  /workspace/scratch/indoor-native-gnu-raw-adapter/experiments/ordinal-monocular-tracking-checks/run.py \
  --execute --plan /workspace/scratch/indoor-native-gnu-raw-adapter/experiments/ordinal-monocular-tracking-checks/plan.json \
  --sha256 FINAL_PLAN_SHA --other-growth-bytes ROOT_FRESH_OTHER_GROWTH \
  --reserve-basis ROOT_FRESH_RESERVE_BASIS
```

Success requires actual caller tool exit 0 and whole time below 120 seconds,
matching real v4 terminal/owner/inner receipt, exactly 27 unskipped passing tests,
source/proof/tool postguards and actual child/group/adopted cleanup. Caller must
capture live owner/worker/Node PID plus start tick then verify their absence and
sample final resources, OOM, disk and output after the real tool returns. Neither
a pending publication receipt nor the worker may self-assert actual tool success.
Failed controls remain failures; no unchanged automatic retry is authorized.

A passing result qualifies these analytic fixed-map controls only. It does not
qualify recorded/public feature replay, map extension, phone/Expo capture,
real-time throughput, metric scale, floor/up/heading, steady tracking or native
Android execution. Independent fixed-map PnP comparison remains a separate lane.
