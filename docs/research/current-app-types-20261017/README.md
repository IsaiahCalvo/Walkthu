# Current web and mobile type qualification

Actual read-only check on source `41b2fdaf` on 2026-10-17. This is a later leaf
qualification, not a replacement or retroactive extension of the full app gate.

Attempt v1 failed at the web stage with V8 heap exhaustion at the actual 768 MiB
command limit. Mobile did not run. It emitted no TypeScript source diagnostic.
The preserved receipt has a metadata defect: bounds.heapMiB says 256, whereas
commands.json and run.py specify 768. Do not use that receipt field as an actual
execution limit. Bash elapsed65.41s; supervisor64.357s; exit1; source1485 held;
Node group peak943910912B; process group empty and cgroup OOM deltas zero.

Attempt v2 completed both sequential commands with actual 2048 MiB stage heaps:

- Node24 TypeScript: tsc --project apps/web/tsconfig.json --noEmit --incremental false
- Node24 TypeScript: tsc --project apps/mobile/tsconfig.json --noEmit --incremental false

Both pass, actual tool0/Bash77.86s; supervisor77.1375s. All1485 pinned source/tool
bodies held, sampled Node group peak1382055936B under3072MiB, group empty, all
cgroup OOM deltas zero. Exact argv, Node binary hash, source bodies, supervisor
and unedited receipts/logs are adjacent. Python combined high water is unknown.
The source-pin list is not a complete installed dependency/output/cache guard.
NoEmit/incremental false avoids writing app generated artifacts. No native runtime,
physical device, accuracy, or later untested worker source qualification follows.

Prior full verify:lint PASS on frozen925a146b is recorded independently under
full gate evidence. Next: qualify the newly isolated native/browser worker graph
and actual viewer integration, then update branch checks for those new bodies.
