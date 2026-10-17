# Freezer-only controls and GNU selective rebuild preparation

This checkpoint prepares one authored file/schema test command. It does not execute the tests, import the freezer, read an actual case, configure CMake, invoke a compiler/linker or run an estimator. The prior 13-command/76-assertion witness proof remains separate.

## Requested exact light release

Plan: `freezer-controls.plan.json`; SHA256 `9f782a7ea67478cfe70556ff676812c6a0c1726f0cf79ff2dd6fc6f6d02a3c6b`.

```
timeout --kill-after=5s 55s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B /workspace/scratch/indoor-basalt-native-quality/experiments/basalt-retirement-witness/native-harness/run-freezer-controls.py 9f782a7ea67478cfe70556ff676812c6a0c1726f0cf79ff2dd6fc6f6d02a3c6b
```

Run from this native-harness directory. The supervisor is a narrow source port of the previously reviewed `../run-controls.py`; the complete diff is in `freezer-supervisor-source-port.json`. It requires CPU1, sums owned RSS under512MiB, limits both Python processes' virtual memory, requires fresh shared conservative memory +512MiB owned estimate +128MiB root metadata <15GiB, OOM0, tmp512MiB/overlay128MiB reserves and source/tool pins. It polls at0.5s and uses a child subreaper with all-state process-group/adopted cleanup. No other heavy job is assumed by the source plan; additional concurrency requires an explicit prospective forecast amendment before a release.

There is one20s phase,10 authored methods and no compiler. Work30s includes preflight; cleanup10s/post10s yields50s internal maximum. External TERM at55s and KILL5s later bounds the launched supervisor to60s. A pass requires actual sole-child exit0, exactly `Ran 10 tests` and `OK`, all source/tool pins unchanged, checked receipt and matching mandatory terminal/stdout hash, actual outer exit0 and owned0. A timeout/missing terminal is a failure, not partial success.

## Actual baseline proof and scope

Tracking commit8a338341 records the genuine GNU build and ELF completion. Its receipt b99f8244… authenticates22 C++ object files,40 actual link inputs, all22 retained compiler depfiles matching the admitted896-header closure, and the1,936,800-byte ELF f932aa71…. The original build's metadata-admission failure is retained and was completed without recompilation. That proof is GNU build/ELF evidence, not Android or model/runtime correctness.

The separate first8 actual consumer exited0, but its whole supervisor FAILED `JSONDecodeError` because original Basalt diagnostics share stdout. Receipt233eac43… and raw log0064685b… remain preserved externally. We inspected receipt metadata only, never the raw log. Tracking's prospective saved-log framing completion is not adopted here; this checkpoint makes no source/context PASS claim from that run.

## Executable selective rebuild source

`gnu-object-reuse.source.json` records every original TU, exact command/signature, object identity, retained .o.d identity and exact-receipt references/counts/hashes for every full perTU header path set. It references the exact actual dependency receipt5745c96c… for the associated header-byte map. These hashes are inherited proof, not a current-byte audit performed here.

`reuse-build/CMakeLists.txt` is a separate, unconfigured target. It imports19 exact original objects, replaces the chronological consumer, canonical529a estimator and prepared backend, then appends the witness bridge:23 final objects. The original22 object order is retained with replacements in their slots. The witness requires a new b6dbe355 estimator compile; the other13 of14 math objects need no source-supported rebuild if their full original perTU proof remains current. The alternative backend a506df1d, consumer and bridge need their own new compile/depfile evidence. The source-only full-build fallback remains unchanged.

Before any future configure/compile, a separately released supervisor must reverify each original object, .d, source and every admitted header byte; exact command/compiler/include order/definitions/flags; original source/tool/platform maps and aliases; and all actual link inputs before/after. New four TUs need fresh complete -MD preflight/actual depfile agreement and reversible prepared-source bindings. A fresh --trace/link-map must account for all23 objects and every library/CRT input. No reuse based solely on a basename or passing old ELF is allowed. Drift fails admission; it cannot be skipped as an unrelated header. Any genuinely affected extra TU needs an explicit new compile proof.

Prospective configure (NOT RELEASED; fresh source/prepared/output/tool and compiler-memory plan required):

```
CMAKE -S ABSOLUTE_native-harness/reuse-build -B FRESH_OUTPUT -G Ninja -DCMAKE_MAKE_PROGRAM=PINNED_NINJA -DCMAKE_EXPORT_COMPILE_COMMANDS=ON -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS= '-DCMAKE_CXX_FLAGS_RELEASE=-O1 -DNDEBUG' -DCMAKE_CXX_COMPILER=/usr/bin/c++ -DWR_PREPARED=FRESH_PINNED_b6db_a506_SOURCES '-DCMAKE_EXE_LINKER_FLAGS=-Wl,-Map=FRESH_LINK_MAP,--trace'
CMAKE --build FRESH_OUTPUT --parallel 1 --target walkthu_retirement_native -- -d keepdepfile
```

These are source templates, not an execution plan or permission to compile. Preserve the original GNU build/output archive and all failed receipts. No existing CMake/source/output directory is changed.

Current typed geometry remains64..320 by64..240. Real480/frame308 cannot be admitted, resized or relabeled here. It requires a separately versioned actual480 interface or a genuine complete incoming feature-ABI tape, not reconstructed diagnostic output. Observation completeness, selected public-state equality and successful disposal do not establish solver health, full rollback, conditioning, geometric or physical accuracy.
