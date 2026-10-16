# Frozen bounded Basalt component WASM protocol

Declared before new tool/source downloads. Base:9395ea9. No sensor/GT/customer
input and no native app/QR/deployment changes. Existing read-only pinned Basalt
0f3b2b52c807f70ff4e2973ce253c73329eea7bc and basalt-headers
 aa441ba3e51050c47ba1902537792a2e4db7e43d, Eigen5.0.1, Sophus1.24.6 and
fmt11.1.4 come from the coordinated external parent source cache. No edits to
upstream math or the other agent's experiment/build trees.

The current machine exposes g++ but no clang/clang++, wasm-ld, emcc/em++, WASI
sysroot or wasmtime on PATH. Acquire at most one pinned public WASI SDK27 Linux
x86_64 tool archive from its official GitHub release, only after metadata confirms
it fits. Metadata allowance1MiB. Total new compressed tools at most500MiB;
extracted regular-file bytes at most2GiB, at most50000 entries. Download and
extraction remain under /workspace/scratch/basalt-wasm-external, never Git.
Check published digest when available; otherwise record observed archive SHA and
explicitly do not call it publisher-authenticated. Reject path traversal,
device entries and escaping symlinks/hardlinks; inventory safe links before
extraction, count all regular bytes before writing. No fallback unlimited retries.
If bytes/tool availability exceed budget, preserve failure and next task.

After the owning core agent's heavy compile ends, build one original minimal C
ABI wrapper around unchanged Basalt preintegration, both native g++ and WASM
reactor. At most one compiler at a time (-j1 equivalent), total compile/test
process budget10min, each compiler group bounded and terminated on timeout.
No TBB/worker or full VIO estimator in this component target. Preserve C++ math,
clock units and input data. A decimal ns string is parsed to exact int64 with
malformed/range/rollback guards; no float conversion of raw ns timestamps.
Unknown camera calibration/extrinsics/frame-to-building/physical-up remain
unknown. Authored component tests are not walking/position qualification.

Before executing, fix stationary, known constant-acceleration, malformed/unsafe
clock and rollback cases using the same values in native and WASM wrappers.
Compare output values against both native reference and analytic authored
expectations with declared tolerance. Browser host imports may implement narrow
WASI runtime plumbing/stdio/abort reporting, never substitute numerical math or
fake estimator success. Execute actual compiled component in a cloud browser,
network disabled, external artifact byte cap16MiB, runtime60s. No phone physical
execution claim. Retain aggregate outcomes/hashes, failures and source licenses;
no binaries/raw source archives or sensor trajectories in Git.

## Authored cases fixed before compilation/execution

Two200-sample cases,5ms steps,1second duration, zero gyro/bias, input specific
force `(0,0,9.81)` or `(2,0,9.81)`, authored gravity `(0,0,-9.81)`. Exact origin
`1234567890123456789`ns and final watermark`1234567891123456789`ns must roundtrip
as decimal text. Expected x position/velocity0/0 or1/2; all other components0.
Native and WASM analytic tolerance1e-9, cross-runtime tolerance1e-9. These are
synthetic known-frame quantities, not physical-phone metre qualification.

Thirteen guard cases: duplicate/rollback/>100ms gap; negative,leading-zero,
fractional,int64overflow,empty,over19digit clocks; NaN acceleration, infinite
gyro, wrong frame, wrong epoch. Each rejection must poison prediction and prevent
further integration until explicitreset; no stale watermark may be returned.

Expected guard status codes are fixed as `[2,2,2,1,1,1,1,1,1,4,4,3,3]`:
clock ordering/gap2, malformed decimal1, nonfinite vector4, frame/epoch3. Poisoned
subsequentaccept/predict6 is distinct. Native and WASM must match these exact
categories, not merely return some nonzero value.
