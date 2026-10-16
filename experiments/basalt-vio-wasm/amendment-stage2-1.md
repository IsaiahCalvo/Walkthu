# Stage2 compatibility amendment1: driver-only hard-fail exceptions

Frozen after the first stage2 attempt completed all16 objects but failed linking
with missing `__wasm_lpad_context` and `_Unwind_CallPersonality` in driver15.
The cached SDK has no real unwind implementation. Preserve that failure, logs,
first executed stage2 helper under history/, and all original stage2 input hashes.
No numerical input/reference/GT rows have been opened and no replay has run.

Use official Clang `-fignore-exceptions` **only for driver15 and two tiny authored
catch controls**, not estimator/math objects0..14. This flag ignores exception
handling constructs; thrown exceptions still hit the existing hard-fail host ABI
imports. It does not provide a C++ unwinder, catches or default successful values.
Do not permit the two missing symbols or invent global storage/import stubs.
All original numerical units, equations, flags, calibration, cases and tolerances
stay unchanged. Persist the original driver object outsideGit; validate then
invalidate only its cache entry. Include the extra driverflag in its individual
compilation identity, leaving the common and all other object identities intact.

Before rebuilding driver15, actually compile/run the normal catch-control variant
(expected exit0) and throw-inside-try/catch variant (expected host nonzero1 with
unsupported-cxx-exception-path). The C++ catch returning0 must never execute.
Original C++ throw/catch error recovery is unsupported; any such path is terminal.
If the module links, run the same frozen5case numerical replay, plus one tiny
malformed authored driver input proving nonzero error rejection, not recovery.
No raw traces/new data/owner walk, no fake exception support or numerical fallback.

Remain inside the **original separate stage2 900s deadline** including first
attempt, inspection, amendment, controls, SDK verification and retry; at most3
attempts total,150s compiler/90s link unchanged. Numerical replay still120s/30s
per case. Preserve all failures and missing outputs; no tuning after replay.
Parent approval and independent preflight review precede actual retry execution.
