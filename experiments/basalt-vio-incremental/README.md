# Full Basalt incremental kernel

This lane replaces the immutable baseline's deferred complete worker with an
explicit target-at-a-time API and safe no-data yield. It is not a phone-qualified
provider. Read protocol.md before execution; reuse only existing pinned caches.

Source preparation emits patched external .cpp/.h plus an exact patch and checks
that the original numerical body/suffix is unchanged. Actual compile/replay
commands and results are added only once their implementation is runnable.

```sh
PYTHONDONTWRITEBYTECODE=1 python3 experiments/basalt-vio-incremental/prepare.py \
  --cache /workspace/scratch/basalt-runtime-external \
  --external /workspace/scratch/basalt-vio-incremental-external
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover \
  -s experiments/basalt-vio-incremental -p 'test_*.py' -v
# Only after independent preflight and shared CPU release:
PYTHONDONTWRITEBYTECODE=1 python3 experiments/basalt-vio-incremental/build.py \
  --cache /workspace/scratch/basalt-runtime-external \
  --external /workspace/scratch/basalt-vio-incremental-external \
  --batch-external /workspace/scratch/basalt-vio-wasm-external \
  --sdk /workspace/scratch/basalt-wasm-external/toolchain/wasi-sdk-27.0-x86_64-linux
# Only if the complete native/WASM build succeeds:
PYTHONDONTWRITEBYTECODE=1 python3 experiments/basalt-vio-incremental/replay.py \
  --cache /workspace/scratch/basalt-runtime-external \
  --external /workspace/scratch/basalt-vio-incremental-external \
  --batch-external /workspace/scratch/basalt-vio-wasm-external
```

The API is currently C++ and exercised by real event-streaming native/WASM command
harnesses. No browser-callable C ABI or live phone connection is claimed. The
parent owns the future thin C ABI/browser worker boundary. Its exact int64 source
clocks must cross JavaScript as canonical decimal strings; the opaque harness
JSON files are parsed only by C++/Python, preserving integer ns without JS parsing.

Pump results separate WaitingImu, WaitingOutput, Emitted, Duplicate, Invalid and
Closed. Initialization binds an empty dedicated16-output queue; visualization/
marginalization sinks and attached images are out of scope. EOF waits for output
space and never hides a pump; reset means a fresh engine/unknown world frame.
EOF/output backpressure and all negative states remain explicit in aggregate
results even if numerical replay never starts.
