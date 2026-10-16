# Incremental Basalt observer integration

Source implementation is frozen in the isolated incremental-support lane.
No compiler, new generated event/pose/reference rows or numerical runtime has run.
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
child cleanup. Mechanical controller ACKs do not execute Basalt. Actual C++
encoding controls, native/WASM compilation and all seven-case runs are pending.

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

Next executable task: independent full-method review, then the parent's explicit
serial CPU handoff for the bounded build; independently inspect actual compiled
closure before native/Node/Chromium runs and final no-truth parity scoring. No
new data, source survey, paid tooling or owner action is needed. Source preparation
is not numerical execution or usable physical indoor tracking qualification.
