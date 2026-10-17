# Final generic Android APK source binding

This is a source-only, unreleased plan for root `f0c96675b321890e82e5d19f985d6e39c2ba03fc`, production processing `0591ee87736c6c05e5131389da2d9f63c2ca35af856098e39f60d9d484a9a39e` and generic manifest `1a75d4303fc1518c4d2dce940d63566717520cdffea674e552af44536f269bee`. No build checkout, root source or old script was changed. No SDK utility, fingerprint calculation, prebuild, Gradle, compiler, APK inspection, SDK install or guest was run. Existing large tool/SDK/asset/APK bodies were not hashed. Only Git object metadata, source text, published JSON receipts and symlink metadata were read; the new binder was syntax-parsed without importing or executing it.

## Preserved successful pipeline

Reuse the exact existing wrapper `docs/research/generic-native-apk-build/run.py`, SHA256 `37b0ae52a97e838cdbae9cc159e609ed9cda48d8015e058e820768eace655c81`. It delegates unchanged to local `build.py`, strict `inspect.py`, the normal Expo SDK `createUpdatesResources.js`, and existing v12 resource/owned-process cleanup helpers. `prepare.py` is a new narrow port of the old stdlib-only binder; its diff is recorded in prepare-source-port.json. It changes the target commit/template, adds its own source/index identity, requires all509 target packaging source files to be present, and requires the54 previously verified selected tool/helper roles to remain exact. It does not build or calculate an SDK fingerprint. It has not run.

The old build actually passed478.237s, producing readonly58,695,471-byte APK `41ee745902d2d35be042714bc0618a05da66c232d5563ab2de680912186a5178` with actual fresh SDK=generated=packaged fingerprint `f61096cb12f90d1274847e640c783d0c68c01671`. Its source was0d38, processinga3d0 and generic manifest104e. Preserve that artifact and its receipts unchanged. It cannot qualify0591/1a75, even though the frontendfd775/backend321a/hostdc47/software receipt594b roles are unchanged. The new fingerprint and APK identity are unknown until a fresh build and inspection.

The target source pins generic manifest1a75 in the native module Gradle file and0591 in software-artifact.mjs. The materialized generic asset root is `/tmp/walkthu-native-realtime-budget-external/startup-materialize-42de747f-6350-475e-b24d-503111aa2c94/assets/apk-assets`. Its nine body files total9,206,061bytes; expected per-file hashes come from the actual materialization receipt/manifest and are listed in preservation-requirements.json. Legacy e5cd(7files/5,094,541bytes) and OriginalFlow4fbd(8files/8,387,272bytes) remain separate. All27 files including three manifests must be freshly verified during binding. No fallback to generic104e/88c is admitted.

This packages the existing native algorithm config3b4d/index7 and frontendfd775. The separate research config15/ede9, high-detail public frontends, provided calibration, accepted-budgetv2 or planned JNI experiment are not silently included in this APK target. Current failed realtime/unknown acquired-model results remain unchanged by packaging.

## Normal branch synchronization, not executed

Observed Native checkout `/workspace/scratch/indoor-native-apk` is clean for tracked changes on normal branch `build/indoor-generic-apk-20261016`, HEAD `0d38aa9d8a91299c8c539b19b07f8a4745f1b66d`. Git metadata confirms this commit is an ancestor of the target. Thus root can keep the existing branch and perform a normal fast-forward after the active full gate/build source freezes end. No branch switch, reset, forced checkout, cache deletion or detached cherry-pick is needed:

```sh
git -C /workspace/scratch/indoor-native-apk status --porcelain=v1 --untracked-files=no
git -C /workspace/scratch/indoor-native-apk merge --ff-only f0c96675b321890e82e5d19f985d6e39c2ba03fc
```

If current ownership/source changed in the meantime, stop and reconcile the actual branch; do not overwrite it. Preserve all ignored Android/Gradle/CMake intermediates and the exact symlinks in preservation-requirements.json. The four module build directories are only exemptions for untracked generated outputs; tracked edits inside them are forbidden. The target Git inventory has509 selected tracked packaging blobs, versus the old504. This is a Git object index, not a fresh filesystem SHA256 inventory. The future binder requires the exact key set, so a sparse checkout silently missing a newly imported file fails instead of producing a partial binding.

After root grants the future binding/resource slot, run the new binder from its integrated docs location using the pinned Python:

```sh
timeout --kill-after=5s 130s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B /workspace/scratch/indoor-runtime/docs/research/generic-native-apk-final-binding/prepare.py
```

Its normal120s bound covers fresh selected-source/tool/helper/asset SHA256 checks. It reuses build.py's exact pure source_inputs inventory through AST extraction, without project/SDK imports or main execution. Selected tools must equal the old54 known identities, plus the new binder and frozen target-index metadata. New expected inventories are written only to this docs namespace with release:false; generated Android's initial inventory is recorded separately. The old hard-coded0d38 binder and old plans remain untouched. Missing files, different tools, aliases, manifest/source pins or dirty source fail; no installation, sparse widening or new downloads are attempted.

Require the actual binder result `bound-unreleased-not-executed`, exactf0c source,509 selected source files,56 selected tool/helper entries and27 asset entries. Review the actual fresh output and resource handoff. Create a separate external released copy of plan.unreleased.json changing only release totrue, compute its exact SHA and preserve both files. Do not execute template.unreleased.json directly: it deliberately has empty current source/asset maps and release:false.

## Exact future execution and admission

The existing wrapper command is:

```sh
timeout --kill-after=20s 1590s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B /workspace/scratch/indoor-runtime/docs/research/generic-native-apk-build/run.py --plan <fresh-external-released-copy> --plan-sha256 <its-exact-sha256>
```

The1590s pass bound includes admission120, prebuild180, build900, strict inspection120, fresh SDK180, immutable copy30, cleanup30 and publication30. The outer20s kill grace is only failure cleanup, not a pass extension. Per-command final20s is reserved for termination/cleanup. No cached task list, old generated fingerprint or old APK substitutes for these phases.

Fresh admission requires CPU0, no other heavy job, conservative anon+shmem+kernel plus3.5GiB forecast at most15GiB, OOM counters0 and unchanged, /tmp at least512MiB and overlay at least128MiB, followed by the existing0.5s monitor through publication. This means a maximum fresh baseline12,348,030,976bytes for that forecast. The old resource observation is stale. JVM flags remain heap1536MiB/metaspace768MiB, Node heap2048MiB, one Gradle worker, in-process Kotlin and CMake parallelism1. The3.5GiB extra forecast is a sampled engineering estimate, not a reservation or sum-of-max-heaps guarantee. memory.current is separately recorded; the reused monitor's conservative definition does not include every cgroup field.

A prospective176MiB output allowance covers two64MiB APK copies plus48MiB logs/metadata. This is an estimate, not a new hard quota or observed free allocation; actual D8/native/generated growth is unknown and existing free-disk stops stay mandatory. Root must charge actual fresh output space before launch and preserve partial failures. Existing cached SDK/JDK/Gradle/NDK paths and relocated native ELFs are not re-extracted or cleaned.

The phases remain exactly:

1. Expo prebuild android --no-install, without --clean; actual public self-test/package/runtime config and all three native asset module autolinking checks within180s. Double build/self-test flags are explicit. Normal app/auth routes, updates URL and existing QR/lab defaults stay unchanged.
2. Existing build.py assembleRelease --abi x86_64 --self-test --jvm-heap-mib1536 --jvm-metaspace-mib768 --cap-seconds900. It forces build-tools36/NDK27.1/ABI filters through final DSL, disables JDK/SDK auto-download, uses the existing managed official-host proxy and1GiB metered TLS budget, and actual task ABI graph must be only x86_64. The proxy meter is not an OS-wide egress quota.
3. Strict inspect --abi x86_64 --require-self-test --require-original-flow --require-generic-flow. It checks current three full manifests/bodies, APK signature/package/update configuration and every packaged ELF's64-bit little-endian x86_64 machine62 header. Old26 ELF names are recorded for preservation; they are not fresh binary hashes or a claim that the new APK has the same inventory.
4. Require a newly executed createReleaseUpdatesResources marker once, generated=packaged fingerprint, and separate actual fresh SDK createUpdatesResources.js android <mobile> <fresh-dir> only-fingerprint <mobile/index.js> result equal to both. Fingerprint/workflow override variables are forbidden; EXPO_NO_DOTENV=1 is forced after environment merging. No dotenv values or credentials are read.
5. Byte-verified fresh readonly0444 immutable APK copy in a new wrapper UUID. Preserve exact phase logs/hashes, receipt, real outer exit0, actual stdout terminal object with provenance, final owned lists empty and resource summary. The existing wrapper emits its terminal to stdout; it does not create a runner-written terminal file. Never synthesize a pass terminal from a receipt alone.

All these phases, final binding and fresh resource admission remain unexecuted forf0c/0591/1a75. No install, guest boot, camera/Worker execution, natural carry, calibration or physical position qualification follows from this source plan or from a later APK build. A guest launch would be a separate resource lease and actual evidence binding.
