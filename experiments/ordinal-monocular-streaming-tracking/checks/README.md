# Combined streaming-map and third-view controls — unrun

This single owned stage executes the exact nine tracker tests from root
`19831868` and nineteen third-view tests from Dense `d78a42e5`, once each. The
standalone nineteen-test stage is held. Runtime/helper/test bytes are unchanged;
normal dependency cherry-picks only materialize the source. No public images,
reference/GT, native kernel, camera or app is executed by these authored tests.

The source-only fixture audit is pinned in the sibling bootstrap review. Its
48-seed/32-new geometry and frame4 birth / frame5 independent check / frame6
new-only handoff remain actual falsifiers, not presumed passing output. The
negative with contradictory later observations must also pass its original
assertions. No threshold, correspondence, model, count or test is changed here.

Port of the reviewed 27/34/53 v4 runner, with count/schema/command/output changed
to 28, CPU3, and 512 MiB prospective growth. V4 itself is unchanged. Budgets:
100 work / 8 cleanup / 8 publication / 4 tail = 120 whole. Every sample additionally
requires all three shared OOM counters to stay zero. Root supplies fresh other
growth; a prospective full-app3 GiB plus joint-source256 MiB is 3489660928 bytes,
not an implicit lease. The 512 MiB figure is a forecast, not measured/enforced
per-process RSS. Node old heap128 MiB + semispace16 MiB, one serial test worker.

`plan.json` binds the full transitive relative JS import graph, source/license
provenance, audit/upstream proof summaries, runner and exact cached
Python/Node/native-ps/v4 owner. Large tool pins are copied from known actual
metadata and freshly body-verified inside the bounded stage before and after.
Source AST bookkeeping is not a test run. Unknown OS runtime DSO closure and
RSS coverage remain explicit; there is no native/binary identity equivalence.

Fresh output/cache/TMPDIR are owned workspace paths. Same reviewed floors:
tmp512 MiB, source128 MiB, prospective workspace384 MiB, actual owner output
admission352/live160 MiB, output cap16 MiB, individual files <8 MiB. Inherited
Node/Python/LD flags are cleared. The ownership observer must see itself and
actual live owned leaders, using pinned native-ps fallback if needed; absence of
/proc/task/children never proves cleanup.

After root GO, invoke pinned Python with this `run.py --execute --plan .../plan.json
--sha256 FINAL_SHA --other-growth-bytes FRESH_ROOT_BYTES --reserve-basis ...`
under Bash reserved `time -p timeout --signal=TERM --kill-after=5s 125s taskset -c 3`.
Actual tool exit0/full Bash invocation <120s, exact28 unskipped passing methods,
named positive/negative gates, held source/import/tools/plan, matching genuine
v4 worker/owner/terminal hashes/phases and all owned/adopted cleanup are mandatory.
Caller captures PID/start/group and independently checks post-terminal absence,
all three OOM counters, disk and output. Inner postpublication timing is only its
documented lower bound, not the full Bash invocation. Preserve every failure;
no unchanged automatic retry or public replay follows without a separate lease.
