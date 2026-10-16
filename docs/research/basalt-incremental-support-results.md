# Incremental Basalt observer integration

The original source checkpoint froze the isolated incremental-support lane
before compilation. The bounded build below has now executed; generated
event/pose/reference rows and numerical runtime remain unopened.
The new external CPP reconstructs the completed incremental estimator exactly
after removing observer-only callbacks and restoring the pre-existing legacy
hooks; its derived header/class layout remains unchanged. The persistent C ABI
now registers the actual approved collector, consumes owned metadata per target,
encodes exact clocks as strings and retires drained owners explicitly. Geometry,
observability, recovery and physical pose qualification remain unknown/false.

Frozen protocol: `94ba7f98cf0feb75e8ac6a6c8c7a4e274b7802d86cf334d7a89666bed752da07`.
The fixed method declares the same five causal fixtures plus mono-empty and
wrong-ID-after-drop health controls (787queries per runtime), cumulative900s
serial native/WASM build,120s native runtime,180s each Node/Chromium. Sources and
cached math objects must be verified before compiler release; no original cache,
reactor, application, phone lab or QR changes are allowed.

The approved component freeze is
`4337dc024bd56d663c5da4cdd1074e991f52b1bee8e84997e8b43f4799759594`.
Its independent source audit is
`be1e9e097295279b536275f2a5d77780a0f18d2c4084383e585e4a351c35fb1d`:
24 pinned leaves, exact numerical/source reconstruction, actual estimator-owner
registration/take/retirement and strict source-clock/solver packet validation.
This component audit is not full orchestration or compiled-runtime clearance.

Full method freeze:
`cf697e3dbcd0ce6f3da10026c2d7c6356cfe1541668442b4fb05f6c21a9dd4ee`,
854 pinned leaves. The source-only plan includes 11 build/control steps, exact
13 native archive members, 14 WASM/fmt objects and 26 original dependency proofs.
The cumulative build budget also includes official SDK verification, 8 actual
preprocessors and fresh host bundling; host/preparation bytes must enter the
actual compiled-runtime freeze before any fixture rows are opened.

Twenty-three authored Python checks and nine Node representation/controller checks
pass (actual command walls 7.743532269s and 0.683976845s). They exercise source
reconstruction, exact clocks above binary64 integer precision, source/owner
scope, unavailable clocks, malformed solver metadata, stale success receipts,
strict ordered target coverage, cumulative timeout/file/disk caps and detached
child cleanup. Mechanical controller ACKs do not execute Basalt. At that source checkpoint, C++ encoding controls, native/WASM compilation and
all seven-case runs were pending. The later build below supersedes only the
compilation/control status.

A retained first regression run exposed sampled descendant discovery missing a
detached child whose leader exited between observations. The new supervisor uses
Linux subreaper adoption plus PID/start-tick matching and reaping. The regression
now passes; this does not strengthen prior stages' cleanup proofs retroactively.
The original failure and scheduler-sensitive test failure remain in history.

The first full-method audit, retained as
`29d13edf5d2ec9bb10be80f70b9c14dda283d58f0314594479e20b84a970847d`,
found native crashes wrongly counted as expected rejection, an unconditional
no-child flag and startup failures bypassing later cases. The prior source
freeze and tests are preserved. Structured native exit/signal/reason guards now
reject exit-before-ACK, segmentation faults, unrelated exits and wrong reasons;
the tests use authored pipe children rather than a fake estimator. Cleanup stays
false/unknown until proved and blocks finalization; the fresh failed receipt and
pending ledger remain. Actual cleanup, hashing and artifact-check wall count
against inclusive command caps. Transport startup failures are retained per case
and remaining fixed cases are attempted within the unchanged aggregate budget.

Final independent full-method source review passes 1,188 checks, including all
854 method leaves, 24 component leaves, current imported source, original object
closure and the fixed terminal/cleanup counterexamples. It independently reran
23 Python tests (6.242s) and 9 Node tests (692.5ms). Exact audit:
`3495570a6363c59811c85b665d5c241c6a9527e207bc04e873e1fb9379c3f6bb`.
This is source clearance only; the reviewer ran no compiler, SDK verifier,
preprocessor, bundle, native/WASM/browser candidate or sensor/reference replay.

The runtime controller now retains all seven query denominators and four control
statuses before execution, tries remaining independent cases after a case fails
within the unchanged budget, and emits a failure receipt instead of borrowing an
old success. Two first-target emissions in a fresh-owner control are counted
separately from the 787 case queries. No observer status, convergence or count
authorizes a physical pose, clears loss or changes the original source gates.

The original source checkpoint and source publication manifest remain preserved.
Compilation does not establish physical indoor tracking qualification.

## Actual bounded build (2026-10-16)

Parent explicitly released the exclusive compiler lease. The exact frozen
`build.py --external /workspace/scratch/basalt-incremental-support-external`
command ran from clean source commit `1633eaea2c044600f07006b0cdb589b542caa0a3`.
One cumulative attempt completed successfully in **560.164497/900 seconds**.
All 21 actual commands exited 0: SDK archive/sysroot/version verification, eight
preprocessors, eleven planned control/build/link jobs, and fresh host bundling.
There was no retry, dependency acquisition, source/math/header-layout change or
fixture execution. Terminal ledger records within-budget and no-child true; the
whole build process exited and a matching owned-process scan found none.

The fresh native encoding executable actually passed **19 authored controls**
with numerical backend/sensor rows explicitly false. The actual compiler header
closure contains **1,740 files**, unchanged across compilation. Thirteen cached
native math members, fourteen cached WASM/fmt objects and their original layout
proofs remain the frozen reused closure; they are not claimed freshly rebuilt.
Native output has ELF magic, and the new 4,657,484-byte module has WebAssembly v1
magic. No module or executable is committed or linked into the application.

Exact receipts:

- Build: `c411d13ceb5c9a2ab48d32116cd155f9e9dbc9c3f7498a94b0ba7ed6d542b33f`.
- Cumulative ledger: `33152681f33bfe6158e689ca8393b9aa3e5d06eb40b78d5cbe1edfcc4fc58076`.
- Actual header closure: `0628e537a2a17ced4ef3da5195f5b83b4d364c19b37da538079cd7251485799b`.
- Native executable: `bf55e85339ab6dfa8a6c1402da1fa6fee1263bf6617c2b694dcdf481065b3f57`.
- WASM: `922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f`.
- Host bundle: `8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223`.
- Runtime freeze: `b2231f21c80c2e99f738e5d249e02342d021ffa3e4410cd44b643953abfa24b5`.

The supported `freeze.py runtime` command verified the unchanged source and new
compiled artifacts, then pinned twelve leaves including six observed native
dynamic libraries. It executes `ldd`, not the candidate. This observed closure
is an identity check, not a complete operating-system/license attestation.

Independent compiled/pre-data review passes **3,116 mechanical/hash checks**.
It verifies actual headers/objects/SDK/ELF/WASM/host/import/export/memory closure,
the fresh nineteen controls, command order, inclusive budgets and recorded
PID/start identities. Exact immutable audit:
`73f343fee50d2d6ef69202ab723a97011358a1d46c5c7fb8e12cd4665775f188`.
The reviewer ran no compiler, verifier, encoding control or candidate and opened
no numerical rows. **Hard pause before the seven
fixtures/787 case rows**, all three numerical hosts and no-truth parity scorer.
The next task is a separately authorized serial runtime lease after the
parent releases the current application checks. Empty/wrong-ID controls, source clocks and unknown geometric
health remain mandatory; convergence/counts still cannot authorize a pose or
clear loss. No phone/browser capture, walking direction, floor or metric map
registration qualification follows from this build.
