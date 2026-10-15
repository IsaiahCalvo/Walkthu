# Executed open-source indoor-positioning components

Date: October 15, 2026 (America/New_York).

**We have now run real licensed algorithms in the cloud.** The standalone
[runner](../../experiments/oss-indoor-evaluation/README.md) compiles original
x-io Fusion C and imports unmodified IndoorFusionNav Python for PDR, EKF and
Wi-Fi fingerprint matching. This advances beyond the earlier source inventory.
It uses two source repositories and four algorithm components; it is not a
claim that we have run four complete indoor-navigation applications.

## What actually ran

Command, from this worktree:

```sh
MPLBACKEND=Agg python experiments/oss-indoor-evaluation/run.py \
  --cache /workspace/scratch/oss-indoor-upstream \
  --output experiments/oss-indoor-evaluation/results.json
```

Execution exited 0 on Python 3.12.14, GCC 14.2.0 and the exact scientific Python
versions recorded in `requirements.txt` and `results.json`. Twenty-one upstream
source/license files were fetched from pinned full revisions, and every file's
SHA-256 was checked before execution. C compilation succeeded, all runner
assertions passed, and results were recorded. The original upstream C example
contains an endless loop; the authored C harness supplies finite controlled
inputs to the same original estimator instead of running an unbounded demo.

No sensor recordings, published dataset, training data, pretrained model,
customer drawing, phone, paid API or MATLAB runtime was used. These are
synthetic functional and failure probes. Numerical distances below belong to
the authored toy inputs, and must not be quoted as field accuracy.

| Original algorithm executed | Actual observed result | Practical implication |
| --- | --- | --- |
| **Fusion AHRS**, stationary and 90 deg/s rotation for one second at 100 Hz | Stationary yaw 0 degrees; rotated yaw **89.984138 degrees** | Portable orientation code builds and works on this controlled sequence. It produces device orientation, not person position. |
| **Fusion magnetic rejection**, calibrated level state followed by orthogonal magnetic vector | Magnetic error **90 degrees**, `magnetometerIgnored=true`, yaw remains 0 | Real disturbance gating executes. This does not prove correct handling of every real magnetic environment, and rejection recovery/startup behavior still needs tests. |
| **IndoorFusionNav PDR**, same seven acceleration pulses with device yaw fixed versus rotated 90 degrees | Seven steps both times; endpoints `(0, 4.6062)` versus `(-4.6062, 0)`; separation **6.5141 m** | This implementation directly treats device yaw as walking heading. Phone rotation while taking notes requires a separate carry/body-direction method; seven detected pulses do not validate its stride calibration. |
| **IndoorFusionNav EKF**, synthetic 20% motion drift with accurate position observations | Final 2 m unfused error becomes **0.061245 m** | Combining a motion model and real position observations can help. The synthetic observation is explicitly provided; no system that produces such fixes was demonstrated. |
| **Same EKF**, final x observation replaced with 999 m | Final error becomes **757.2045 m** | This code applies the measurement without a robust outlier gate. More inputs can worsen the estimate unless reliability is modeled and tested. |
| **IndoorFusionNav weighted KNN**, exact stored Wi-Fi signature | Returns `(0, 0)` | A real free fingerprint matcher executes on a tiny known-history example; no network connection or positioning service is involved in the calculation. |
| **Same weighted KNN**, exact signature duplicated at distant coordinates | Returns `(10, 0)`, halfway between the two | Radio signatures can be ambiguous. An average of two candidate rooms is not necessarily a valid room or route. Retain ambiguity rather than treating the returned coordinate as certainty. |
| **Same weighted KNN**, empty history and a missing channel represented by NaN | Both raise `ValueError` | This API needs an external no-history/missing-channel policy. It is not a first-visit mapper or a graceful-degradation implementation by itself. |

The PDR result is a deliberately controlled counterexample to a carry assumption,
not a measured human's 6.5 m error. A truly rotating phone would change more
raw channels than this harness supplies; keeping physical direction fixed while
changing the implementation's heading input isolates the algorithmic dependency.
The EKF and radio failures similarly expose executable behavior, not its
frequency in buildings.

## Source contracts and license inspection

**Fusion** revision `a8d7224f36a0ec82345ef49a3db50e65f8d3bab8`:
[MIT license](https://github.com/xioTechnologies/Fusion/blob/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8/LICENSE.md),
copyright x-io Technologies. The harness calls original
[`FusionAhrs.c`](https://github.com/xioTechnologies/Fusion/blob/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8/Fusion/FusionAhrs.c)
and uses its public settings/internal-status API. Gyro is degrees/s;
acceleration is g; sample rate is explicitly 100 Hz. Startup is explicitly
skipped for the idealized initialized-state rejection probe. No phone-native
sensor adapter has been validated against this contract. The implementation's
MIT code can be reused with its notice; there is no neural artifact dependency.

**IndoorFusionNav** revision `ce44dade702cca816edae921295e363e8bbacb6a`:
[MIT license](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/LICENSE),
copyright Winchell Hu. Executed
[`pdr.py`](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/location/pdr.py),
[`fusion.py`](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/location/fusion.py),
and [`wifi.py`](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/location/wifi.py).
The original PDR file assumes the phone x-axis is perpendicular to gravity,
projects linear acceleration using that posture, negates device quaternion yaw
for heading and uses a provisional stride formula. Source labels its stride
method temporary; do not present it as a validated arbitrary-carry model.
The Wi-Fi matcher needs compatible fixed-dimensional fingerprints already
labeled with positions. We generated them ourselves, so no upstream dataset's
rights are inherited. Its evaluation-label parameter is used only after
prediction to calculate error; labels do not enter the fitted KNN.

The sources are fetched into a separate cache alongside the full license files,
not copied into application code. The runner records full revisions and hashes
in [sources.json](../../experiments/oss-indoor-evaluation/sources.json). If we
later vendor or distribute upstream source, retain those notices. Dependencies
remain separate licensed components. No academic-only Burgess data or restricted
RoNIN weights are used here. No paid license is needed for these runs.

## Decision and concrete next task

Reuse **Fusion as the first free orientation candidate** and
**IndoorFusionNav's weighted KNN as a test reference for already-observed places**.
Its EKF is a useful executable control showing why observation gating matters;
its PDR should be a deliberately weak baseline, not the production promise.
Do not ship any of these raw APIs as a complete walker tracker.

Next integrate a timestamped **causal replay adapter** against recorded phone
data: convert acceleration units/gravity conventions correctly, maintain
body-direction uncertainty, apply explicit "I am here" fixes only at their
received time, and allow missing magnetic/radio channels. Build fingerprints
only from earlier observations with known anchor uncertainty; unknown-history
radio must return unavailable instead of inventing a coordinate. Reject bad
fixes and retain multiple radio/place hypotheses. Compare each candidate on
the same held-out recordings and preserve its live outputs before any later
history correction.

The independent replay/fusion experiments own that adapter work. This lane
changes only `experiments/oss-indoor-evaluation/**` and this report. No app,
QR deployment, native binary or production update branch was changed.

Verification: the actual pinned-source runner exited 0 and `git diff --check`
passed. The standalone Python/C experiment does not depend on the monorepo's
JavaScript build; no JavaScript dependencies were installed in this worktree.
