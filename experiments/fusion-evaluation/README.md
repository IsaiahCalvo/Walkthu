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

Pressure/floor policy: `t` is normalized causal receipt time and pressure inputs must explicitly provide finite nonnegative `age_s` on that clock. Missing age means unknown acquisition freshness and is excluded from floor fusion; raw `native_time` is not assumed comparable. A floor confirmation binds only a pressure sample both received and acquired within the preceding three seconds. Without such a sample, later pressure readings may establish relative height but cannot inherit that old floor confirmation; another explicit confirmation with fresh pressure is required. This conservative policy does not solve weather/HVAC ambiguity or unknown floor spacing.
