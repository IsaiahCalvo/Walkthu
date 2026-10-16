# IPIN source-profile and causal horizontal-axis replay

Python 3.10+ standard library only. No phone walk, account, model weights or
package installation. Reuse the checksummed IPIN archive from the replay lab.

```sh
python -m unittest discover -s experiments/ipin-axis-replay -v
python experiments/ipin-axis-replay/run_public.py --ipin /absolute/path/to/verified.zip --output /tmp/ipin-axis.json
```

The source audit pins the actual GetSensorData logger and Android implementation.
`source-profile.json` records evidence, source hashes and the important unknowns.
Only public source was inspected; it is not vendored or relicensed here.

`adapter.py` reconstructs `R_device_to_ENU = Rz(yaw) Rx(pitch) Ry(roll)` from the
logger's degree-valued Euler fields. It rotates gravity-including acceleration
then subtracts `[0,0,9.80665]` m/s². It does not guess the missing quaternion
scalar, treat yaw as travel direction or register anything to a PDF.

`AxisInputAdapter()` defaults to strict unavailable behavior. The separate
`documented-hypothesis` mode runs the analytic transform under a named,
source-consistent logger contract. Its packet's `frame_qualified=True` means
qualified **inside that conditional model**, never physical device qualification.
The packet retains a hypothesis frame ID and qualification tier; the enclosing
result always has `physical_qualification_verified=False`. These packets are
research inputs, not authorization to relocate a user.

Attitude is buffered only after receipt. An acceleration can use only an
already-received attitude at or before its own native timestamp in the explicitly
shared SensorEvent clock/frame/epoch, at most 0.1 seconds old. Bad attitude
records invalidate the segment without erasing the native-order watermark.
Missing, stale, gimbal-near, mismatched or nonfinite inputs stay unavailable.
The 0.001 minimum absolute cosine of pitch is a declared engineering gate.

The replay passes conditional horizontal acceleration to the existing causal PCA
candidate. Its original two-second window, 20-sample minimum, RMS >=0.1 m/s²,
anisotropy >=0.8, age <=250 ms and gap <=500 ms gates remain fixed. Queries occur
at observed native samples at least 0.25 seconds apart. Results summarize
availability at those queries, not continuous time, correctness or calibration.

Native acquisition and application receipt values retain separate epochs. They
are never subtracted to infer delay. No position-reference CSV is loaded for
this diagnostic. Signed walking heading and position outputs must remain null;
available PCA output has two opposite directions. Hand motion can produce an
axis without walking. A low output count is an actual failure to provide useful
coverage, not improved accuracy from abstaining.

Output contains derived distributions/counts and source hashes only, without
raw vectors, timestamps, radio IDs, coordinates or a route. The public logs'
preparation interval and OS calibration are retained; a separate first-fix
ablation exists for magnetic candidates in `experiments/magnetic-revisit`.

Read [the source audit](../../docs/research/ipin-attitude-source-audit.md) and
[the executed results](../../docs/research/ipin-axis-replay-results.md) before
using the conditional packet in another experiment. No application/native
collector or phone publication is modified by this directory.

## Fixed frequency-selective comparison

```sh
python experiments/ipin-axis-replay/compare_frequency.py --ipin /absolute/path/to/verified.zip --output /tmp/frequency-axis.json
```

This reuses the same adapter inputs and query schedule for PCA and the fixed
frequency-selective candidate. It requires PCA to reproduce the saved real-data
baseline exactly and checks the source profile and input-member hashes before
reporting comparison results. Parameters/protocol hashes are saved with derived
counts and antipodal disagreement; no per-query route or raw samples are saved.
The candidate uses a four-second window versus PCA's two seconds. Its band,
energy and polarization gates are engineering hypotheses, not calibrated gait
detection or confidence. A hand shake can pass the same gates.

Read [the comparison protocol](frequency-comparison-protocol.md),
[candidate protocol](../carry-heading/frequency-axis-protocol.md) and
[actual results](../../docs/research/frequency-axis-comparison.md). The protocols
were committed before the first public replay; this remains exploratory work
on previously inspected recordings, not a held-out accuracy benchmark.
