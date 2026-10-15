# Real attitude/gravity adapter and horizontal-axis falsification

October 15, 2026. A causal adapter now connects actual public IPIN observations
to the previously synthetic PCA axis candidate. The real replay **fails to
provide adequate axis coverage** under its existing gates. It does not establish
walking direction, indoor position or physical provider qualification.

## What changed

The [source audit](ipin-attitude-source-audit.md) inspected the actual public
logger and pinned AOSP code. The AHRS Euler fields are not generic aerospace
angles: the logger changes Android's azimuth/pitch signs. The verified analytic
reconstruction is `Rz(logged yaw) Rx(logged pitch) Ry(logged roll)`. ACCE includes
gravity; after device-to-ENU rotation, subtract `[0,0,9.80665]` m/s². The omitted
quaternion scalar does not need to be guessed when using these Euler fields.

ACCE and AHRS use the SensorEvent native clock. App receipt timestamps are based
on `System.nanoTime`, a different timebase across suspend. The adapter buffers
only already-received attitudes, requires a native timestamp no later than the
current acceleration, and rejects stale or mismatched clock/frame/epoch data.
No native/app epoch equality, callback-offset fit or physical latency is inferred.
Later attitudes never rewrite preceding outputs. Rejected attitudes break the
segment; invalid native timestamps cannot poison query arithmetic.

Strict mode remains unavailable because source correspondence is not proof of
the exact APK or physical device frame. A separately named documented-logger
hypothesis permits analytic frame-qualified inputs **within that model only**.
Every result keeps physical qualification false. The source profile makes this
conditional tier explicit. Trial04 lacks device/version headers; metadata from
trial03 is not inherited. No raw logger/AOSP source is vendored or relicensed.

## Executed public replay

Both approximately 29-minute scoring recordings came from the already cached
organizer archive, MD5 `e2d7c6101e9565d857abf228d52c93f4`, SHA-256
`120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77`.
The runner deliberately loads no separate reference CSV and asserts that no
inline references are present. No coordinates, floor labels, inferred walk
directions or future measurements enter the model.

| Real-data diagnostic | Trial03 | Trial04 |
| --- | ---: | ---: |
| AHRS records buffered | 86,988 | 82,779 |
| Acceleration observations | 86,988 | 82,778 |
| Conditional transformed accelerations | 86,987 | 82,778 |
| Axis queries at observed sample times | 6,692 | 6,899 |
| Queries returning two opposite axes | 8 | 14 |
| Conditional axis availability at queries | 0.120% | 0.203% |
| Queries with no dominant axis | 6,632 | 6,856 |
| Queries with insufficient dynamic energy | 50 | 27 |
| Strict-mode axes / signed walking headings / positions | 0 / 0 / 0 | 0 / 0 / 0 |

One trial03 acceleration arrives before any usable native attitude. Other
unavailable queries are initial sample-window warmup. There are no malformed
native query timestamps, native-order failures or acceleration gaps over
500 ms in these recordings. Buffered attitude age medians are 20/14 ms within
the hypothesized shared sensor clock; these are **not delivery latencies**.

The existing PCA gates were not relaxed after seeing these outputs: two-second
window, 20 samples, centered RMS >=0.1 m/s² and anisotropy >=0.8. The strict
anisotropy gate dominates missing output. A few adjacent returned axes with
small changes do not establish route continuity or walking-heading correctness.
The hypothesis transform's mean vertical acceleration is 9.809/9.762 m/s²,
numerically consistent with gravity being mostly vertical; that is not an
independent sensor-frame or physical accuracy test. The unrotated-device
negative control retains much larger horizontal magnitude, illustrating why
raw device XYZ is not world-linear acceleration.

These availability fractions count observed-sample queries, not continuous time
coverage. The source preparation period and hardware/OS calibration remain in
the logs. No new-building, iPhone/Surface, carrying-mode, background or locked
phone qualification follows. Available axes are antipodal; even a strong axis
can come from non-walking hand motion, as the existing counterexample shows.

## Independent entrance-start experiment

The [first-fix ablation](entrance-start-ablation.md) independently replays both
full native magnetic baselines and fresh states with every pre-fix observation
removed, including Wi-Fi/history. It excludes 61.5 seconds per recording and
learns first windows about 7.5 seconds later. It produces 97/70 provisional
candidates, with 9/2 passing radio overlap. All online pairs remain unscorable
under the fixed sparse-endpoint rule. This tests software prehistory dependence;
it cannot remove prior source-device calibration or prove the first label is
a literal building entrance. Resetting sampling phase also changes windows.

## Verification and reproducibility

Evaluated source commit: `a0d8c9670576bf4b2bcb9431fbe02134d1d391cf`.
Later documentation/artifact commits do not change that implementation.
Python 3.12.14 standard library only; no dependency installation or owner walk.

```sh
python scripts/run-indoor-checks.py --output /tmp/walkthu-axis-core
python experiments/ipin-axis-replay/run_public.py --ipin /absolute/path/to/verified.zip --output /tmp/walkthu-axis.json
python experiments/magnetic-revisit/start_at_fix.py --ipin /absolute/path/to/verified.zip --output /tmp/walkthu-entrance.json
```

The integrated core gate passes **198 checks**, including 23 new adapter/rotation/
replay checks and ten new entrance-ablation checks. It also executes the existing
carry/axis fixtures and 500 synthetic fusion runs. Analytic tests exercise known
tilts, mixed rotations, static gravity, synthetic dynamic motion, future/stale
attitudes, independent epochs, missing/invalid data and overflow. Independent
review reproduced stale-attitude reuse and malformed-clock arithmetic problems;
both have regression fixes.

Real axis replay and independent baseline/entrance replays execute separately.
Only derived counts/distributions, input/source hashes and validation metadata
are saved in `experiments/ipin-axis-replay`. No raw vectors, coordinates or
customer documents are committed. This Python-only change has no application
dependency tree in its isolated checkout; full app verification was not rerun.
Previously documented unrelated PostgreSQL test failures remain unresolved.

## Decision and next executable task

Keep the simple PCA axis optional and unavailable when its gates fail. The real
data does not support making it the main walkthrough heading provider. Do not
lower the gate and label increased output as improved accuracy.

Next predeclare a step-synchronous or frequency-selective horizontal-axis
candidate using the source-consistent adapter, then compare it against these
same missing-output and hand-motion counterexamples. Preserve opposite signs,
unknown walking activity and unknown plan registration. A fixed-parameter
sensitivity analysis can describe availability, but independent direction
evidence is needed to claim heading correctness. Optional visual-inertial
displacement and explicit current-position fixes remain useful candidate cues.

In parallel, compare reversal/speed-tolerant magnetic sequences under the fresh
first-fix mode. Current sparse matches do not justify automatic corrections.
The remaining work can continue in the cloud without another owner walk.
