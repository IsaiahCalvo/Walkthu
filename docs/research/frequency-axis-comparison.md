# Fixed frequency-axis replay: more output, unresolved correctness

October 16, 2026. A fixed periodic-axis candidate now runs causally on both
complete public recordings through the source-audited conditional adapter.
It produces substantially more axes than broadband PCA, but **neither walking
activity nor signed walking direction is established**. This is an exploratory
availability experiment, not a held-out accuracy benchmark or shipping tracker.

## Implementation and declared comparison

The candidate uses a four-second native-time window, 3.8-second minimum span,
40 samples, median interval <=100 ms, maximum gap <=150 ms and age <=250 ms.
It removes a weighted affine trend, applies a Hann taper and computes native-time
Fourier polarization on nine fixed frequencies from 1 to 3 Hz. Peak horizontal
RMS >=0.1 m/s², anisotropy >=0.8 and peak grid-power fraction >=0.3 are engineering
gates, not calibrated gait probabilities. Different window lengths and energy
definitions prevent treating the comparison as a controlled single-factor test.

The [candidate protocol](../../experiments/carry-heading/frequency-axis-protocol.md)
was declared in `9befd94c24835c5b378113682430d260ab847fd6` before implementation;
its later appended section records synthetic outcomes without changing constants.
The [matched-query protocol](../../experiments/ipin-axis-replay/frequency-comparison-protocol.md)
was committed in `da30dd7` before real execution. No parameter sweep or retuning
followed the public results. These recordings had already been inspected in
earlier experiments, so this is not independent confirmatory validation.

Both methods receive the same past-only adapter packets, reset boundaries and
queries at observed acceleration times at least 250 ms apart. The comparison
requires exact reproduction of each saved PCA aggregate and checks profile and
sensor-member hashes. All unavailable queries remain in the denominator. Only
derived counts/distributions are persisted; no query paths or raw observations.

## Actual public results

| Observed-sample query diagnostic | Trial03 | Trial04 |
| --- | ---: | ---: |
| Common queries | 6,692 | 6,899 |
| PCA queries returning two opposite axes | 8 | 14 |
| PCA availability | 0.120% | 0.203% |
| Frequency queries returning two opposite axes | 2,491 | 2,445 |
| Frequency availability | 37.224% | 35.440% |
| Neither method available | 4,193 | 4,440 |
| Both methods available | 0 | 0 |
| Frequency: insufficient spectral concentration | 1,841 | 1,728 |
| Frequency: no dominant band axis | 2,120 | 2,466 |
| Frequency: insufficient band energy | 225 | 245 |
| Median selected frequency when available | 1.0 Hz | 1.0 Hz |
| Strict axes / signed walking headings / positions | 0 / 0 / 0 | 0 / 0 / 0 |

Both saved PCA diagnostics match **exactly**, including counts and floating-point
distributions. Remaining frequency rejections are initial coverage/sample warmup
and one unavailable adapter query in trial03. There is no query where both
methods return axes, so the antipodal disagreement distribution is null, not
zero. They cannot be described as corroborating each other's direction.

The median selected frequency hits the lower grid boundary in both recordings.
This may reflect genuine motion, leakage or other periodicity; without dense
direction/activity truth it does not identify the cause. Consecutive available
axis changes can also exceed 83 degrees. Smooth intervals are not ground truth,
and unavailable intervals are not bridged to compute that diagnostic.

Availability is a fraction of sampled queries, not continuous-time coverage,
walking recall or heading accuracy. These two recordings share one competition
environment. Preparation and source-device calibration remain present in this
axis experiment. Strict qualification remains unavailable; documented logger
source consistency does not establish exact APK, physical frame or magnetic
north accuracy. Antipodal axes are not true-north/PDF registration.

## False-activity counterexamples and review fixes

A stationary 2 Hz hand shake can produce exactly the same synthetic inputs as
the nominal walking-like sinusoid. A synthetic 2 m/s² DC step halfway through a
four-second window also **passes** the fixed gates through in-band leakage:
selected frequency 1 Hz, peak RMS 0.2289718381 m/s², grid fraction 0.3068207297.
No locomotion classifier follows from the spectral gates. Neither counterexample
was tuned away, and all heading/position outputs remain null.

Independent review reproduced two stale-state/order problems. Malformed PCA
timestamp/provenance packets now clear covariance history while keeping order
watermarks; duplicate/old deliveries still add no evidence. The new candidate
keeps per-clock/frame/epoch native watermarks across rejected segments, preventing
old acquisitions from restarting a window without an explicit new epoch. Review
confirmed future-frame exclusion and no internal axis angle on rejected outputs.

## Exact inputs, execution and limits

Evaluated source: `36b44553af5a932a147b481cae98f1928fe2d70e`.
Python 3.12.14 standard library; no package installation, owner walk, account,
model or paid service. Same CC BY 4.0 IPIN2025 organizer archive as prior reports,
SHA-256 `120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77`,
independently rehashed in this run. Sensor-member SHA-256 values:

- Trial03: `8dedddc57c07cf8858813cdb77f9407649c60e037a9608c4e05dc19b66a39d4a`.
- Trial04: `d4fbabefad9e693bffe95b88099554206decf7621d73764bf4772fc3049b3e28`.

No reference CSV or direction/coordinate labels are loaded into generation.
Source profile, protocol and output hashes are saved with the derived artifacts
`experiments/ipin-axis-replay/frequency-{results,validation}.json`.

```sh
python scripts/run-indoor-checks.py --output /tmp/walkthu-frequency-core-fixed
python experiments/ipin-axis-replay/compare_frequency.py --ipin /absolute/path/to/verified-full.zip --output /tmp/walkthu-frequency-public.json
```

All **226 focused checks pass**: 20 new frequency checks, six comparison checks
and two PCA provenance checks beyond the previous 198. Existing synthetic replay,
carry/axis fixtures and 500 fusion runs also execute. An initial integrated run
found a colliding test-module import; renaming the IPIN test module fixed it,
and the complete core gate was rerun successfully. Independent review used
synthetic clock/frame counterexamples; it did not tune against the public data.

No application files changed, dependencies were not installed, and full app or
browser verification was not rerun. Historical unrelated PostgreSQL failures
remain unresolved. No iPhone/Android/Surface physical, background or locked-phone
qualification is claimed. The existing phone lab, QR and inbox are unchanged.

## Next executable task

Keep this candidate research-only. Predeclare noise, aliased-frequency,
transient and carrying-motion false-positive controls with the constants frozen;
quantify their axis outputs while preserving unknown activity. Audit free dense
motion/carry datasets' licenses, source clocks/frames and train/test separation
before acquisition. Sparse IPIN checkpoints must not be interpolated into
invented instantaneous heading truth. Useful positioning still requires walking
direction/sign and plan registration evidence, independently of axis availability.

Magnetic reversal/speed comparisons in fresh first-fix mode and production
page-link integration remain separate bounded tasks in the continuation backlog.
Neither requires another owner phone walk.
