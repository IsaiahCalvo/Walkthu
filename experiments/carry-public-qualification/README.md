# Public carry admission and actual production-chain controls

This adds no heading estimator and changes no existing candidate or app behavior. `catalog.py` refuses signed walking input before observation/GT access when the reviewed public source lacks matching physical-frame, pedestrian-heading and activity evidence. Existing conditional IPIN axis and provided-rig translation diagnostics remain separate. `production-chain.test.ts` executes actual translation, engine and registered-display code under new authored carry/frame/reset controls.

Run the frozen bounded method with existing Node22/Vitest and Python stdlib:

```sh
python experiments/carry-public-qualification/run_checks.py
```

The method enforces one worker/384MiB Node old-space, CPU2, whole120s,30s stdlib and finite directory/test stages. It checks conservative shared cgroup memory, OOM deltas, temporary-disk headroom and owned cleanup. Source hashes are fixed in freeze.json; outputs use a fresh external UUID. Do not run this concurrently without a resource handoff. It never opens public sensor/GT rows or executes a native/WASM estimator. The cached archive's prior digest is preserved; the run checks size/directory rather than claiming a fresh148MB hash.

See `docs/research/carry-public-qualification` for the actual36 authored checks, metadata refusal, source/rights evidence and exact limitations. Any future public numerical replay requires a new declared resource grant and must preserve query-before-truth chronology; do not turn sparse position chords or device yaw into walking GT.
