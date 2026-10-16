# Actual JSfeat current identities → original Basalt replay

The existing JSfeat tracker and current-feature identity adapter now feed the
actual original compiled Basalt backend through a small native input wrapper.
The complete fixed public TUM-VI room1 low-resolution replay executes. It gives
**2/941 diagnostically supported outputs**, followed by the unchanged loss latch;
both empty and repeated-image controls give **0/121**. This completes a concrete
software integration, while demonstrating inadequate sustained availability.
All native-qualified position counts remain **zero**. This is not evidence that
the raw backend fails, nor an adequate live phone provider.

## Frozen implementation and provenance

The [pre-data protocol](../../experiments/jsfeat-basalt-replay/protocol.md) and
[source pins](../../experiments/jsfeat-basalt-replay/source-pins.json) precede all
sensor access in this lane. This is an additive variant on an already known
room1 regression, not an untouched benchmark. The original baseline is unchanged.
The independent pre-data audit verifies 33 selected source/tool fingerprints,
207 original runtime leaves and exact clean original source/header commits.
These fingerprints are not full ABI or OS attestation.

The [producer](../../experiments/jsfeat-basalt-replay/frontend.mjs) imports the
actual existing `tracker.js` and `feature-observations.js` unchanged, including
the max 80-ID bound, FAST/LK thresholds, exact-pixel lineage, retirement, reseed
and loss behavior. The [native wrapper](../../experiments/jsfeat-basalt-replay/jsfeat_vio.cpp)
sends those current IDs/coordinates directly into original
`SqrtKeypointVioEstimator<double>` through `OpticalFlowResult`. The original
instrumented backend archive remains byte-identical; there is no authored
trajectory, replacement estimator, optical frontend stub or solver tuning.

Camera0 source uint16 512x512 images use float64 OpenCV INTER_AREA resizing to
160x120, then clipped floor(value/256) uint8. The DS focal lengths and principal
points use the exact separate-axis pixel-center transform; lens parameters and
camera/IMU extrinsics stay unchanged. Existing Python OpenCV 4.12.0 differs from
the original baseline's C++ OpenCV 4.10.0, so no bit-identical cross-decoder claim
is made. NumPy 2.2.6 and the selected decoder/interpreter/tool binaries are pinned.
Known calibration is dataset-only. Already corrected exported IMU values are
unchanged; shipped affine correction parameters are made identity to avoid
correcting twice. Original online estimated bias states remain enabled.

The source retains its exact decimal/int64 nanoseconds. JS receipt/presentation
clocks are explicitly **synthetic source-replay plumbing**, derived only from
source elapsed time. Native identity, capture clocks and sensor/host mapping
remain unknown. Adapter ingestion is a read ordinal, independently recorded
from the actual raw-popped IMU watermark and steady emission/receipt hooks.
No native/host acquisition provenance is fabricated.

## Executed fixed cases

Causal retention keeps the first image and then only an image at least 125 ms
later. Of 2,821 source images, 941 are retained over 141.004463474 s. Actual retained
intervals range 148.644–151.462140 ms; no future image supplies a past feature.
The controls use the first 121 retained queries, not a result-selected prefix.

| Case | Actual JS observed packets | Max current IDs | Finite backend outputs | Diagnostic support | Native-qualified |
| --- | ---: | ---: | ---: | ---: | ---: |
| Whole nominal | 553/941 | 46 | 941/941 | 2/941 | 0 |
| Empty pixels | 0/121 | 0 | 121/121 | 0/121 | 0 |
| Repeated first image | 0/121 | 0 | 121/121 | 0/121 | 0 |

Nominal shared IDs range 0–42. Only retained query ordinals 70 and 71 pass the full
contract. Loss starts at 72 and stays latched for every subsequent emission;
no new origin or relaxed gate is introduced. Seventeen queries meet the
count/shared/bbox/source subset if the loss latch is ignored; that descriptive
count does not authorize any additional supported output. The producer records
191 insufficient-consistent-track losses,191 reseeds and five insufficient-seed
failures. Repeated pixels alternate seeding and freshness rejection in the
unchanged frontend, but never emit current observed feature packets.

The fixed gates remain 30 current IDs, 30 shared IDs, bbox ratio>=.05, camera
gaps<=250ms, finite/monotonic revision0 outputs, consumed IMU from target through
target+10ms, maximum consumed IMU gap<=20ms, emission<=receipt and conservative
source/loss latches. All three cases have zero missing/unexpected outputs,
clock violations, revisions and support-contract violations. Nominal maximum
consumed-source lookahead is 5.010913 ms and maximum popped IMU gap 5.036 ms.
These are delayed source-replay outputs, not current-position phone timing.

All three candidate processes exited before the independent original scorer
opened reference data. The first emitted origin alone anchors nearest-past
reference association<=20ms; no trajectory, scale, endpoint fit or later origin
is used. The two supported nominal outputs have translation RMSE 0.098345 m and
rotation RMSE 0.350598 degrees. **Two nearby supported outputs cannot establish
sustained tracking, building accuracy or pedestrian carry performance.** Empty
and repeated-image residuals stay unreported because neither has support.

## Verification, budgets and evidence

All 10 Python authored tests and 2 actual JS integration tests pass. They include
large-nanosecond selection, bit conversion, current-ID continuity, repeated/empty
abstention, child/contract failure exits, explicit failed receipts, exhausted
budget/no spawn, disk reservations and an actually enforced child-file limit.
The compiled wrapper's 37 authored projection, IMU-identity and malformed-ID
checks also pass before public preprocessing.

The single serial native wrapper build exits0: configuration 0.621 s,
compile/link 39.660 s, total 43.893 s, under 180 s. It compiles only the wrapper and
reuses the existing backend. Staging and all JS executions take 47.438 s total,
under 120 s; native selftest plus all three native candidates take 3.735 s, under 180 s.
Observed new external disk usage is 22,834,120 bytes, under 128 MiB. Per-child files
are capped at 32 MiB and conservative reservations precede each spawn. Source
hashes, original runtime leaves and clean Git pins verify again at completion.

The initial pre-data audit found fail-open receipt/exit and budget/disk issues;
all were fixed and retested before any sensor rows were read. The initial
source freeze is retained. A later pre-data tool-freeze attempt failed safely
because CMake was absent from PATH; its failed receipt is retained. The runner
now uses the already installed, explicitly pinned CMake/Ninja binaries. No
native compilation attempt failed and no dependency was installed.

[Execution aggregates](../../experiments/jsfeat-basalt-replay/results/replay.json),
[before-truth receipt](../../experiments/jsfeat-basalt-replay/results/execution-before-truth.json),
[build receipt](../../experiments/jsfeat-basalt-replay/results/build.json) and
[descriptive metadata](../../experiments/jsfeat-basalt-replay/results/metadata-summary.json)
retain commands, hashes, exits, counts and actual budgets. The descriptive
metadata script was added after execution solely to summarize existing clock,
count and latch fields; it changes neither candidate nor scorer. Raw source,
images, features, IMU, poses, truth, binaries and runtime logs stay external.

The data is the existing CC BY 4.0 TUM-VI author-calibrated room1 export. Wrapper
code is MIT; upstream libraries retain their original notices. The existing
local native dependency closure is undistributed and may include GPL Poppler;
no compiled binary, app or phone update is published. Application source is
unchanged; this isolated experiment runs its focused checks rather than a new
application-wide verification. The cross-device indoor MVP remains unfinished.
