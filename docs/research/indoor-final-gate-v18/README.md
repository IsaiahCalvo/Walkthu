# Workspace-backed full gate v18

Executable source is ready; **the real gate and output cutover have not run**. Only new authored workspace fixture directories were used. No application/config/SDK/cache body was modified. Primary-source hashes and exact reversible runner derivation are in `source-audit.json` and `derivation.json`.

`run.py` derives from the unchanged v12 outer runner. The actual inner `scripts/check-application-gate.py` is reused and pinned, not forked. It still runs exactly `npm run verify:lint`, full stage, Node22 v22.23.3 with2048MiB heap, one worker, execution3600s/preflight30s/cleanup20s/postcheck30s, outer3740s, prospective3GiB, .5s best-effort15GiB conservative/OOM monitoring and8000-sample capacity. `resource_watch.py` is byte-identical to v12. Tmp512MiB and workspace128MiB live floors remain independent.

The new attempt directory and child `TMPDIR` are fresh workspace paths. Before cutover, workspace must additionally have419,430,400B available:224MiB prospective Next output +48MiB other writes/temp +128MiB floor. This is an admission allowance, not a disk quota or proof the future output will fit. Programs ignoring `TMPDIR` can still write tmp; its512MiB floor remains monitored. Inner application receipts/logs still use their existing workspace location. No cache or previous output is deleted or moved between filesystems.

After guest cleanup, app source freeze and exclusive release of all output readers/writers, freeze the **current** root and old Next binding:

```sh
/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python /workspace/scratch/indoor-runtime/docs/research/indoor-final-gate-v18/freeze.py --root /workspace/scratch/indoor-runtime --plan /workspace/scratch/walkthu-full-gate-v18-plan.json --label full-v18 --output-readers-released --release
```

This command is **not yet executed**. It reads/hashes the preserved old target at that future point, records old alias inode/device/mode/mtime/text plus full streamed target inventory, and prints the plan SHA and exact runtime argv. Use that printed literal SHA in the next command; no guessed current-app snapshot is published here:

```sh
taskset -c 1,4 /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python /workspace/scratch/indoor-runtime/docs/research/indoor-final-gate-v18/run.py --plan /workspace/scratch/walkthu-full-gate-v18-plan.json --plan-sha256 EXACT_SHA_PRINTED_BY_FREEZE
```

The root must separately release the actual full gate after fresh resources and no competing heavy jobs. The freezer defaults to an unreleased plan unless `--release` is explicit. Its output directory contains a fresh UUID. Plan paths and attempt labels cannot replace earlier evidence. Root will obtain an exact-hash command after source integration; a current executable full-gate plan cannot honestly be frozen while JS still owns app edits or the guest/output readers remain active.

The wrapper validates the exact old binding, renames the old `.next` symlink to its private attempt retention directory, then creates a fresh0700 **real** project-local `.next`. This preserves installed Next's documented default `distDir`, hardcoded bundle audits and tsconfig type paths. Next's installed `cleanDistDir` implementation visits `.next` children; leaving the old symlink in place would expose its preserved target to cleanup.

On full success, fresh `.next` stays in place and the original alias remains separately retained. On failure, **after owned cleanup**, the whole fresh `.next` directory is renamed to `failed-attempt.next`, then the exact original alias is restored. Original target contents are independently reverified, not inferred from the old planning receipt. Late final-resource failure can demote a provisional success and restore the original binding. A changed/foreign fresh-directory owner, modified saved alias or incomplete cleanup fails closed without overwriting that foreign owner. Target drift fails verification and restores the owned original alias while preserving failed output. The wrapper never calls a recursive delete. Host loss/SIGKILL cannot run restoration; the pending receipt and both directories remain for explicit recovery, with no automatic retry.

The .5s resource monitor remains active through primary binding finalization and durable first publication. The inherited final sample and postcheck still qualify success; failure after provisional finalization triggers restoration. The additional abort check after cutover prevents spawning the command if a resource/interrupt failure occurred during cutover. Endpoint/source checks are finite; this does not prove no unrelated external process exists. Exclusive output-reader release is an explicit prerequisite, not a global-process inference.

Actual authored controls:14/14 PASS, exit0,0.640828445s, CPU1, child256MiB AS,45s whole/35s child, own256MiB+other source128MiB forecast, OOM0, exact source before/after, owned group absent. Fixtures covered success/failure retention, original alias identity, target/alias drift, existing destinations, foreign active owner, cleanup refusal, late failure restoration, reversible source derivation and independent tmp floor. Source hashes in that receipt intentionally retain the pre-disk-addition snapshot.

One subsequent authored419430400B boundary/refusal control PASS0.011989975s, child-free,256MiB AS,45s cap, fresh joint own256MiB+JS2.55GiB+other128MiB admission, OOM0. No broad suite repeat or actual gate was run. The final guard/abort source delta is explicit in the source audit; final Python AST parse and exact inverse derivation passed. These are authored lifecycle/source controls, not whole-application verification.
