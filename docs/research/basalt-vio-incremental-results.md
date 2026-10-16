# Actual incremental Basalt kernel: native passed, first WASM build incomplete

This changes the real estimator from a deferred all-input worker into an explicit
one-camera-target pump. It retains persistent preintegration/lookahead state and
the original numerical target body and measure/optimization/marginalization
suffix. Actual native execution passed; the first WASM estimator compilation hit
its180s unit cap. No complete incremental WASM module or browser/phone execution
exists at this checkpoint. The earlier full **batch** WASM module is a separate
milestone, not evidence that this new incremental kernel ran in WASM.

## Frozen inputs and implementation

The isolated lane starts at root a2776d3. `experiments/basalt-vio-incremental/`
contains MIT-authored API, lifecycle adapter, exact Basalt patch, actual C++
streaming driver, build/replay tools, controls and frozen protocol. Basalt and
headers retain BSD-3-Clause; existing dependencies and SDK remain outside Git.
No new dependencies, sensor recording, truth, private trace or owner walk was
used. The known ideal authored stereo/mono/empty121-target fixtures,61-target
prefix and121-target future mutation are exactly the prior pinned batch inputs.
Existing native and batch outputs are independent comparisons, never inputs to
the kernel. The scorer alone opens those saved reference outputs.

The typed C++ API admits owned, finite, exact-int64-clock IMU snapshots, then
pumps a current observation target only when strictly later raw IMU is available.
Temporary WaitingImu consumes and emits nothing; WaitingOutput prevents a
blocking push. Exact duplicates are idempotent. Conflicts, backwards/gapped
clocks, malformed or oversized features, attached images and nonfinite affine
matrices fail explicitly. Maximum300 pending IMUs,512features per camera,
1024total and16outputs. Camera admission is250ms; the existing stricter diagnostic
support gates are unchanged. EOF never hides a pump; reset is a fresh engine with
an unknown physical world. Numerical mutation is failure-latched before it starts.
The legacy explicit-pose initializer is rejected before any mutation.

The raw-consumption hook records the actual popped source clock before calibration
or temporary retagging. Ingested, consumed, target and host receipt/emission clocks
are distinct. The current target emits before another input line is read; no
older poses are backfilled. The C++/Python command harness preserves int64 JSON
clocks without JavaScript parsing. A future C ABI must use canonical decimal
strings for nanoseconds. No C ABI/browser worker is claimed in this checkpoint.

## Actual build and execution

`results/stage1/build.json` records401.946s for the first build, including26 actual
native/WASM dependency-preprocessor checks, successful native estimator104.451s,
driver38.473s,controls26.786s and links. The changed derived-class layout was
checked against every cached unaffected translation unit in both environments.
Only the original estimator was removed from a copy of the native archive; the
other13member bytes remain exact. Cached WASM1..14object/compiler/source identities
were independently checked. No factory object seeing the changed layout is reused.

WASM estimator0 was SIGKILLed after180.319s, with no completed object/module.
The original persisted900s wall deadline expired during audit/tooling amendments;
no retry or reset was performed. Native binaries were retained and rehashed.
A separately declared stage2 may complete the missing WASM units; it cannot turn
this first-stage failure into a successful first attempt.

Before native execution, one preflight correctly rejected an amended test-only
file. Its failed receipt and all not-executed denominators remain in history.
An independent source review also caught CLI argument shadowing before a candidate
was launched. The corrected runtime records exact old/current hashes for the
three explicitly permitted tooling/test amendments; compiled numerical/API/driver/
control/protocol inputs remain unchanged.

The actual native-only phase then exited0 in5.226s:

| Check | Actual result |
| --- | --- |
| Authored API cases inside normal control |15/15 passed |
| Native subprocess controls |7/7 passed, including expected hard failures |
| Five replay query coverage |545/545, no missing/extra/duplicate/reordered output |
| Three original-native comparisons |363states, exact zero component difference |
| Full batch comparison |maximum saved3.684e-12 authored-metre translation difference |
| Truncated-prefix and changed-future controls |both61-state prefixes exactly unchanged |
| Ingested/consumed watermark violations |0 |
| Empty-feature eligibility |0/121 |
| Qualified physical positions |0 |

Normal controls exercise strict no-data yield, owned snapshots, duplicates,
conflicts/backwards/gaps, fresh reset parity, EOF/closed state, nonfinite inputs,
capacity/output backpressure and irrelevant pressure. Separate actual processes
hard-fail nonfinite initialization bias and unsupported explicit-pose initialization.
Parser controls accept a valid tiny integer stream and reject fractional clock,
integral-float clock and fractional feature ID before truncation.

`execution-native.json` explicitly has selected_phase_passed:true and passed:false:
all five WASM cases and eight WASM subprocess controls remain not-executed. The
source snapshot remained unchanged during the actual build and native phase.
After exit, exact process inspection found no remaining compiler/driver/control
children, and the shared CPU lane was released to OpenVINS.

## Evidence and limits

The first build receipt SHA256 is
346a407103bcf89c30372f61169bebc649a6f3095a07a6a725166defb00d6d45;
native execution is
4a5b2552b06b4d0692b829632231ab27dac628197e72c24cc2e694a8db3ec606.
The results directory contains aggregate receipts, source audits and11passing
Python checks. Original executed tool versions are preserved under history;
no images, raw trajectory/feature rows, GT, binaries or customer documents are
committed. A post-run notice correction clarifies that native links pinned
oneTBB2022.0.0, while WASM uses the serial shim; the original frozen notice is
retained byte-for-byte. It changes no executed source or numeric evidence.

Independent source preflight passed80checks; actual native aggregate review passed
90checks and rehashed source, binaries and all input/output byte identities.
The independent reviewer did not rerun a compiler/candidate or parse trajectories,
so saved numeric residuals are owner calculations. Authored elapsed times are
cloud wall time, not phone speed, CPU time or end-to-end capture latency.

These are ideal known calibrated authored regressions, not physical localization
accuracy, carry-heading qualification, map registration or recovery. Logical
feature IDs are not a VIO world frame. Real camera calibration, acquisition clocks,
extrinsics and IMU synchronization remain required and unknown for stock Go.
No native/live provider, metre position, walking direction or floor is enabled.

Next executable task: independently review a separate bounded stage2 completion
plan, reuse the exact native objects/binaries and14unchanged WASM math objects,
compile only the missing WASM estimator/driver/controls, then execute the same
frozen WASM controls and five cases against these native outputs. After it passes,
the parent can link a thin persistent C ABI/browser reactor without rebuilding
or replacing estimator equations.
