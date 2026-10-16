# Full headless Basalt estimator WASM port attempt

This directory builds the actual pinned square-root keypoint visual-inertial
estimator and its optimization/marginalization dependencies for WASI. It is a
bounded authored batch experiment, not live VIO or a stock-Go/native positioning
provider. No pixel frontend, radio, building-map registration or phone release is
added here. Failed build/runtime/causal/parity stages are retained and fail.

Read `protocol.md` before execution. Reuse only existing checked source/dependency/
SDK caches; these commands never acquire data or install tools. Compile serially
and coordinate the shared compiler lane first. All outputs must be outside Git.

```sh
python3 experiments/basalt-vio-wasm/prepare.py \
  --cache /workspace/scratch/basalt-runtime-external \
  --external /workspace/scratch/basalt-vio-wasm-external
python3 -m unittest discover -s experiments/basalt-vio-wasm -p 'test_*.py' -v
python3 experiments/basalt-vio-wasm/build.py \
  --cache /workspace/scratch/basalt-runtime-external \
  --external /workspace/scratch/basalt-vio-wasm-external \
  --sdk /workspace/scratch/basalt-wasm-external/toolchain/wasi-sdk-27.0-x86_64-linux
# Run only after the actual full module builds:
python3 experiments/basalt-vio-wasm/replay.py \
  --cache /workspace/scratch/basalt-runtime-external \
  --external /workspace/scratch/basalt-vio-wasm-external
```

The deterministic patch changes only external scheduling/observer/harness
plumbing. Each original range/reducer runs over its entire ordered domain. Queues
are bounded FIFO; errors abort. The same upstream worker lambda executes once
synchronously after the bounded batch is loaded. Its emitted state is copied at
emission, then drained later; this is explicitly not incremental/live scheduling.
C++ raw int64 source clocks never pass through JavaScript numeric parsing.

Named exception ABI imports abort at the host if invoked. The SDK's absent
normal C++ exception runtime is not replaced with fake catch/unwind success.
Unknown imports fail. The numerical estimator always runs as compiled WASM;
JavaScript supplies WASI system calls and error reporting only.

Only source, patch, licenses and aggregate evidence enter Git. Calibration,
input/output feature/pose rows, native reference rows, binaries and logs stay
external. The five fixed cases are stereo, mono, empty visuals, a 61-query stereo
prefix, and changed future stereo inputs after that prefix. Comparisons use
existing native outputs, never truth or fitted metric alignment as candidate
inputs. An authored native/WASM match is not device accuracy qualification.
