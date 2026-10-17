# Android Basalt JNI source experiment

This optional, unmounted experiment reuses the cached Basalt incremental estimator
and Pattern51 frontend. No backend has been compiled for Android here yet. The
contract checks are authored boundary checks, not tracking, Android execution,
speed, parity, camera calibration, or position evidence.

The full CMake target builds the actual fourteen estimator translation units,
existing observer/residual/continuity callbacks, scalar FAST detector, frontend,
and JNI wrapper. Canonical numerical sources are external read-only inputs. The
generated glue has a reversible source record; it changes model-file ownership
and context metadata, and appends typed ingress. It does not alter equations,
original graph/solver gates, or the consumed-source callback.

`wb_submit` accepts one direct gray frame and up to128 **already paired derived
IMU grid records**. These are not asynchronous raw accel/gyro events. It calls the
existing incremental ingestion method directly, runs the original frontend, then
uses the original camera/pump methods. IMU records do not make JSON requests.
There is still bounded internal JSON once per frame for the original wrapper and
diagnostics. `wb_pump` supports an existing pending frame when its IMU support was
not yet available. It does not rerun that frame or invent a pose.

The native side snapshots model bytes, verifies SHA256 against the declaration,
creates private read-only model copies, and verifies those copies before/after
use. Original cereal model readers and original domain checks remain in use.
The new native context does not claim the WASI trust boundary or reuse the321a
WASM identity. The loaded library's `dladdr` regular file is hashed and its ELF
machine checked. This is **file-image identity**, not package-signature/mapped
page attestation. APK-direct `!/` library mapping is unsupported and fails closed;
a later integration must use verified extracted libraries or implement an
independently bound package-entry reader. The model declaration never proves
that the supplied calibration matches a physical camera.

One process may attempt one creation. Calls must stay on its original serial
worker, and a failed contract permanently poisons the owner. Original assertions
and the serial scheduling shim may still abort: no C++ catch pretends to recover
from native process death. A future default-off Android bound Service must run
in a fresh **private secondary process for each epoch**, load the verified
library, own the input copies/executor, observe death, and retire before reuse.
No Service, manifest, Expo module, CameraX callback, or app route is mounted in
this change. Private-process enforcement/attestation therefore remains unknown;
the C ABI only enforces its actual PID/thread/fresh-process lifetime.

Java `long`/JNI `jlong` carries exact signed int64 source timestamps, including
values beyond the Double integer domain. Input vectors retain m/s2 and rad/s
units and the explicit declared vector frame. A future capture adapter must
preserve actual source clock/frame epochs and the existing causal raw-to-grid
algorithm. It cannot guess accel/gyro pairing, receipt-to-acquisition mapping,
K, crop transforms, or camera–IMU extrinsics. The original diagnostic's unknown
physical fields remain unknown and no provider eligibility policy is mounted.

`creation(owner)` retrieves the actual creation context/continuity registration
only before the first frame. `submit`/`pump` return actual bounded diagnostics;
waiting and backpressure are not successes. `close` retains actual retirement
accounting; it does not authorize reopening the library in the same process.

Each response buffer belongs to the calling thread until its next ABI response
or thread exit. Copy it before another call on that thread. A foreign C ABI
thread can poison the process owner, but cannot invalidate previously returned
bytes on the owner thread while JNI copies them. The same publication helper is
used by an authored two-thread buffer-lifetime control. This correction and its
new control have not yet been executed; the original 33-control result below
does not qualify the changed response code.
The NDK model compile-only unit also emits a real call to this TLS helper on
both architectures. The full shared-library linker uses an exact export map:
only wb_* entry points and the five generated Java JNI entry points are public.
Legacy reactor/frontend walkthu_* entry points remain internal to the library,
so callers cannot bypass owner validation through an exported old wrapper.
Actual dynamic-symbol inspection remains a full-link check, not a source claim.

The prospective `smoke-plan.json` is unreleased. Its <=180s check compiles/runs
only the authored host contracts, compiles Java declarations, and compiles JNI
and model-context objects for both cached NDK ABIs. It does not link/run a fake
backend or execute Android instructions on the host. Full NDK link/actual guest
tests require their own later resource-admitted run. The original d1c4ce0b
33-control/seven-job check passed in 26.779 seconds (terminal lower bound), with
actual tool exit zero. Its immutable receipt, logs and source plan are retained
under results/contract-smoke-d1-v1. That result covers boundary controls and NDK
object compilation only; it predates the response-buffer correction.
