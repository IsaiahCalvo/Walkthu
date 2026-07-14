# Phase 0 STT Benchmark Harness

This package plans and scores KAL-38 without calling a provider. It uses only
Node built-ins, reads private fixtures/reference/run bundles, and writes
redacted metrics. It never reads API keys or uploads audio.

Start with `config/phase0.json` plus copies of the JSON files in `templates/`.
Keep audio, human transcripts, cue text, entity text, provider output, and run
plans outside the repository or under ignored `private/`.

Successful run rows require a human-reviewed `hypothesisEntities` array and
`entityReviewConfirmed: true`. These private annotations let the scorer count
hallucinated names/addresses as false positives instead of reporting recall
alone.

```bash
node benchmarks/stt/cli.mjs preflight

node benchmarks/stt/cli.mjs validate \
  --config benchmarks/stt/config/phase0.json \
  --manifest /approved/private/fixture-manifest.json \
  --references /approved/private/reference-set.json \
  --runs /approved/private/run-bundle.json

node benchmarks/stt/cli.mjs plan \
  --config benchmarks/stt/config/phase0.json \
  --manifest /approved/private/fixture-manifest.json \
  --out /approved/private/run-plan.json

node benchmarks/stt/cli.mjs score \
  --config benchmarks/stt/config/phase0.json \
  --manifest /approved/private/fixture-manifest.json \
  --references /approved/private/reference-set.json \
  --runs /approved/private/run-bundle.json \
  --out-dir benchmarks/stt/artifacts

node benchmarks/stt/cli.mjs economics \
  --report benchmarks/stt/artifacts/benchmark-results.redacted.json \
  --scenarios /approved/private/economics-scenarios.json \
  --out-dir benchmarks/stt/artifacts

node benchmarks/stt/cli.mjs report \
  --report benchmarks/stt/artifacts/benchmark-results.redacted.json \
  --economics benchmarks/stt/artifacts/economics.redacted.json \
  --signoff /approved/private/signoff.json \
  --out-dir benchmarks/stt/artifacts
```

Exit `0` means ready/approved, `1` malformed input, and `2` a valid artifact
was written but evidence, economics, or human signoff remains incomplete.

Run focused tests with:

```bash
node --test benchmarks/stt/test/*.test.mjs
```

The full method, privacy gate, run contract, and acceptance mapping are in
`docs/stt-phase0-benchmark-runbook.md`.
