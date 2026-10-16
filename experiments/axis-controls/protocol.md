# Frozen movement-axis false-activity controls

Declared before implementing or executing this matrix. Parent feature source:
`7aa48427077f23c45ed293438a886901e3a0b3ed`. The PCA and frequency implementations,
their constructors/constants, and the public replay outputs remain unchanged.
This is synthetic engineering qualification on already known failure classes,
not independent human-motion validation or an actual locomotion classifier.

## Fixed inputs

Generate 12,000 ms inclusive of ideal point-sampled horizontal acceleration in
SI units. Ordinary cadence is 20 ms (50 Hz); explicitly named low-cadence cases
use 100 ms (10 Hz). The conditional synthetic world transform and gravity
removal are perfect by construction, not device-qualified. Native acquisition
and receipt use the same artificial millisecond clock, receipt = source + 5 ms.
Retain clock/frame/epoch/tier/hypothesis and per-sample identity; provide no
activity label, coordinates or reference heading to candidate accept/estimate.

Nominal linear signal: amplitude 1 m/s² along axis 0.6 rad, sine frequency 2 Hz,
zero initial phase. This is a positive periodicity control, not a gait model.
The stationary-hand-motion case receives exactly the same packets and opposite
evaluator activity label. Labels describe authored scenarios, not measurements.

Deterministic cases (all at 50 Hz except named 10 Hz cases):

1. Zero dynamic acceleration.
2. Constant residual bias [1, -2] m/s².
3. Affine residual drift [0.0002t, -0.00004t] m/s², t in ms.
4. Nominal 2 Hz linear periodic signal, evaluator walking-like label only.
5. Identical 2 Hz signal, evaluator stationary hand-motion label.
6. Circular 2 Hz motion, orthogonal sine/cosine amplitudes 1 m/s².
7. Elliptical 2 Hz hand motion, major amplitude 1 and minor 0.2 m/s².
8. Slow stationary sway, 0.25 Hz, amplitude 1 m/s² along the nominal axis.
9. Pure 6 Hz, amplitude 1 m/s² along the nominal axis, sampled at 50 Hz.
10. Pure 8 Hz, same amplitude/axis, sampled at 50 Hz.
11. Pure 48 Hz, same amplitude/axis, sampled at 50 Hz (potential 2 Hz alias).
12. Pure 2 Hz, same amplitude/axis, sampled at 10 Hz (paired reference).
13. Pure 8 Hz, same amplitude/axis, sampled at 10 Hz (potential 2 Hz alias).
14. Pure 48 Hz with alternating +3/-3 ms native-time jitter at 50 Hz.
15. Pure 2 Hz with the identical alternating jitter, paired reference. Jitter
    starts at +3 ms; final timestamp >12,000 is omitted. Evaluate the sine at
    actual source times, never at sample indices.
16. DC step along X: zero before 6,000 ms, 2 m/s² thereafter.
17. Rectangular handling pulse along X: 2 m/s² for [6,000, 6,200) ms.
18. One-sample handling impulse along X: 8 m/s² at exactly 6,000 ms.
19. Damped handling ring along X: zero before 6,000 ms, then
    2 exp(-(t-6,000)/1,000) sin(2π·2(t-6,000)/1,000) m/s².
20. Linear-frequency handling chirp from 0.5 to 4 Hz across 12 seconds:
    phase = 2π(0.5s + (3.5/24)s²), s=t/1,000; amplitude 1 along nominal axis.

Four stochastic families, seeds 0..99 once per family at 50 Hz:

- Isotropic independent Gaussian noise, axis standard deviations [0.4, 0.4].
- Anisotropic independent Gaussian noise, standard deviations [0.4, 0.04].
- Isotropic AR(1) colored noise, coefficient 0.95, stationary standard
  deviations [0.4, 0.4].
- Anisotropic AR(1) colored noise, coefficient 0.95, stationary standard
  deviations [0.4, 0.04].

Use Python's `random.Random(seed).gauss(0, 1)`, recording Python version.
Generate each seed's samples once and reuse them for both candidates. Draw X
then Y in sample order. Initialize AR states from the stationary Gaussian
distribution with the stated standard deviations, then use innovations
sigma·sqrt(1-rho²). White noise uses rho=0 with the same initialization and
draw order. No seed search, parameter/amplitude sweep or post-result tuning.
Record a canonical packet-sequence SHA256 for every case/seed; no actual sensor
or private dataset is read.

## Causal evaluation

Instantiate the frozen default PCA and frequency candidates per trial. Feed
each identical packet in acquisition/receipt order to both. Query at the first
observed source time and at each observed time at least 250 ms after the previous
query. There is no interpolation, resampling, padding or future query input.
Report all-query counts/reasons (including warmup), and separately queries with
source time >=4,000 ms for fully elapsed nominal windows. These are observed
query counts, not continuous-time coverage; cadence/jitter changes query times.
Candidate window lengths remain different (PCA 2s, frequency 4s).

Persist per-trial denominators, returned-axis counts, reasons, selected-frequency
counts and longest available-query run, plus per-family min/median/max seed
availability. For contiguous runs use only adjacent observed queries; unknown
breaks a run. Do not bridge gaps or call query spans continuous tracking.
Persist derived diagnostics only. Both signed-heading and position outputs must
remain null at every query, even on positive periodicity controls. Preserve
unknown/rejected outcomes; JSON must be finite.

Independently verify the exact-sampling identity
sin(2π(Fs-2)n/Fs) = -sin(2π·2n/Fs), within 1e-10 absolute sample error for the
declared durations. Compare selected 2 Hz versus aliased trial availability and
antipodal axes, never choose a heading sign. This assumes ideal point sampling
with no analog anti-aliasing; it does not establish actual phone sensor bandwidth.
Jittered controls test a different sampling condition, not a hardware remedy.

## Interpretation, acceptance and next work

An axis emitted on a no-walking fixture can be a correct acceleration axis.
It is a counterexample only to promoting axis availability into walking/activity
or signed-heading evidence. No real-world false-positive rate, calibrated gait
confidence, human population inference or independent query trials follows.
Overlapping windows and the two methods are correlated. Amplitudes/noise
processes are authored engineering stressors, not fitted device noise models.

Acceptance: the same frozen inputs produce reproducible summaries; packets
contain no activity/heading truth; causal prefix equivalence holds; exact alias
and identical-motion controls are reproduced; default constructors/source hashes
are unchanged; every output keeps signed heading/position unknown. Failures are
reported rather than tuned away. A family passing or failing all gates is a
result, not a reason to alter this declaration. Keep protocol/source/input/output
hashes and exact commands. A later qualifier or gate needs a separately declared
experiment and independent dense reference evidence, not fitting these fixtures.
