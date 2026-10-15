# Causal fusion falsification experiments

Python 3.10+ standard library only. No install, paid API, model weights or phone walk required.

From the repository root:

```sh
python -m unittest discover -s experiments/fusion-evaluation -v
python experiments/fusion-evaluation/run_experiments.py
```

The second command regenerates `results.json` from deterministic synthetic scenarios. To add **aggregate stream quality only** from a private phone recording:

```sh
python experiments/fusion-evaluation/run_experiments.py --phone-recording /absolute/path/to/private-recording.json
```

No raw phone vectors, coordinates or attachment paths are written to the output. The committed `results.json` includes aggregate statistics from the owner's first test. Re-running without the optional argument omits that section.

Read `docs/research/fusion-experiments.md` for evidence boundaries and negative findings. This is a small falsification model, **not the app's positioning engine**. Known map heading, detected/calibrated steps, synthetic registered radio positions and magnetic/radio match scores are supplied inputs. Their estimation from raw sensors is not implemented.

`Event(t, kind, values, source, native_time=None, received_time=None)` provides the same broad shape as the independent real-dataset replay lane. Time is seconds on a normalized causal clock. This directory has no dependency on that lane and does not import future reference positions. Explicit `fix` events are user confirmations; `radio_fix` events are noisy registered sensor estimates with innovation rejection. A proposed magnetic revisit references a past anchor ID, not a secretly supplied current reference coordinate.
