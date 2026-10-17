# GNU frontend witness target

This is a separate experimental GNU executable target. It reuses the **19 GNU
objects actually consumed by the old GNU link**, indices1–19 of its22-unit
compile database, and replaces only consumer0/backend20/frontend21. The three
fresh units are the unchanged frozen v2 file consumer included by this lane's
`consumer.cpp`, newly generated v2 backend, and byte-preserved frontend. No JNI,
NDK or WASM object is linked. Some GNU-compiled source paths contain “wasm”; that
directory name does not change the compiler/platform of the actual GNU object.

`plan.py` reconciles saved source/header/flag/include-order/object/link metadata
and freezes exact prospective commands. It does **not** admit current artifacts,
run canonical preparation, hash large current tool/object/header bodies, compile,
read sensor/reference bodies, or run the estimator. The source plan explicitly
requires those later checks. The generated source preview is not a build input.

The control source contains20 authored metadata fault tests and currently has no
actual result. Once separately released under a finite resource/cleanup owner:

```sh
python3 -B -m unittest discover -s /workspace/scratch/generic-web-cache-admission/experiments/native-basalt-gnu-front-witness -p test_reuse.py -v
```

That command touches synthetic metadata only. It must not be presented as a
current-object/tool/header audit, a compiler test, or new runtime qualification.
Future actual build commands and their exact ordered argv are in `source-plan.json`.
There is no standalone “build now” shortcut; current byte admission and a bounded
owner with receipt/terminal/tool-exit reconciliation are pending source work.

## Reuse and linkage requirements

The prior GNU completion (`b99f8244…`) and dependency receipt (`5745c96c…`)
bind22 actual compilation commands, actual `.d` sets and40 link inputs. The
original19-object cohort contains14 math units, support/residual bridges, fmt,
scalar FAST and detector entry. All19 saved core `.d` sets must exclude the old
ABI wrapper include/prepared directories. New wrapper headers therefore cannot
silently produce mixed old/new core definitions.

Before reuse, every selected source, object, depfile, consumed header, compiler
and linker input requires a **current** byte/realpath check. Reuse fails if any
record differs. Original `-I` order, defines and numerical flags are retained;
the fresh units only prepend the parallel v2 include directories and replace
declared source/output operands. The three fresh GNU preprocessor dependency
sets must be fully admitted before compile and equal the actual compile `.d`
sets afterward. The actual new22-object link order and link closure are checked.
The executable's own `dladdr` file digest is distinct from an APK/library digest.

## Fixed601 qualification

The only proposed public runtime input is the already frozen601-frame case
`a653a7ec…`: measured320×240 DS, config15, unchanged model files, raw timestamps,
paired grid and first-later samples. The original float64 INTER_AREA then
floor/256 pixel derivation is retained. No new data, resizing, interpolation,
threshold fitting, GT access, model assumptions or physical clock claim is added.

This consumer is **offline file-throughput**, not the old ABI1 source-paced
consumer or an Android execution. It hashes the actual frozen files before ABI
calls and emits separate protocol stdout and original diagnostic stderr. The
later runner must retain every actual call, exit, partial count and final native
retirement externally. New reply/witness output is budgeted up front; measured
filesystem admission must include the full prospective output and untouched
reserves. No output/capacity is inferred from current free space during planning.

Before the first frame, the later analysis admits actual child PID, new ELF,
declaration/model bytes and actual creation/registration. Expected per-frame
capture/time/ordinal/dimensions/packed-gray digest and first-later consumed time
come from the sealed case, not the residual packet. The canonical v2 witness
decoder verifies the separately serialized frontend affine/ID list, including
ID0, **before backend camera enqueue**. It joins that witness to actual current
geometry and applies the unchanged strict provider AND model-compatibility gate.

All601 raw emissions need an independent `createGNUProof` cursor even if the
policy retires. After sticky policy retirement, never call its register/complete
methods or recreate it. Remaining rows are explicitly `policy-retired`, no pose.
The actual full601 native retirement belongs only to the complete raw cursor;
it cannot close an earlier-retired policy cursor as if the policy accepted the
whole run. In an actual app, loss instead closes/re-scopes the runtime. The saved
prefix checks `[1,8,32,128,300]` are pure consumer re-evaluations, not new estimator
queries. Public summaries contain counters/hashes only; raw witnesses, pixels,
IDs, vectors and poses remain external.

Original GNU executable `f932aa71…` (1,936,800B) was a successful core build/ELF
check, not a shared library or native tracking qualification. The separate
`bbaec91d…`601 thin executable and old source-paced run retain their prior scope.
ABI1 lacked the independent frontend witness; its geometry remains UNKNOWN.
The old failed v2 whole attempts137/190 and zombie/RSS-UNKNOWN evidence remain
unchanged. A saved55-assertion metadata completion is not a new GNU build/replay.
All new physical/native/up/heading/full-rank/recovery authority remains unknown.

## License

New planner/control/wrapper text is MIT. The wrapper includes the existing MIT
v2 consumer without duplicating it. Canonical provenance/license files are pinned
in the source plan, including the v2 `THIRD-PARTY-NOTICES.md`. Basalt's BSD3,
Eigen MPL2, Sophus MIT, fmt MIT, nlohmann/json MIT, cereal BSD3, magic_enum MIT,
OpenCV-derived scalar FAST BSD3 and applicable GCC/libstdc++ runtime notices
remain required for an actual artifact. No license reclassification or public
raw-data redistribution is performed here.
