# Actual generic context artifact build

The AS2 plan `e9fc9d3d19022c70fc095554efe563eb3305759addeaa6a9238b38f9e3467fa5`
passed in 51.684s / 600s. The earlier `097d` plan with a 6GiB address-space limit
remains historical and unexecuted. The actual new wrapper used a 2GiB per-process
virtual address-space cap; the 256MiB helper estimate was explicitly not a quota.
Three new dependency guards passed in a separate 0.834s / 30s attempt. The earlier
20 loader and 6 source controls were unchanged and were not repeated.

All 1,663 source/tool/model/cache inputs matched before/after. Full preprocessor
dependency admission (1,103 canonical headers) passed before compilation; the
actual compile's `-MD` map was exactly equal. All 15 files across both original
TBB namespaces and the WASI include root were pre-pinned. No missing header was
admitted after artifact generation. The old baseline relink was byte-identical.
The unchanged estimator, bridges and numerical objects were reused with their
actual compiler commands, depfiles, completed object hashes and current complete
input guards. No extra SDK archive verifier ran.

The wrapper compiled in 45.417s and linked in 0.813s. All stage groups were absent
at terminal. Sampled conservative memory peaked at 10.431GB, OOM counters stayed
zero, and temporary-filesystem free space stayed above 1.783GB. Maximum observed
resource-sample gap was 1.530s; the 0.5s target is best effort, not a memory quota
or an aggregate RSS reservation.

The actual module is 5,295,052B,
SHA `321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516`.
The owned readonly three-file host is 83,508B,
SHA `dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8`.
Build receipt SHA:
`adbceeecc30771b2dfcd6f3abe7eaf5378596daa61e8a26637adf9f1104617f9`.
Exact safe source/command/dependency/resource evidence is in the adjacent
`basalt-generic-context-AS2-actual/` directory; publication SHA:
`6b90fd36bcc22570730fd497394e78e2ef29492aea7ff8af5671e19e00a7eaea`.

**The module is unexecuted.** The production registry is empty and runtime
readiness remains false. Matched public model contexts, actual creation/lifetime
and byte/number parity still need a separately frozen qualification run. That
test bootstrap must be explicitly qualification-only; it cannot mark an untested
artifact production-qualified merely to satisfy its own loader prerequisite.
No app, packaged asset, physical calibration/clock authority, pose uncertainty,
strict-loss recovery or hardware/accuracy claim changes here.
