# Public tracking registration availability

Source-only preparation. No controls or saved rows have been executed/read by this lane yet.

This reuses the real `IndoorTrackingEngine` and the existing rolling Basalt provider. It
adapts the receipt-only replay convention from `experiments/two-fix-engine-replay`;
it does not rerun the estimator or copy that experiment's reference-position oracle.

All four schedules are fixed before opening rows: `[0,50]`, `[33,100]`, `[33,150]`,
`[33,200]`. Every schedule uses the same two synthetic page taps (450,500) and
(500,500) on a 1000px-square sheet. Taps occur after that indexed query even if no
source is eligible. Missing suffix taps stay unexecuted. These arbitrary points
are **synthetic registration availability**, not correct surveyed positions or map
accuracy. No truth positions/orientation, fitting, best-schedule selection or
future-based automatic initialization enters the engine.

A separate causal existential check asks whether any two candidates in the same
unbroken source/world/profile interval reach the unchanged 0.5m separation.
Its 50px hypothetical tap chord exceeds the unchanged 10px minimum. It never
executes those automatically selected opportunities as fixes. It reports all
intervals and fixed-schedule outcomes, including waiting/lost/no estimate.

The decoder independently replays the exact pinned rolling provider on each saved
diagnostic and requires full equality with the saved provider result. Finite
optimizer outputs alone never become poses. All 201 nominal and 101 prefix rows
are retained. The original failed packaged browser result remains failed; its
unfinished empty/frozen controls are not promoted into caller completions.

Actual source target/consumed and backend emission/receipt ns stay exact strings
in memory and in the pinned external rows. Only the *difference* between source
ns is converted to an authored replay receipt schedule. There is no source-to-host
mapping, acquisition-freshness claim, wall-time speed claim or resampling. The
conditional configured-gravity XY/Z frame is explicitly public-provided DS,
never relabeled Android/native. Unknown physical up/error/walking authority stays
unknown. Candidate context changes retire registration; gaps cannot be filled.

`plan.json` pins the current output selection, public authority, artifact identity,
profile/config and every fixed schedule. A future grid32 evaluation needs a NEW
prospectively frozen plan; no fallback or automatic run-directory discovery.
`freeze.json` pins evaluator + actual imported source leaves and reused tools.
Only scalar/reason aggregates and hashes belong in Git; no poses, raw data or maps.

Prepared execution after a resource lease:

```
timeout --kill-after=5s 185s python experiments/public-tracking-usability/run.py
```

One CPU1 child at a time, Node heap384MiB (not a cgroup/RSS quota), execution160s,
cleanup10s, post10s/180s planned. Shared cgroup OOM/conservative-memory and disk
stop thresholds are polled, not hard reservations. No browser/WASM/native/images,
new data acquisition, production edits or dependency installation.
