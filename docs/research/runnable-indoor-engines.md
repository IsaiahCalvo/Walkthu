# Executed open-source indoor-positioning components

Date: October 15, 2026 (America/New_York).

**We have now run real licensed algorithms in the cloud, including orientation
replay of the owner's existing phone recording.** The standalone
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

For the synthetic probes in this section, no sensor recording, published
dataset, training data, pretrained model, customer drawing, phone, paid API or
MATLAB runtime was used. These are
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

## Follow-up: executed causal replay of the owner's existing recording

The second execution uses the already supplied private motion-check JSON,
read locally through a required path argument to
`experiments/oss-indoor-evaluation/replay_orientation.py`. It compiles and runs
the same pinned original **MIT Fusion C** twice: gyro+acceleration and
gyro+acceleration+calibrated magnetometer. The trace itself, coordinates, native
absolute timestamps and any sample-level outputs are not committed. The
checked-in `private-trace-orientation-aggregate.json` contains only derived
aggregate diagnostics. No new walk, upload or external positioning service was
needed.

**This is device-orientation replay, not position or heading accuracy.** There
is no independent orientation, walking-direction or route reference. The two
estimators agreeing or disagreeing cannot establish which is correct. No
device-yaw-to-person-heading assumption is introduced.

### Time and frame contract

Process the file in logged receipt order. Preserve native measurement time
separately from JavaScript `elapsedMs`; do not subtract clocks with unverified
origins to pretend to measure absolute delivery latency. At each native gyro
timestamp, use the latest **already received** acceleration and calibrated
magnetic readings whose measurement timestamps are no later than that gyro.
Keep an earlier eligible reading even if a newer, future-dated reading has
arrived. Never borrow a later callback or interpolate from a future sample.
The code checks both native eligibility and receipt ordering. A receipt-delta
minus native-delta distribution measures clock/jitter variation, not absolute
latency.

The trace declares raw acceleration in g, gyro in rad/s and calibrated magnetic
field in microtesla. The adapter converts gyro to degrees/s and **does not
multiply g by 9.81**. It uses raw device XYZ and excludes Expo DeviceMotion's
Euler/rate fields, which have their own mapping conventions. It exclusively
uses the `magnetometer` stream; the two sparse, approximately 950 microtesla
uncalibrated readings are never mixed into this stream or used for updates.

The exact Expo SDK57 native source supports that API contract:
[`AccelerometerModule.swift`](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/AccelerometerModule.swift),
[`GyroscopeModule.swift`](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/GyroscopeModule.swift)
and [`MagnetometerModule.swift`](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/MagnetometerModule.swift)
pass Core Motion timestamps and fields. Apple's
[`CMLogItem.timestamp`](https://developer.apple.com/documentation/coremotion/cmlogitem/timestamp)
defines seconds since boot. This audit does not prove the exact native source
fingerprint of the installed Expo Go binary. The trace's declared units and
observed native timing are retained; the adapter rejects other OS/format/unit
contracts rather than silently treating them as equivalent.

**Frame qualification remains open:** Fusion is explicitly set to NWU. The
adapter negates raw Apple acceleration XYZ to match the estimator's chosen
gravity/specific-force sign, while leaving gyro and calibrated magnetic XYZ
unchanged. This is recorded as an **adapter hypothesis**, supported by the
source contracts and observed near-minus-one-g carry pose, not a physically
verified device-to-estimator transform. A known-axis tilt/rotation fixture is
needed to verify the mapping. The observed outputs must not be used to choose
the sign retrospectively or claim a validated heading. The runner exposes a
sign option only for explicitly labeled sensitivity work.

Settings are gain 0.5, nominal 20 Hz, acceleration/magnetic rejection each 10
degrees and rejection timeout five seconds. Each integration step uses the
actual consecutive native gyro delta via `FusionAhrsSetSamplePeriod`. Startup
runs normally with unknown initial orientation; no reference heading or
`SkipStartup` is used. Acceleration/magnetic age beyond 250 ms is ineligible;
a gyro gap beyond 250 ms skips that interval and restarts instead of fabricating
motion through it. Those engineering thresholds are explicit, not calibrated
reliability guarantees.

### Actual aggregate results

| Check | Observed result | Meaning and limit |
| --- | --- | --- |
| Eligible replay | **1,612 updates over 80.2165 s**, one segment | First gyro sample supplies the initial timestamp and is not integrated. No new reference data is supplied. |
| Stream validity/order/gaps | 1,613 received samples each for acceleration, gyro and calibrated magnetic field; **zero invalid, duplicate, out-of-order or native gaps over 250 ms** | Acquisition supports this replay's timing needs. This does not prove background capture or a different session. |
| Native timing | Median interval approximately **49.793 ms** in all three streams | The source clock is close to 20 Hz; callback timing is not substituted for integration time. |
| Causal cue age | Acceleration median **0 ms**, p95 **49.792 ms**; magnetic median **44.813 ms** | Streams are not assumed simultaneous. Every used sample was already received and has native time no later than gyro. |
| Numeric validity | **Zero nonfinite outputs**; maximum quaternion norm error **0.000261** without magnetics and **0.000462** with magnetics | Original fast-normalization output is close to unit length. Angle diagnostics normalize for their calculations. This is numeric stability, not accuracy. |
| Rotation increments after startup | Maximum **13.0107 degrees** without magnetics and **12.9889 degrees** with magnetics; zero over 30 degrees | No large post-startup jump under this diagnostic threshold. It is not an independently measured physical angular-motion bound. |
| Startup | 59 startup updates in each variant; one magnetic variant increment of **52.6232 degrees** occurs during startup | Initial heading convergence must be excluded from claims about walking turns or an estimator failure. |
| Magnetic rejection after startup | **468 / 1,553 eligible updates**, approximately **30.1%**, ignored; median magnetic residual **4.3408 degrees**, p95 **21.8577 degrees** | Real code is gating a meaningful fraction of calibrated measurements. This residual is internal consistency, not magnetic truth or a place-recognition score. |
| Acceleration gating | 287 updates ignored without magnetics; 288 with magnetics | Gravity-only correction is not always accepted during device motion. Does not establish activity/step detection. |
| Difference between variants | After using the first jointly post-startup sample as a causal per-variant orientation reference, relative-change difference median **10.8217 degrees**, p95 **20.5107 degrees**, max **21.9444 degrees** | Adding magnetics changes the relative orientation trajectory. No reference says it improved it. |

Absolute world-yaw offsets between variants are deliberately not interpreted:
one has arbitrary initial yaw, while the other uses the local magnetic field.
The aggregate retains this unaligned diagnostic but the table reports relative
rotation changes after a reference selected causally at startup completion.
That reference contains no future measurements or ground-truth fitting. If a
later segment restarts, it gets its own causally selected reference.

Three independent unit tests passed for future-dated observations, later
arrivals, gap restarts, duplicate timestamps and stale acceleration. They use
tiny authored event sequences, not private trace contents. The actual private
replay exited 0. The synthetic runner's earlier results remain separately
identified. No raw recording is included in the commit.

**Next useful step from these results:** qualify the frame/sign adapter using
known-axis evidence, then feed these original-Fusion device orientations and
their rejection/uncertainty status into the separate replay comparison. Keep
the magnetic-free variant, and treat walking direction/body carry as a distinct
inference problem. This run does not justify drawing a metrically accurate
route from orientation alone.

The independent replay/fusion experiments own that adapter work. This lane
changes only `experiments/oss-indoor-evaluation/**` and this report. No app,
QR deployment, native binary or production update branch was changed.

Verification: the synthetic pinned-source runner and private causal replay
exited 0, three causal-join tests passed, and `git diff --check` passed. The
standalone Python/C experiment does not depend on the monorepo's
JavaScript build; no JavaScript dependencies were installed in this worktree.
