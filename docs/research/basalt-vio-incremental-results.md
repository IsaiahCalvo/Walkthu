# Actual incremental Basalt kernel: native and WASM authored controls passed

Stage2 completed the missing WASM build and passed all545authored queries plus
controls; the retained stage1 account below records the original incomplete
attempt. Both targets now execute the real per-target kernel. This establishes
mechanical parity, not a qualified browser/phone positioning provider.

This changes the real estimator from a deferred all-input worker into an explicit
one-camera-target pump. It retains persistent preintegration/lookahead state and
the original numerical target body and measure/optimization/marginalization
suffix. At the retained stage1 checkpoint, native execution passed while the
first WASM estimator compilation hit its180s unit cap. Stage2 below supplies the
actual incremental WASM evidence. The earlier full **batch** WASM module remains
a separate milestone. No browser/phone execution is claimed by this lane.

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

The stage1 continuation called for a separately reviewed bounded WASM completion
using the exact native objects and14unchanged math objects. That continuation is
implemented and executed below, while its original failed attempt remains saved.


## Separate stage2 actual WASM completion

The parent authorized a separate bounded completion stage after stage1 expired.
`protocol-stage2.md` was frozen before a new persisted900s budget began. It
retained the original failed build/anchor/native execution, unchanged typed API,
exact numerical body/suffix, configuration and all scoring gates. Estimator0's
new450s unit cap addressed a resource timeout. Native objects/binaries, the13
unaffected native archive members,26 ABI proofs and14WASM math/fmt objects were
reused only after exact identity checks. No dependencies or native units rebuilt.
An additional guard verifies the actual compiler's old-worktree shim include root
has the exact seven-file set/content from the immutable baseline, rather than
assuming a matching local directory. The actual prepared CPP/header receipt is
pinned to the stage1 publication inventory before supplied digests are trusted.

Independent source preflight passed80checks and18authored Python tests. The actual
build exited0 in323.973s with unchanged source: estimator143.122s,driver61.127s,
controls89.763s, links0.331s/0.907s and actual same-flag throw control0.472s.
All fit the separately declared budget. Only the newly compiled estimator/driver/
controls/throw use the already authorized official -fignore-exceptions flag;
all14old math object flags/bytes remain unchanged. Real exception paths still
hard-fail; no fake ABI symbol, numeric fallback or catch recovery was added.

The actual WASM-only phase exited0 in20.555s. All eight subprocess controls passed,
including14normal API cases and separate throw, bad-bias, unsupported-seed and
parser controls. Every one of545current query outputs passed exact count/clock/
category coverage. All five cases match the original batch WASM outputs exactly;
the native incremental comparison's maximum translation residual is3.684e-12
**authored metres**. Truncated-prefix and changed-future controls preserve both
61-state prefixes exactly. Ingestion/consumption violations remain0, empty visual
eligibility0, and qualified physical positions0. Native output bytes are reused
from its previously passed phase, not rerun or tuned. Both individual receipts
keep passed:false because each selects one target; stage-summary.json separately
records that both selected phases passed. No failed first-stage evidence is reset.

The build receipt SHA256 is
6110f5b0dca17285d9d6ba6341cbb7d6148a72d73385172380958f054dbdce42;
the WASM execution receipt is
e57d4ef27d45db1b25e24d9f5dcb2c4d08b634323876eca979fbf9cd4d0e45cf.
The actual driver module is4,371,575bytes, SHA256
6f3cced322840f7e54ecff1cb06c1e2d0ee619c7e324de36e33e89e94fe79b61.
The new estimator object is346,199bytes, SHA256
defe964422bdfe9422cd13434450bfbf1c2471aa8ca418384956f26256af5712.
Its actual external path and full compiler/include/link commands are in
build-stage2.json, along with exact native objects/archive/tool and reused math
identities. Artifacts remain outside Git. Source stayed unchanged throughout the
actual build and execution. After whole-attempt exit, exact process inspection
found no owned compiler/runtime children; the CPU lane was released to the parent.

Next executable task: the parent can now compile a thin persistent reactor C ABI
against these proven objects, with decimal-string nanosecond metadata and explicit
Waiting/Emitted/Invalid/Closed states, and test the real browser caller. This stage
is a typed C++ target pump exercised through command harnesses; it does not itself
claim a browser-callable persistent ABI, camera calibration, synchronized sensor
capture, physical accuracy, heading, floor or recovery.
