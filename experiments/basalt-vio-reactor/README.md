# Persistent estimator ABI

This is the real incremental Basalt C ABI and persistent WASI host integration,
not a numerical JavaScript substitute. Root owns the ABI/client/build/runner;
`host.ts`, `host.test.cjs` and `prepare.cjs` were independently implemented in a
disjoint worktree. Follow `protocol.md` before expensive execution.

Current evidence: 14 authored caller/clock/transport checks, nine actual-WASI
host checks with explicitly mocked ABI exports, and five Python clock/process
controls pass. The native incremental kernel separately passes its actual 15
API cases, seven subprocess controls and all five numerical fixtures. At the initial source checkpoint the thin
C ABI itself had not compiled or executed; later execution belongs in a separate
results report. Do not describe host mocks as numerical or hardware proof.

The build requires explicit SHA-256 identities for successful native/WASM kernel
receipts, and refuses incomplete kernels or changed math/SDK/source inputs. It
compiles only `reactor.cpp` and links exact proved objects. Its separate 300-second
persisted budget includes preflight and postchecks; compiler output is capped.
Both browser and Node runs use the same bundle and module, with one sensor
command/ACK/pump at a time. Future events and reference rows never enter a worker.
`score.py` opens references only after both five-case candidate runs finish.

Generated files are restricted to the dedicated external directory
`/workspace/scratch/basalt-vio-reactor-external`. Raw rows, module/object files
and generated bundles stay outside Git. `prepare.cjs` requires a fresh external
subdirectory. `supervise.py` reserves cleanup within a 180-second overall limit.
Its process ownership tracker handles observed detached descendants and rejects
PID reuse; a fast reparenting process between snapshots is not an exhaustively
covered schedule. Tests prove the specific observed detached/TERM-ignoring case.

All source/consumed/ingested/host nanoseconds cross JavaScript as exact decimal
strings. Native qualification is always false, metric pose/floor/walking heading
remain null, and calibration/clock/frame evidence must be explicit. No browser
ABI result qualifies an unknown native sensor capture, camera model or carry.

Licensing: original integration is MIT. Basalt and its headers retain their
BSD notices in `../basalt-vio-incremental`; see that directory and
`../basalt-vio-wasm/THIRD-PARTY-NOTICES.md` for the numerical dependency notices.
The unchanged browser WASI shim is pinned and noticed in `../basalt-vio-browser`.
No native OpenCV/GDAL/Poppler binary is linked into this WASM artifact.
