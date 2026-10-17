# Prospective actual single-pass execution

Status: source reviewed and AST parsed only. This runner has not executed, opened
cached vectors/reference rows, or claimed any current storage/resource admission.
The original `../PLAN.json`, 35501382 source and all 21-control evidence are retained
byte-identically. This separate plan supersedes its two-pass *execution proposal*
for the real run; the authored two-pass helper remains useful test evidence.

Exact command, only after the parent releases an actual runtime slot:

```sh
cd /workspace/scratch/generic-web-cache-admission
/workspace/scratch/rgbd-odometry-venv/bin/python -B experiments/learned-revisit-ambiguity-support/execution/run_actual.py --execute --expected-plan-sha256 12f195f5747de77944b6f48dd56d3d0ce5acff34d0183551dcb1946e66cbc05a
```

The plan pins 13 source/aggregate files and the resolved interpreter bytes and cached NumPy2.2.6 wheel RECORD. Every nonempty wheel SHA256 entry must match actual installed bytes during future admission and postguards; only the small existing RECORD metadata was read for this source preparation. The
supervisor and worker verify the expected plan hash before loading any project
module. Helper modules execute the same bytes that were checked; the observer
independently checks the original five transitive source files before using them.
No old matcher/cache/output or application file is modified.

## Order and independent comparisons

1. Fresh resource admission, verified child subreaper, a single new process group
   and an exclusive one-shot claim under `/tmp/walkthu-magnetic-match-support-actual`.
2. Verify the old 477471-byte prediction metadata by its known 870033fe… hash.
   Verify and parse the fixed magnetic source once; retain all 269979 source rows,
   all 171 frozen training windows and all 1374 verification statuses.
3. Run **one** instrumented matcher pass using the unchanged orchestration. No
   baseline replay, extra directional DTW, heldout enrollment, new PCA or tuning.
   Compare every historical status/selected training ID/direction/raw anchor and
   every original split/index/comparison/pruning/visited-cell counter. Check the
   fixed 950/277/40/107 status denominator. Missing/ineligible/low-information
   alternatives remain explicit; no scores are fabricated for uncomputed DTW.
4. Durably persist predictions, complete support and both hashes. Save the seal
   receipt **before** the first reference file stat/read/hash. Any mismatch or
   cap failure retains failed/partial outputs and refuses label access.
5. Only then invoke the unchanged reference reader/labeler using the known
   115860468-byte provided trajectory hash. Check its full-query labels equal the
   previous aggregate, including 1127 nominal negatives, 37 false candidates,
   22 coverage unknowns and225 not-established negatives. Inspect all within-group
   alternative pairs with that same full-window 8m/100ms rule. Missing support is
   unknown; overlapping envelopes establish neither physical proximity nor a
   positive revisit. No covariance or GPS/RTK quality is silently treated as a bound.
6. Verify source identity and seal again, rehash the magnetic source, emit only
   aggregates for Git, then perform owned process cleanup and final publication.

The historical sealed metadata **does not retain binary64 winner distances**.
Actual historical score equality is unavailable and is explicitly false as an
availability claim in the seal/aggregate. The reversible source transform and
authored exact binary64 two-pass controls are separate evidence. They do not
manufacture missing historical score bits or prove the cause of the old 37 errors.

## Prospective envelope and failure handling

| Resource | Fixed plan |
| --- | --- |
| CPU | CPU1, one BLAS thread; shared-host contention recorded, no latency claim |
| Time | 300s from supervisor start; 280s work, 20s cleanup/publication reserve |
| Child address space | 2GiB, core dumps disabled |
| Shared memory guard | 15GiB anon+shmem+kernel; add 2GiB child + 128MiB root + 256MiB safety to each sampled observation |
| Additional jobs |Need separately charged forecast or no overlapping heavy job; not hidden in the above allowance |
| Output | 128MiB/file, 192MiB combined,32 files; 500000 directional records |
| Temporary storage |At least 736MiB free before child launch, 512MiB remaining while running |
| Overlay |At least 128MiB free throughout; completed worktree retirement is the parent's separate action |
| Monitoring | 0.5s best-effort resource/OOM/output checks, no OS memory reservation |
| Cleanup |Existing pinned owned-group/adopted-child helper; subreaper enabled before spawn; initial or final residue fails |

The 2GiB address-space allowance is prospective, not a measured memory result.
Signal rows are released before constructing the reference trajectory. Streaming
direction records avoid retaining raw vectors in support; only copied primitive
scope/group metadata stays in memory. The 128/192MiB limits are declared before
any real output, allowing the exhaustive maximum 469908 directional metadata
records without weakening numerical rules. A limit hit fails instead of truncating.

The final receipt and stdout clock are lower-bound observations; the caller must
retain the actual command exit/wall result. No timing qualification, physical
negative truth, population FPR, heading/floor/position authority, correction API,
phone generalization or paid/new data collection is introduced. Actual runtime
remains **HELD** until the parent explicitly releases it.
