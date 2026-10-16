# Actual Basalt preintegration runs in WebAssembly

The unchanged licensed Basalt IMU-preintegration component now compiles and
executes in a cloud browser as real WASM. It matches its native reference exactly
on the two declared authored motion cases and rejects every declared clock,
frame and nonfinite-input guard case. This removes a concrete component/toolchain
portability uncertainty; it is not full VIO, Go execution or a qualified phone
position provider.

## Frozen scope and inputs

Initial acquisition/build bounds were committed in `689f88a`, before downloading
a tool. The final original C ABI and exact authored cases were committed in
`a87c250`, before compilation or execution. [The protocol][protocol] retains both
stages. The existing source owner released its serial compiler lane before this
build started; no concurrent heavy compiler was added to its budget.

[component.cpp][component] calls the unchanged
`basalt::IntegratedImuMeasurement<double>::integrate` and `predictState` from
basalt-headers commit `aa441ba3e51050c47ba1902537792a2e4db7e43d`, associated with
Basalt commit `0f3b2b52c807f70ff4e2973ce253c73329eea7bc`. Existing Eigen5.0.1 and
Sophus1.24.6 source caches were reused read-only. Git pins/cleanliness and both
archive hashes plus **2,020 extracted regular-file hashes** were checked before
compiling. No upstream source, numerical equation, source clock or dataset row
was changed. Both targets compile the same original wrapper and original
preintegration template.

The original C ABI parses canonical decimal nanoseconds to int64, preserving
`1234567890123456789` through integration and returning exact final watermark
`1234567891123456789` as decimal text. No JS double carries those source times.
The wrapper updates its watermark only after the synchronous upstream integration
returns; it is not a queue-ingestion watermark. Upstream prediction leaves its
state timestamp untouched, so the wrapper returns this explicit integrated-input
watermark separately instead of inventing a timestamp in upstream state.

The two fixtures use200 samples at5ms intervals, zero gyro/bias, known authored
gravity `(0,0,-9.81)` and specific forces `(0,0,9.81)` or `(2,0,9.81)`. Expected
final x position/velocity are0/0 or1/2, with other components zero. These units,
frame and gravity are synthetic fixture assumptions, not device calibration or
physical-up evidence. Analytic and cross-runtime tolerance was fixed at1e-9
before execution. Negative cases cover duplicate/rollback/>100ms source gap,
malformed/range clocks, NaN/Infinity and wrong authored frame/epoch. Rejection
poisons prediction and subsequent inputs until explicit reset; cached numeric
output remains unavailable after reset or new input until current prediction.
No camera, visual observations, GT or private phone trace enters this component.

## Actual tool acquisition and compilation

The initial environment had g++ but no clang/wasm-ld/emcc/WASI SDK or wasmtime.
The official [WASI SDK27 release][sdk] metadata declares a **124,790,235-byte**
Linux x86_64 archive and SHA256
`b7d4d944c88503e4f21d84af07ac293e3440b1b6210bfd7fe78e0afd92c23bc2`.
The observed download matches both. Its12,819 entries and411,302,285 regular-file
bytes fit the frozen500MiB compressed/2GiB extracted limits. Absolute/traversal,
escaping link and device members are rejected before extraction; Python's data
extraction filter provides a further containment check. Tools remain outside Git.
This digest is official release metadata via HTTPS, not a separate signed
attestation. [Acquisition evidence][acquisition] records the36.421s operation.

Only one compiler ran at a time:

| Target | Compiler | Actual duration | Result |
| --- | --- | ---: | --- |
| Native C ABI/reference | g++14.2.0 | 15.796s | exit0 |
| WASM reactor | WASI SDK clang20.1.8 | 31.636s | exit0 |

Total compilation was **47.435s**, within600s; both compile logs were empty.
The native artifact is73,320 bytes and the WASM artifact is **2,771,440 bytes**,
SHA256 `3a692acc6a722969f10feba73bf4792507abe011d5067ea8c49579b93e7cd391`.
Binaries stay external. Exact commands, flags, source/artifact and empty-log
hashes are in [build evidence][build]. The WASM target uses the normal WASI
reactor ABI, no exception support, no TBB or worker emulation and no substituted
Eigen/Sophus/Basalt implementation.

## Executed comparisons

| Runtime | Assertions | Negative guards | Maximum analytic error | Maximum native difference |
| --- | ---: | ---: | ---: | ---: |
| Native reference | 488 | 13 | 8.882e-15 | reference |
| Node24.19.0 WASI preview1 | 506 | 13 | 8.882e-15 | **0** |
| Offline cloud Chromium | 506 | 13 | 8.882e-15 | **0** |

The Node/browser harness additionally checks stale-output suppression and its
reference guard inventory. Both execute the actual compiled component exports;
JS supplies authored inputs and checks outputs against native and analytic
references. No JS function supplies numerical integration or an expected positive
result to WASM. Every declared guard returns its exact expected category; source
ns strings roundtrip exactly. [Native aggregate][native] omits its external
comparison vectors; [WASM execution aggregate][execution] contains counts/errors,
source hashes and runtime/import metadata, not sensor/trajectory rows.

The one browser orchestration finished in **43.449s** under a60s ceiling. That
ceiling is supplied by the caller's `timeout 60`; `check.cjs` has no independent
internal deadline, so reruns must retain that external process limit. That
number includes browser launch and IPC transfer of the2.77MB artifact as a JS
number array; it is **not** a component processing latency or phone throughput
benchmark. A real local DOM loader should use an ArrayBuffer/bundled asset rather
than copying this cloud harness's driver transfer. Post-run linear memory was
16MiB; no maximum-memory or long-run heap/battery qualification follows.

The module has ten WASI function imports. The browser links explicit argument,
environment and stdio host adapters; unimplemented host calls throw. **None of
the host imports was invoked** during initialization/these computations. This
supports a standalone browser component path without claiming a complete WASI
filesystem/process environment. No math, thread or estimator stub was used.
The check was network disabled. `crossOriginIsolated` was false and
`SharedArrayBuffer` undefined, so it establishes no pthread support.

Python syntax, JS syntax and `git diff --check` pass. No app/shared package was
edited or installed and no broad app gate is claimed by this standalone lane.
[Validation manifest][validation] hashes the actual source, tools/results and
runtimes. Original wrapper/build/harness code has a scoped [MIT notice][license].
Basalt remains BSD-3-Clause, Eigen MPL2.0, Sophus MIT, and WASI SDK/LLVM/libc++/
libc retain their original notices; this experiment does not relicense upstream
code or distribute its compiled binaries/tool archives in Git.

Independent read-only review confirmed the exact component/binary identities and
actual upstream calls. A separate cheap execution of the same WASM passed97
additional int64-boundary, gap, poison/reset and index-bound assertions with zero
host calls. These do not add nonzero-gyro or carry qualification: both original
motion fixtures have zero gyro.

The frozen checker has an orchestration limitation: the caller's external
`timeout60` can terminate it before its JS catch publishes failure, and the
checker does not clear an older `execution.json` at startup. A future interrupted
rerun must therefore not treat that path alone as fresh success. The current
recorded invocation exited0 and produced the recorded hash; this limitation does
not invalidate that successful numeric run. A separately versioned checked runner
now publishes a fresh pending run identity before starting long work and retains
pending/failure after interruption; this stage preserves the executed checker.
`checked-runner.cjs` copies bounded inputs and the exact checker source into a
unique owned directory, records their hashes and validates only new regular-file
outputs. It never removes arbitrary prior files. Ten authored tiny-child tests
pass, including stale preexisting success, external SIGTERM/SIGKILL, own timeout,
exact nonzero child exit, malformed/missing/rejected output and input/output
bounds, reserved receipt names and rejected async validators. These validate orchestration only; the43.449s browser run was not
repeated and its original evidence/source manifest stays unchanged. SIGKILL can
leave an owned child process alive, so an external supervisor must also clean up
that child process group; the fresh receipt remains pending instead of success.
Use one runner per prefix. Independent review reran all10 tests (0fail,1.487s),
verified the frozen source/inventory and found no remaining blocking defect.
[Runner validation][runner] records the separate stage; the original validation
manifest describes the9c25f6d snapshot, before these additive README/report changes.

## Actual nonzero-gyro follow-up

The separate [angular protocol][angular-protocol] and exact original wrapper,
build and checker were frozen in `ffc01c1`; independent preflight identified a
native-only cached-rotation hazard before compilation. The original native
`bp_predict` could unlock an older additive rotation cache after reset/new input;
that symbol was absent from the WASM export list, so this was not an observed
browser-path defect. Amendment `e938b82`, frozen before either compile, removes
the rotation cache. The guarded getter computes actual unchanged upstream
`predictState` from the current serial measurement. Thirty native-only reset,
original-ABI mixing and new-input probes guard the specific defect. The original
`component.cpp` and upstream mathematical sources remain byte-identical.

All five fixed one-second cases passed: positive/negative yaw, roll with known
authored free fall, ordered x-then-y rotation, and yaw coupled to body acceleration.
The last case tests midpoint quadrature against a continuous analytic arc, with
the predeclared2e-5 position/velocity tolerance. Others retain1e-9 p/v tolerance;
rotation and native/WASM parity tolerance is1e-10. The exact high-nanosecond origin
and final watermark are unchanged. Cases have known synthetic gravity, biases
and frames; none are phone calibration or walking-direction measurements.

| Actual runtime | Assertions | Largest native difference | Largest p/v analytic error | Largest rotation analytic error |
| --- | ---: | ---: | ---: | ---: |
| Native reference | 1,140 | reference | 5.356e-6 | 2.442e-15 |
| Node WASI | 1,185 | 2.220e-16 | 5.356e-6 | 2.442e-15 |
| Offline cloud Chromium WASM | 1,185 | 2.220e-16 | 5.356e-6 | 2.442e-15 |

Maximum rotation orthogonality error was4.441e-16 and determinant error6.661e-16.
The new serial native/WASM build took14.833s +55.183s = **70.018s**, within600s.
Both compile logs were empty. Its2,772,995-byte WASM has SHA256
`615bcf69cd304c453dbd8ddb6fa0a1a995483b2a7f7bca26ff40aae24b33be34`.
No tool was downloaded; the official SDK archive, compiler binary, clean source
pins and2,020 extracted dependency files were verified again.

The new browser invocation took **2.599s** using base64 module transport. It is
cloud orchestration time, not an estimator/phone throughput or latency benchmark.
The checked runner published fresh pending runID
`31d975f3-31d8-46d1-ad61-add5d8e32587` before launching this invocation and
finished success/exit0 with exact input/output/source hashes. The original43.449s
checker was not rerun. Zero WASI host imports were called. Observed memory was
16MiB, with no enforced maximum; `SharedArrayBuffer` was absent. This extends
actual angular component portability, without establishing Go/WKWebView,
threaded full-estimator support, physical carry, calibration, synchronization,
walking heading, real indoor position or VIO accuracy. [Dynamic validation][dynamic]
retains aggregate results and the historical preflight/amendment findings.
Independent review passed26 source/artifact/scoring checks, recomputed all five
saved authored native analytic/rotation metrics and verified exact compiled
source, binary, copied input, checker and receipt-output identities. It did not
repeat the successful compile or browser invocation.

## What this enables next

A free compiler and browser execution route for real Basalt math is now observed,
rather than inferred from a WASM add probe. The full estimator remains a separate
port. Its TBB queues and `std::thread` lifecycle, browser worker/memory support,
exception/build configuration and consumed-input/output-revision instrumentation
must be tested as actual code. Existing oneTBB Emscripten handling, including
`EMSCRIPTEN_WITHOUT_PTHREAD`, is a candidate configuration, not a proven serial
Basalt implementation or a reason to declare the port impossible. WASI and
Emscripten are different toolchain/runtime choices; this result qualifies only
the WASI component build.

The next bounded port can reuse this verified SDK/cache and wrapper: expose an
actual estimator step/consumption callback without numerical stubs, connect the
independent local current-feature-ID adapter, and compare authored stereo/mono/
empty-visual cases with the existing native estimator results. If retaining
workers, qualify a real threaded toolchain/host; otherwise record and verify the
explicit scheduling adaptation against native outputs. Keep raw source clock
and actual consumed-watermark evidence separate from output target/revision.

Separately, a capability-checked optional local Expo DOM component can load this
artifact through the already investigated free bridge. No physical installed Go
binary, WKWebView, camera frame freshness, camera/IMU synchronization,
calibration/extrinsics, metric scale, walking direction, floor or real-building
accuracy was tested here. Unknown native camera acquisition and calibration
continue to block qualified metric provider output. Those limitations do not
undo the actual component execution or require waiting for another owner walk.

[protocol]: ../../experiments/basalt-wasm/protocol.md
[component]: ../../experiments/basalt-wasm/component.cpp
[sdk]: https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-27
[acquisition]: ../../experiments/basalt-wasm/results/acquisition.json
[build]: ../../experiments/basalt-wasm/results/build.json
[native]: ../../experiments/basalt-wasm/results/native-aggregate.json
[execution]: ../../experiments/basalt-wasm/results/execution.json
[validation]: ../../experiments/basalt-wasm/results/validation.json
[license]: ../../experiments/basalt-wasm/LICENSE
[runner]: ../../experiments/basalt-wasm/results/runner-validation.json
[angular-protocol]: ../../experiments/basalt-wasm/dynamic-protocol.md
[dynamic]: ../../experiments/basalt-wasm/results/dynamic-validation.json
