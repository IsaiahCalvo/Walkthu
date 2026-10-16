# Prepared timing harness corrections

No browser/Worker/WASM timing run has executed. The original39bf runtime plan remains historical and unexecuted. Its f2e495 pure five-control result (9d4fd07a,5.954835s) remains an actual historical pass; it does not qualify the changed producer.

Independent source review found three concrete issues before runtime: cleanup errors could be recorded after a passing status; the borrowed supervisor imposed an undeclared8 MiB file limit under the declared16 MiB case bound; and authored lastDispatch started at the source origin, whereas the native field starts at0 and flushes the first sensor callback immediately.

The new harness-only source now computes case success after all owned cleanup, including actual disposal/termination/context closure and pending-work drainage. Whole success also depends on browser/server closure. New cleanup-rejection controls use the same final outcome helper as the actual run. The harness-owned supervisor and process-limit helper explicitly apply the prospectively declared16 MiB per-file limit; the overall64 MiB output,16 MiB per-case raw bound, timing/rate limits and production gates are unchanged. New9 MiB positive/hard16 MiB negative OS controls are authored but unexecuted. The producer now starts lastDispatch at0, with an immediate single-callback dispatch control and revised conservation accounting.

The held case records whether the hold began before retirement, its actual elapsed bounds and actual reported guard errors. It claims operational retirement/withdrawal only, not proven camera-gap causation. A camera-gap claim would additionally need the actual later camera timestamps and exact frame-clock guard; an IMU-buffer retirement remains a distinct cause.

Only syntax/AST checks ran on11 harness source files, without source module imports, controls or runtime execution. App, current generic/quality implementation, immutable104e package and all numerical gates were untouched. Revised ten JS controls and three OS file-budget controls, followed by the timing experiment, require a new parent-reviewed plan/resource handoff.
