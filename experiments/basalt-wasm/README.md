# Basalt preintegration component WASM port

Original C ABI/clock guards wrap unchanged pinned Basalt preintegration. This is
not a camera/VIO or walking tracker. See [the frozen protocol](protocol.md).
Original wrapper/build/harness files here use [MIT](LICENSE); upstream Basalt
BSD-3-Clause, Eigen MPL2.0, Sophus MIT and WASI SDK/LLVM/library notices retain
their own rights. Tool archives/source caches/generated native and WASM binaries
stay outside Git. No original upstream math source is copied into this folder.

All expensive builds are serialized after the core owner releases its compiler.

```sh
python experiments/basalt-wasm/acquire_tool.py --external /external/wasm-tools
python experiments/basalt-wasm/build.py --external /external/wasm-tools --source-cache /external/pinned-basalt
/external/wasm-tools/component-native > /external/wasm-tools/native-results.json
timeout 60 node experiments/basalt-wasm/check.cjs /external/wasm-tools
```

The commands above preserve the originally executed checker. For new runs use
the checked runner instead: `node experiments/basalt-wasm/checked-runner.cjs
/external/wasm-tools`. It copies bounded inputs and the exact checker source into
a new UUID directory under `checked-runs`, then runs that source there. Its fresh
`current.json` and per-run `receipt.json` are pending before launching a child;
only that run's bounded regular JSON output can become success. Timeout is124,
SIGTERM143, SIGINT130, and other child failures retain their nonzero exit code.
A SIGKILL of the runner leaves the fresh receipt pending. Do not infer completion
from an old `execution.json`, or from pending after an external interruption.
The runner kills its child process group on its own deadline/handled signals;
if a surrounding service uses SIGKILL, that service must also clean up the owned
child process group. Use one runner per output prefix; retain explicit external
resource limits for the enclosing job. No arbitrary prior output is deleted.

`node --test experiments/basalt-wasm/checked-runner.test.cjs` checks orchestration
with authored tiny Node children, not another browser or numerical validation.

Existing source/cache versions and paths are explicit in `build.py`; its archive
and extraction checks precede compilation. Native and WASM compile the same
original wrapper and unmodified upstream template. One compiler runs at a time
with a combined10minute ceiling. The JS harness executes actual compiled code in
Node WASI and one offline cloud Chromium, using declared WASI stdio/argument/
environment runtime plumbing. Unknown host calls throw; no numerical routines
or positive results are supplied by JS.

The ABI's source ns inputs and returned watermark are exact decimal text. Guards
reject malformed/overflow/duplicate/rollback/>100ms time gaps, nonfinite vectors
and wrong authored frame/epoch, poisoning prediction until reset. Cached numeric
results are unavailable after reset/new input until current prediction executes.
Synthetic known gravity/frame/zero biases are fixture assumptions, never device
calibration or physical-up claims. No camera, native Go, scale recovery, walking
heading or metric phone position is qualified.

The separately frozen [angular follow-up](dynamic-protocol.md) adds five authored
nonzero-gyro cases and a current-state rotation getter, without changing original
`component.cpp` or upstream math. Its browser runner uses base64 module transport
and the checked-runner receipt protocol. Reuse the existing tools, and wait for
the shared compiler lane to be free:

```sh
PYTHONDONTWRITEBYTECODE=1 python experiments/basalt-wasm/dynamic-build.py --external /external/dynamic --tools /external/wasm-tools --source-cache /external/pinned-basalt
timeout 10 /external/dynamic/dynamic-native > /external/dynamic/dynamic-native-results.json
node experiments/basalt-wasm/dynamic-run.cjs /external/dynamic
```

The build requires fresh owned output paths. Native vectors/binaries remain
external; committed results are counts, hashes and errors only. This extends
component angular parity, not physical carry/walking direction or a VIO tracker.
