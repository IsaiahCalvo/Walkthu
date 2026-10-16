The first actual targeted browser attempt9c081996 failed BEFORE server/browser launch: cold git status exceeded its arbitrary5s subprocess sublimit. No UI case ran; source snapshot was never established, so unchanged=false is not a proven mutation. Actual11.647717s, commands[], all owned/adopted empty. Receipt retained unchanged.

The supervisor now uses the remaining existing whole-execution deadline allowance for each git probe instead of an extra5s sublimit. Whole540s/readiness120/browser240/cleanup40/postcheck30 and all UI assertions remain unchanged. This is an infrastructure source-enumeration fix, not a passing UI result or product timeout change. A fresh attempt is required.

The later follow-up explicitly bounds initial metadata to120s; see the original-cleanup-failure report for the phase-accounting correction.
