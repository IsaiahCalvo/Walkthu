# Optimizer admission source study

Prepared/unexecuted. No application, strict provider, geometric policy, numerical
code, runtime config, artifact or baseline result is changed.

`classify.py` preserves source convergence/termination flags and separates
warmup, convergence, exact inclusive-budget exhaustion (with/without accepted
steps), explicit maximum damping, invalid linearization and incomplete metadata.
It never returns a position or a candidate. Accepted attempts are the source
counter difference `iterations - rejected_iterations`, not a claim that every
trial cost or private solver cache was valid/restored. Those unavailable
witnesses remain null.

`test_classify.py` prepares25 authored source-protocol counterexamples. The
post-only analyzer reads the pinned current201 nominal/101 prefix saved metadata,
reports category × original30/30/.05 visual gate × recorded strict provider state,
and checks causal classification-prefix equality. It does not synthesize an
alternative provider, fit GT, inspect poses, score accuracy, or rerun anything.
The older601 solver-health metadata is reused as source context, not replayed.

The source-backed alternative policy proposal and its falsifiable boundaries
are documented in `docs/research/basalt-optimizer-admission/README.md`. Any eventual
retained-iterate provider would be a NEW qualification/version and consumer
experiment; `converged:false` must remain false. Current strict and optional
geometric behavior remain authoritative for their existing baselines.

Prepared ordinary light commands, only after a resource lease:

```
python -m unittest discover -s experiments/basalt-optimizer-admission -p 'test_*.py' -v
python experiments/basalt-optimizer-admission/analyze.py --plan experiments/basalt-optimizer-admission/plan.json --sha256 PLAN_SHA256 --output FRESH_EXTERNAL_UUID/aggregate.json
```

The exact source/input plan is frozen before launch. Controls precede any raw
metadata read. Analyzer internal cap30s,32MiB/file,1MiB/row, fixed201/101. No image,
IMU value, pose coordinate, GT, module, browser or native process is executed or
exported. Git contains scalar counts/source/input hashes and receipts only.
