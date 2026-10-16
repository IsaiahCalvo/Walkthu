# Frequency axis v1: predeclared experiment protocol

This protocol is committed before implementing/testing the new candidate and
before reading or running any real sensor log in this cycle. It describes an
authored engineering candidate, not a validated gait model or field accuracy.
All constants below are fixed for the first subsequent real-data comparison;
changes require a separately labeled protocol/experiment rather than tuning
against that comparison's outcomes.

## Inputs and output contract

`FrequencyAxisCandidate.accept(event)` and
`estimate(source_ms, source_clock, received_ms)` use the same event contract
and common output keys as `HorizontalAxisCandidate`. Input is already
gravity-removed horizontal world acceleration, SI m/s², in one explicitly
qualified frame/epoch/source clock. Raw device XYZ is unacceptable. Preserve
the provider's qualification tier, including conditional analytic hypotheses;
this filter does not validate an attitude adapter or promote its evidence tier.

The candidate returns an unoriented axis pair separated by pi radians or
unknown, plus quality/clock/frame diagnostics. `walking_heading_rad` and
`position_m` always remain null. Frequency-selective hand motion can produce
the same input as walking; a narrow spectral peak cannot prove locomotion.
The frame remains local/provider world, never automatically floor-plan axes.

## Fixed first-comparison constants

| Parameter | Value | Engineering motivation, not calibration evidence |
| --- | --- | --- |
| Native causal window | 4,000 ms | Several cycles in the selected band while retaining bounded latency |
| Minimum covered native span | 3,800 ms (95%) | No padding or extrapolating a largely empty window |
| Minimum raw samples | 40 | At least approximately 10 Hz across four seconds |
| Maximum median native interval | 100 ms | Minimum nominal cadence above twice the selected upper frequency |
| Maximum any native gap | 150 ms | Reject sparse/missing chunks rather than interpolating them |
| Maximum latest-sample age | 250 ms | Explicit stale-state gate |
| Candidate frequencies | 1.00, 1.25, 1.50, 1.75, 2.00, 2.25, 2.50, 2.75, 3.00 Hz | Deliberate narrow walking-like periodicity hypothesis, not coverage of all walkers or gaits |
| Minimum peak horizontal RMS | 0.10 m/s² | Exclude negligible modeled dynamic energy |
| Minimum peak polarization anisotropy | 0.80 | Retain only a strong linear/elliptical axis |
| Minimum peak fraction of nine-grid spectral power | 0.30 | Avoid returning a winner from a broadly distributed grid without any concentration |

These limits exclude slow/fast/irregular gait and some valid data. Availability
must be reported alongside failures; no blanket support claim is justified.
No physical acceleration ceiling is introduced. Numerical overflow produces
unknown, never infinity/NaN in emitted JSON.

## Exact method

At query time use only already accepted packets with received time no later
than the query receipt, acquisition time no later than the query native time
and the same source clock. End the window at the latest eligible acquisition
time; require its age within 250 ms. Keep the preceding 4,000 ms of eligible
packets. Enforce all count/span/cadence/gap gates before spectral calculation.
Missing/unqualified/invalid samples, nonincreasing native time, backward receipt
time or any source clock/frame/epoch/qualification-tier change invalidate the
active segment and spectral window. No resampling, interpolation, future
samples, zero padding, centered temporal filter or state carried across resets.

Use trapezoidal native-time weights (endpoint half intervals, interior half the
adjacent interval sum). Independently remove a weighted affine trend from X/Y
with time centered at the weighted mean. This removes constant and linear
drift; it does not remove all low-frequency motion or gravity leakage. Apply a
Hann taper over the nominal four-second window. For each fixed frequency,
compute the native-time weighted complex Fourier coefficient, normalized by
`2 / sum(tapered weights)`. Irregular-time quadrature is approximate; it is not
an anti-aliasing guarantee or a replacement for accurate sampling clocks.

Let the complex coefficients be Ax/Ay. Form the real 2×2 polarization matrix
`[[|Ax|², Re(Ax*conj(Ay))], [Re(Ax*conj(Ay)), |Ay|²]]`. Choose the frequency
with the largest trace, breaking exact ties toward lower frequency. Peak RMS
is `sqrt(trace/2)`; peak fraction is that trace divided by the sum of all nine
traces. Anisotropy is `hypot(Sxx-Syy, 2*Sxy)/(Sxx+Syy)`. Apply the fixed energy,
concentration and anisotropy gates. The principal axis is
`0.5*atan2(2*Sxy,Sxx-Syy) modulo pi`; return it and it+pi.

Band restriction does not guarantee a gait fundamental: harmonics, periodic
tool/hand motion and aliased higher frequencies remain possible. Different
gaits can have their stronger longitudinal/sideways components at different
harmonics. Do not select a sign using phone yaw, endpoint truth or future fixes.

## Synthetic checks required before real execution

Single linear axis and reversed sign; elliptic/circular polarization; low
energy; affine drift and a 6 Hz orthogonal contaminant; a 2 Hz stationary hand
shake identical to the nominal walking-like sinusoid; causal prefix and
acquisition/receipt exclusion; sparse/short/stale/gap windows; every
clock/frame/epoch/tier reset; malformed/nonfinite/extreme finite inputs;
snapshot immutability. Exact test results belong in a later implementation
commit. The original PCA and this candidate must receive the same qualified
world samples and query times in the first real comparison.

## Post-implementation verification (added after the declaration commit)

Declaration commit: `9befd94c24835c5b378113682430d260ab847fd6`. No constants or
method above changed after synthetic execution. The fixed implementation is
`FrequencyAxisCandidate()` in `frequency_axis.py`; `configuration()` returns its
declared configuration. Common output keys match the PCA candidate, with added
`peak_frequency_hz`, `peak_grid_fraction`, cadence/coverage diagnostics and
qualification-tier provenance. `rms_mps2` is explicitly labeled peak-frequency
horizontal RMS, which differs from broadband covariance RMS.

Executed with Python standard library only:

```sh
python -m unittest discover -s experiments/carry-heading -p 'test_*.py' -v
git diff --check
```

All **52 tests passed**, including **20 new frequency-candidate tests**. No real
log, reference coordinate, network resource or model was accessed during this
implementation cycle. The parent integration owns the first paired real-data
comparison and its saved output. No app code/dependencies changed here and no
full JavaScript application verification was claimed.

Observed synthetic outcomes include recovery of the known linear axis with
1/2/3 Hz inputs, preservation of both heading signs, rejection of circular
polarization, low energy, broad grid power, missing/unqualified inputs and
inadequate temporal coverage. Affine drift plus an orthogonal 6 Hz contaminant
does not change the declared 2 Hz fixture axis. Native-time jitter is handled
using its actual timestamps. Invalid segments clear the window while retaining
same-clock/frame/epoch native-order watermarks, so old packets cannot restart a
segment; an explicitly new epoch has its own origin. Returned snapshots remain
unchanged after future inputs; historical recomputation after buffer eviction
may become unknown rather than reconstructing nonexistent history.

Two explicit counterexamples remain: 2 Hz stationary hand shaking can produce
exactly the same packets as the nominal walking-like sinusoid, and a synthetic
2 m/s² DC step at two seconds **passes** the fixed gates via in-band leakage.
The latter returns a 1 Hz axis with peak RMS `0.2289718381 m/s²` and peak grid
fraction `0.3068207297`. Neither emits walking heading or position. These are
documented failures of locomotion identification, not a reason to tune gates
after observing the comparison. Periodicity availability is not walking or
position accuracy.
