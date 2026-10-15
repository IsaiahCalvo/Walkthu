# Carry and horizontal-axis qualification fixtures

Run with Python 3.10+ standard library, without downloads, a phone, credentials or
package installation:

```sh
python -m unittest discover -s experiments/carry-heading -p 'test_*.py' -v
python experiments/carry-heading/run.py --output /tmp/walkthu-carry-results.json
```

The committed `results.json` is a deterministic reference from the same command.
It contains 12 authored carry/state fixtures and 6 horizontal-axis fixtures.
There is no real sensor recording, physical qualification or accuracy estimate.
All ground-truth endpoints stay in the evaluator, outside candidate `accept`.

`qualification.py` compares a deliberately unsafe device-yaw baseline, a
conservative policy, and a separately labeled rigid-carry hypothesis. The default
policy does not infer a person's heading from phone yaw. A single position pin
does not register a direction to the plan. Even an explicitly supplied initial
walking heading cannot establish the carry relationship for later movement.

`axis_candidate.py` implements a small causal horizontal covariance/PCA candidate.
Its input requires **gravity-removed acceleration already transformed into one
qualified world frame**. It returns two antipodal axis hypotheses, quality
diagnostics or unknown. It never outputs a signed walking heading or position.
Raw device XYZ cannot be substituted. A local world axis is not a PDF direction.
World-to-plan alignment, activity detection, correct attitude/gravity and heading
sign remain separate requirements. Neither these thresholds nor a `qualified`
flag are evidence of a physical adapter having been verified.

Fixture source/acquisition and receipt clocks are explicitly the same artificial
millisecond clock with a known 10 ms (carry) or 5 ms (axis) delivery offset. This
does not supply a real native-to-JS clock mapping. Source frame, clock and epoch
IDs are retained; changes invalidate orientation binding/covariance windows.
Snapshots are causal live estimates; later fixes do not rewrite them.

Every carry step is an exact, externally supplied metre and the synthetic event
stream is complete outside explicit gaps. Reachability radii are valid only
under those fixture assumptions, not measured distance/uncertainty bounds for
the app. A capture gap or tracking pause has no supplied speed bound, so the
radius becomes unknown. Pausing tracking does not establish stationarity.
The stationary fixture has a separate explicit `stationary_confirmed` input;
no activity classifier is implemented.

Engineering thresholds are declared in the constructors: orientation age 500 ms,
orientation gap 1 s; PCA window 2 s, at least 20 samples, centered RMS at least
0.1 m/s², anisotropy at least 0.8, age at most 250 ms and source gap at most
500 ms. These are fixture gates, not calibrated confidence probabilities.
Thresholds must be finite and positive (minimum anisotropy is within 0–1,
minimum sample count is an integer at least two). Finite inputs with
unrepresentable derived covariance moments return `numeric_overflow`; the
candidate imposes no invented physical acceleration ceiling.

See [the report](../../docs/research/carry-heading-qualification.md) for actual
outputs, source-contract links, remaining ambiguity and the next real replay.
