# Movement-axis control replay

Python 3.10+ standard library only; no dependencies, network, phone or raw data:

```sh
python -m unittest discover -s experiments/axis-controls -v
python experiments/axis-controls/runner.py --output /tmp/walkthu-axis-controls.json
```

The [protocol](protocol.md) was committed before implementation/execution.
The runner feeds frozen PCA/frequency candidates 20 deterministic controls and
four 100-seed noise families. Every input preserves artificial acquisition/
receipt clock, conditional world frame and sample identity. Evaluator scenario
labels never enter candidates; both methods always leave signed heading and
position unknown. Nominal/stationary periodic controls use byte-identical packets.

`results.json` contains derived counts, per-trial packet hashes, seed-level
diagnostics and source hashes, not real sensor observations. `validation.json`
records actual execution, source commits, reproducibility and evidence limits.
See [the results report](../../docs/research/axis-false-activity-controls.md).

Important: an emitted acceleration axis on an authored no-walking scenario can
be a correct axis. It falsifies using availability as walking/activity evidence;
it is not necessarily an axis error or a physical false-positive rate. Ideal
point-sampling aliases do not establish real phone sensor bandwidth. Noise
families sharing a seed reuse paired Gaussian innovations, so families and
overlapping queries must not be treated as independent human-motion trials.

The aggregate gate includes these controls:

```sh
python scripts/run-indoor-checks.py --output /tmp/walkthu-indoor-checks
```

No model parameters were tuned using this matrix. Real-data activity eligibility
is a separate next experiment with subject separation and actual license/unit/
clock/label checks; HAPT cannot establish arbitrary handheld walking direction.
