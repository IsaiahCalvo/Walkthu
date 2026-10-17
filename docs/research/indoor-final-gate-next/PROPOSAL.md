# Next full application gate — source proposal only

Use the unchanged full `npm run verify:lint`, one Vitest worker, Node22.23.3 with2048MiB heap, the existing3GiB prospective envelope and actual15GiB conservative/OOM3/disk guards. The new independent caller permits CPU1,2,3,4, leaving the assertion and case deadlines unchanged. It does not claim a speedup. No final HEAD, released input plan or future plan SHA exists yet; no freezer, Node, gate or output binding has run for this proposal.

The previous web stage passed303 files/2343 cases in1275.64s. Its largest reported duration categories were tests638.52s and environment373.88s; import117.44s, transform37.57s and setup9.36s were smaller. These are reported aggregate durations, not measured CPU or a disjoint critical-path decomposition. The retained reporter log has no per-file timings, so it cannot identify a particular DB fixture or assertion as the bottleneck. The previous independent observer recorded356.51 CPU-s by1275.5s; that is additional measured monitoring cost, not an isolated web profile. Keep the monitor/ownership cadence and finite bounds; wider affinity may reduce contention without claiming a corrected historical time.

Two workers are not selected. Installed Vitest resolves `fileParallelism:false` to one worker, then later overwrites `maxWorkers` from `VITEST_MAX_WORKERS`. A global value2 can therefore also parallelize the postgres project. The old retained memory measurements are cgroup-wide and overlapped disjoint jobs; they do not establish per-worker RSS. A conservative two-worker proposal adds a full2GiB worker heap to the old3GiB envelope, giving5GiB plus source256MiB, which did not fit the planning observation. No memory forecast is reduced merely to enable this option.

The source-evidence file pins the existing artifact helpers byte-identically to the ten actual controls on a8f8af00 (tool0, complete Bash2.07s). Real prior full-gate failure also restored all three original bindings. Keep those helpers unchanged: original `.next` symlink and its target are retained, real `packages/shared/dist` and exact web `tsconfig.tsbuildinfo` are renamed normally, successful new outputs remain, and failures restore originals while retaining owned failed outputs after cleanup. No recursive deletion, old-cache cleanup or old-artifact overwrite is part of the gate. SIGKILL/host loss can leave pending ownership requiring explicit recovery.

One unapplied source-closure patch is included. Both actual original/generic pipeline modules import `go-webview-vio-bridge/bridge.cjs`, which requires `go-vio-runtime/contract.cjs`; the current supervisor's tree list omits the latter namespace. Adding that exact existing tree makes the existing freezer and pre/post checks bind it automatically. Root must review/integrate the patch before the final freeze. It changes no application code, assertion, timeout or verification command.

After browser QA and905 settle, integrate the fixture follow-up fbead818 and intended source/proofs, hold final main HEAD and dependency aliases, release all browser/devserver/generated-output readers and writers, then freshly admit the whole resource envelope. Planning observations here are not admission or artifact fingerprints. Retain the419430400B workspace prospective floor (224MiB Next +48MiB other/temp +128MiB live floor), actual128MiB workspace and512MiB `/tmp` floors, no OOM resets, and workspace-only new TMP/TEMP/cache. Browser output can consume this margin, so recheck after its cleanup. Additional compute is not pre-authorized by the proposed source-only256MiB other-growth allowance.

The existing freezer is the concrete future entry point, only after root's separate freeze GO:

```text
PINNED_PYTHON -B /workspace/scratch/indoor-runtime/docs/research/indoor-final-gate-v18/freeze.py
  --root /workspace/scratch/indoor-runtime
  --plan FRESH_ABSOLUTE_WORKSPACE_PLAN_PATH
  --label FRESH_LOWERCASE_LABEL
  --output-readers-released --release
```

Use its actual printed plan SHA and final source commit, then await root's separate run GO. The new independent caller source is `observe.py`; root can stage its exact bytes at a retained external source path or run the integrated source directly. It creates only a new explicitly named external observer directory and requires a released exact plan:

```text
time -p PINNED_PYTHON -B /workspace/scratch/indoor-runtime/docs/research/indoor-final-gate-next/observe.py
  --plan ACTUAL_FROZEN_PLAN_PATH --sha256 ACTUAL_PRINTED_SHA
  --source-commit ACTUAL_FINAL_HELD_MAIN_COMMIT
  --output-directory /workspace/scratch/walkthu-full-gate-current-observer-FRESH_NONCE
  --other-future-growth-bytes 268435456
```

The command remains full verification: lint, all shared/web/mobile tests including both web projects, bundle-audit tests, all three typechecks, shared build, Next production build and client bundle audit. Previously passing stages are not skipped. Keep original30/3600/20/30 inner phase caps and3740s outer cap. Actual external tool exit0, complete Bash duration, source/tool pre/post, OOM/floor observations, actual whole-command pass and final known PID-start/group absence are all required. Receipt timing is a lower bound until the independent real terminal covers publication. This proposal does not promote any historical failure, component result or source AST check to a full application pass.
