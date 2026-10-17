# Full native backend: separate Android and GNU host targets

This is an unreleased source recipe. No full estimator compile, link, consumer
execution, Android runtime, mounted Service or physical result is claimed. The
historical d1 smoke and corrected 34-control TLS smoke remain separate in the
parent results directory. New full-build code has not been compiled or tested.

The Android target includes the parent CMake project and therefore its actual
fourteen mathematical TUs, unchanged continuity/graph/residual collectors,
Pattern51/FAST frontend, typed C ABI, model context and JNI marshaling. It creates
a **new** NDK x86_64 Android ELF, not a native copy of the WASM321a identity.
Generate the header with the recorded actual javac command before configuring.
Strict ELF inspection requires exactly six wb_* and five Java JNI exports,
actual TLS, x86_64 ELF64 and 16KiB load-segment alignment. Old walkthu_* wrapper
exports must not escape the library. Dynamic Android runtime dependencies are
recorded; linking does not prove loading, JNI delivery or execution on Android.
An extracted-file identity is required by the current context; APK-direct !/
loading is explicitly unsupported. No Service or Expo app registration is added.

The GNU target is a separate **Linux executable**, excluding JNI and liblog,
with the same fourteen pinned math sources, generated glue, Pattern51, serial
shim and observer sources. It exercises the real C ABI without an emulator.
An Android .so cannot be dlopened by the Linux host. Compiler/runtime/ELF/model
identities differ, so a host result cannot be called Android parity. The initial
recipe rebuilds all fourteen TUs. Prior native-unaffected.a reuse is not admitted:
its historical dependency records include stock-TBB header candidates and need
a separate preprocessing/ABI equivalence proof before reuse. No WASM object,
old estimator result, old physical profile or binary identity is borrowed.

`plan.json` records exact configure/build/inspection argv, tools, fourteen TUs
and candidate input closure. Actual dependency-only preprocessing must reconcile
every included path **before** expensive compilation, and exact depfiles/link
maps must reconcile afterward. In particular the GNU system-header union is
preliminary, based on retained actual native depfiles; missing paths stop that
platform until explicitly frozen. NDK platform and C++ headers and x86_64 link
runtime candidates are pinned separately. No environment include/library path
injection is allowed. CMake uses serial Ninja builds; this preparation does not
execute CMake, javac, a compiler, ELF inspection or consumer code.

Prospective phases are independently bounded: Android configure/header/closure/
compile/link/inspection/cleanup/publication <=1800s, GNU equivalents <=1800s,
and a later **separately frozen** real-case execution <=120s. They are serialized,
not parallel leases. Four GiB additional resident memory is a conservative
forecast, not a measured peak or quota; six GiB compiler virtual-address limit
is not RSS. Reuse the proven ownership/subreaper and .5s sampled shared15GiB/
OOM guard at execution. Actual joint admission, runtime overhead and measured
sampling gaps remain mandatory; no current full gate overlap is authorized.
Per-platform outputs are capped192MiB with128MiB overlay and512MiB tmp reserve.
Current headroom is not a reservation. Unknown headers, compile failures, aborts,
timeouts, surviving groups or failed final guards remain failed receipts.

The host consumer accepts `CASE_JSON CASE_SHA256 OWNED_0700_MODEL_PARENT` and
runs actual create -> creation witness -> submit -> declared pump batches ->
close in one fresh process/thread. It copies each response before the next call.
Input schema is `walkthu-native-core-case/v1`, exactly `schema`, `derivation`,
`model`, `frames`. Model is three pinned files: calibration/config/declaration.
Each file pin has absolute path, exact bytes and SHA256. Derivation declares
source_kind, clock_basis, raw_to_grid_identity plus a pinned evidence document.
Each frame declares ordinal/source_ns/capture_id/source_valid/width/height/
row_stride/gray/paired_grid/pump_batches; gray is a pinned file, paired_grid is
an array of [canonical_ns,ax,ay,az,gx,gy,gz], each call <=128 records. Source
nanoseconds remain int64 strings; vectors stay m/s2, rad/s and declared frame.
No adapter creates common acquisition timestamps or pairs raw sensor callbacks.
The separate derivation evidence must retain original asynchronous provenance.

No case is created or executed here. Before release, bind actual existing public
or authored image/model/IMU input and its causal raw-to-grid provenance. The
frontend accepts only its existing64..320 by64..240 bounds; do not resize,
change K or choose a physical calibration to make a fixture fit. A later case
must pin its exact processing/calibration/config and source/frame epochs. It
must be frozen before reading target metrics. Existing public measured data
cannot be relabeled authored, nor a derived grid relabeled original acquisition.
The consumer reports genuine replies, backpressure/waiting and retirement;
zero exit only means declared ABI calls completed. Geometry, full rank, physical
accuracy, source-clock mapping and provider/candidate eligibility remain unknown.
Every new case/process is a distinct run, never a reset of a failed native epoch.

Generate the prospective plan using the pinned Python:

```
PYTHONDONTWRITEBYTECODE=1 /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B /workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/full-build/plan.py
```

This source hashing command is not a build lease. The generated plan remains
released:false/execution_ready:false. Exact future commands are its argv arrays;
@OUT@ and case/model locations require fresh owned-path binding and explicit
resource admission before execution. All upstream license notices in the parent
THIRD-PARTY-NOTICES remain applicable, including Eigen MPL2 and individual terms;
the dependency closure is not uniformly BSD3.
