# Private post-runtime all601 proof

This worker cannot generate its plan until the actual GNU runtime's independently pinned worker receipt, owned outer receipt and actual tool/terminal observation all pass. The planning step reads metadata only; protocol/poses/GT are not opened. The worker freshly hashes all source/tool/build pins, runs strict CLI types, checks actual bundle inputs, then executes the saved-file analysis. It never loads the estimator or a GT source.

All601 prebackend witnesses/current raw cursor checks and native retirement/EOF must pass. The separate sticky policy is never invoked again after its first required retirement. Prefixes1,8,32,128,300 are pure saved-consumer checks (469 repeated consumer rows, zero estimator queries). Ten unchanged carry cases use only actual AND candidates. The exact five-key canonical RawVerified JSONL preserves every raw601 diagnostic privately, even after policy loss. Raw rows are partial until complete native-close+EOF, fsync, source/input postguards, final completion seal and successful owned terminal/tool exit. Finite raw poses never revive a retired policy.

180whole=155work+10cleanup+10publication+5tail, CPU3, official Node22 heap384MiB;512MiB own growth estimate plus explicit joint reserve, observed0.5s resource watch, output192MiB/file128MiB, source128MiB/tmp512MiB. Node virtual AS is unlimited for V8 reservation; heap is not an RSS quota. Full fresh352MiB output filesystem admission is required. Existing128MiB archive/default limits are not changed. Actual runtime/witness results, positions and GT remain unknown until execution under root lease; no qualification is borrowed from prior ABI1 data.

After actual runtime only, metadata freeze:

```sh
python -B experiments/native-basalt-gnu-front-witness/analysis-v1/freeze.py --runtime-worker-sha256 ACTUAL_WORKER --runtime-owner-sha256 ACTUAL_OUTER --tool-observation ACTUAL_TOOL_JSON --tool-observation-sha256 ACTUAL_TOOL_SHA
```

Then publish exact plan/source commit for the separate bounded root lease:

```sh
time -p python -B experiments/native-basalt-gnu-front-witness/analysis-v1/run.py --execute --plan experiments/native-basalt-gnu-front-witness/analysis-v1/plan-v2.json --sha256 OWNER_PLAN_SHA --other-growth-bytes ROOT_RESERVE --reserve-basis 'ROOT_BASIS'
```

The first actual analysis failed14.70s before saved-data access because sourcePins values omit the path held in each map key. Corrected CLI pairs Object.entries map keys with the same authenticated pin values for both pre/postguards. Original plans and failed outputs remain intact; plan-v2 uses new external analysis-v2. No classifier, source-proof, policy or readiness logic changes.
