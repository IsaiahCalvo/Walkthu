# Emulator capacity v19 — source metadata only

No worktree, source body, reference, artifact, cache, SDK or AVD was deleted or moved. No body hashes, symlink traversal, compiler, emulator or application runtime occurred. The original failed guest and its6G state remain untouched.

Two finite metadata passes examined122 registered worktree records. Each used CPU1/128MiB virtual AS and a30s cap, including publication, with Git optional locks disabled. The first strict pass completed25.465s/exit0. It retained four failed threaded-Git-status exclusions and rejected every artifact suffix, including the tracked product PDFium asset; only two tiny source checkouts remained. The original source and result are preserved as `audit-strict-v1.py`/`inventory.json`.

Root explicitly clarified that a tracked vendor source copy can be considered if its Git blob OID/size equals a protected root copy and the original ref remains. The second pass used **serial** Git index/status (`core.preloadIndex=false`, `index.threads=1`) with the same128MiB cap. It completed18.723s/exit0 and identified20 clean source checkouts, with429,993,984B of single-link allocated file footprint in total. Fresh resource admission included JS2GiB+own128MiB+other512MiB against15GiB; OOM counters remained0. The initial threaded failure cause was not independently established and is not attributed to a particular host limit.

The only vendor-binary exception was the exact tracked `apps/web/public/embedpdf/pdfium.wasm` source copy,4,626,775B, with identical root Git OID and an existing same-sized regular protected-root copy. Raw-like trace/CSV/JSONL, SDK/native binary/archive/cache/generated directories, symlinks, dirty/untracked/ignored worktrees, active worktrees and current math/observer/source-authority families stayed excluded. PriorV16/V17 candidate paths were explicitly excluded, so no prior retirement is repeated. All current active seven lanes, root, Walkthu, foundation and native APK remained protected; the original cloud-selftest and V2 bridge reference roots were also held.

Largest metadata-eligible allocated file footprints:

| Checkout | Single-link file bytes | Disposition |
| --- | ---: | --- |
| motion-20hz-admission | 41,308,160 | Conditional source proposal |
| indoor-camera-metadata-priors | 40,935,424 | Prior hold retained; **not proposed** |
| indoor-openvins-innovations | 33,107,968 | Conditional source proposal |
| indoor-openvins-calibration | 31,703,040 | Conditional source proposal |
| indoor-feature-observations | 26,775,552 | Conditional source proposal |
| ipin-attitude-audit | 20,570,112 | Inventory only |

The four-tree small proposal totals132,894,720B of single-link file allocation plus3,702,784B directory allocation (about130.3MiB combined). These are exact metadata footprint observations, **not measured reclaimed/free capacity**. Overlay behavior, concurrent writes and allocator metadata can change actual gain. Neither disk guards nor emulator's internal check may be lowered based on this estimate.

Every proposed tree has clean Git status with no ignored/untracked members, no walked aliases/cache/artifacts, an exact retained original branch/ref matching HEAD, and an existing Git commit. All large or data-like members have individual Git object/type-size restore bindings. All non-lockfile large/data-like members also match the current protected root's same-path Git blob and regular-file size, including PDFium, source screenshots and API/source evidence JSON. Historical differing root/nested package-lock files have their own independently retained original branch/blob restore basis; they are source dependency metadata, not unretained raw recordings. No fresh materialized body equality was claimed: Git status/index/OID plus stat were the allowed metadata evidence. Sparse full index counts are distinct from actually materialized files/bytes.

`proposal.json` contains exact heads/refs, large-member bindings and later **normal, no-force** removal commands. It is **not an executed or cleared retirement**. A clean Git checkout and root duplicate do not prove absence of current input/import/process references. The five current owner statements in `dependency-statements.json` now clear their exact current/prospective scopes. Fresh readable-process and alias guards remain mandatory before action; any reference, new unreadable scope or changed identity must hold the action. No new permission from the user is needed for already authorized reversible work, but the factual dependency check cannot be invented. Original refs/Git objects and protected root copies must remain after any later retirement, enabling a normal restored checkout.

Parent reports the failed emulator invocation used `-partition-size 6144` and `disk.dataPartition.size=6G`, initial workspace free1,095,786,496B and clone copies660,180,992B. Its FATAL did **not** report the required byte threshold. These are existing-attempt facts relayed by parent; this audit did not read AVD/log bodies. The potential130MiB source gain cannot be asserted to satisfy that unknown check or be turned into a fictitious6GiB target. Android's independent primary-source investigation must establish the valid next fresh-state/storage design. No old userdata truncation or hosted paid fallback is proposed here.


The prepared executor is a reversible derivative of the reviewed V17 normal-retirement source. `retirement-derivation.json` records every exact replacement and inverse byte equality. `guards.py` adds no-follow streamed Git-blob checks and exact approval/path refusal. `retire.py` allows only the four ordered paths above through normal `git worktree remove -- PATH`; it has no force, prune, branch/object removal, raw/cache deletion or manual fallback. All source blobs, original refs, root duplicate bodies, complete clean/no-ignored/no-untracked membership and known inbound dependency aliases are checked before removal. Each candidate is rehashed immediately before its own removal. Original branch refs and protected root copies are checked afterward. An interrupted partial retirement is retained as a failure rather than retried or described as complete.

The read-only process scanner is pinned to the reviewed V15 source and called with only the four new paths. Its readable `/proc` scope does not prove global process absence. Existing unreadable UID0 infrastructure PIDs221/274 may remain explicitly UNKNOWN; any new unreadable scope or readable match refuses. The alias check covers registered worktree dependency aliases and is supplemented by exact current-owner scope statements; it is not a universal scan of unrelated filesystem aliases.

All new refusal controls remain **UNRUN**. They create and remove only new temporary authored fixtures, never invoke Git/removal, and cover exact/wrong body, symlink/hardlink, mutation during a guarded read, exact no-force path/approval and incomplete/foreign approval refusal. The prospective finite command is below; its caller must first record the fresh declared memory/OOM/disk admission. This source snapshot does not authorize that command or retirement.

```sh
mkdir /workspace/scratch/indoor-capacity-emulator-v19-external/controls-ROOT-FRESH-UUID
V19_TEST_FIXTURE_ROOT=/workspace/scratch/indoor-capacity-emulator-v19-external/controls-ROOT-FRESH-UUID \
  timeout --signal=TERM --kill-after=5 45 taskset -c 1 \
  /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python -B \
  /workspace/scratch/indoor-runtime/docs/research/indoor-capacity-emulator-v19/test_guards.py
```

Controls apply128MiB virtual AS and the same own128MiB+JS2GiB+other512MiB future memory forecast against15GiB, OOM0, tmp512MiB/workspace128MiB floors. The retirement executor retains V17's240s whole bound,15s command bounds and45s normal-removal bound, CPU1,128MiB virtual AS and those fresh/live guards. Virtual AS is not an RSS observation. It checks guards at each streamed1MiB source read and every0.5s while awaiting a command. No candidate source-body hashing has been executed in this source preparation.

`approval-template.json` deliberately remains UNAPPROVED with both current-clearance approval flags false. Root must review this exact executor/helper/proposal, obtain actual control results, fill a fresh output UUID and commit the exact `approval.json` before action. The executor independently compares those approved bytes with the supplied ancestor commit. Its prospective command after that separate approval is:

```sh
timeout --signal=TERM --kill-after=5 245 taskset -c 1 \
  /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python -B \
  /workspace/scratch/indoor-runtime/docs/research/indoor-capacity-emulator-v19/retire.py \
  --approval-sha256 APPROVED_BYTES_SHA256 --approval-commit ROOT_APPROVAL_COMMIT \
  --root-confirms-committed-approval
```

Actual tool exit0, final receipt, terminal observation within240s and absent owned groups are required. This snapshot reports no reclaimed bytes. The estimated130MiB proposal is for a small forensic reserve shortfall, not a claim that it satisfies the emulator's separate2/5GiB disk requirement.
