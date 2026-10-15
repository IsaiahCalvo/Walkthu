# Causal magnetic revisit candidates

This standard-library experiment learns **sequence candidates** during the
actual walkthrough. It does not estimate position, decide the floor, recognize
a room on first entry, or apply a correction. It accepts no reference labels,
coordinates, plan pages, user fixes or future observations. A candidate is
provisional evidence for later investigation, never a loop closure to apply.

Run the isolated deterministic checks with Python 3.10+:

```sh
python -m unittest discover -s experiments/magnetic-revisit -p test_detector.py -v
```

## Interface

Import `detector.py` using its directory on the module path:

```python
from detector import MagneticRevisitDetector, MagneticSample, Provenance

detector = MagneticRevisitDetector()
provenance = Provenance(
    device_id="recording-device", sensor_id="calibrated-magnetometer",
    calibration_id="recording-calibration-epoch", frame_id="device-axes",
    clock_id="receipt-clock-session",
)
decision = detector.ingest(MagneticSample(
    t_s=12.5, sample_id="event-250", provenance=provenance,
    vector_ut=(21.0, -7.0, 40.0), raw_timestamp="123456789 native ns",
))
```

Supply exactly one of `vector_ut=(x,y,z)` or `magnitude_ut=value`. Values must
be finite, magnitude nonnegative, normalized time strictly increasing seconds,
and provenance explicit with calibrated `uT` units. Vectors become Euclidean
magnitudes, invariant to ideal orthogonal rotations of device axes. This does
**not** make the underlying sensor insensitive to calibration, carry height,
nearby equipment, phone cases or magnetic interference.

`t_s` is the caller's causal timeline, not an assumed conversion from native
time. `raw_timestamp` is retained unchanged as a finite number or string.
For public records with both receipt and native times, a caller can use ordered
receipt seconds and retain native seconds separately; it must document that
choice. Calibration identifiers are caller assertions. If the source does not
expose recalibration events, a recording-scoped identifier is an explicit
stability assumption, not proof calibration stayed constant. Update identifiers
when a change is known. Different device, sensor, calibration, axis convention
or clock identifiers never match. Uncalibrated/raw input is rejected.

Each `Detection` has `status`, `reason`, `current` (`current_window` alias),
`candidates`, and `matching_visit_groups`. `current` is populated on an emitted
window decision, including `no_match`, `low_information` and `ambiguous`;
it is absent for `warming_up`, `rate_limited` and invalid samples. An arithmetic
overflow found only after window construction also reports that current window.
Do not count each high-frequency sample as a separate matching attempt.

A candidate exposes:

- `old` and `current` windows, each with `window_id`, `start_s`, `end_s`,
  `provenance`, `samples` and `magnitudes_ut`;
- each sample's `sample_id`, normalized `t_s` and original `raw_timestamp`;
- `rmse_ut`, the absolute magnitude-sequence root mean square error;
- `score = 1 / (1 + rmse_ut / max_rmse_ut)`, an uncalibrated compatibility
  score, **not a probability or a position-confidence estimate**.

Window IDs are local to one detector instance. A consumer must include the
recording/session identifier when combining runs. Neither old nor current
window names a place on a map. Caller-owned vector lists are copied into
immutable tuples before history retention.

## Frozen baseline policy

These defaults were chosen before evaluating public recordings; the detector
tests use smaller windows for controlled boundary cases. Do not tune against
withheld position/floor labels and then report those same labels as validation.

| Parameter | Default |
| --- | --- |
| Causal downsample interval | 0.5 s |
| Window length | 16 retained samples, nominal span 7.5 s |
| Window stride | 4 retained samples, nominal 2 s |
| Maximum input/retained gap | 1.5 s |
| Minimum old end → current start separation | 30 s, inclusive |
| Minimum population standard deviation | 1.0 uT, inclusive |
| Minimum magnitude span | 3.0 uT, inclusive |
| Maximum sequence RMSE | 1.5 uT, inclusive |
| Retained informative windows | 1024, FIFO |

The first sample at or after the cadence boundary is kept; no future sample
interpolation, time warping, reversal search or synthetic resampling occurs.
Input jitter means retained times need not be exactly regular. A gap, invalid
sample, duplicate/out-of-order time or provenance change breaks the active
window. Existing history remains available only with matching provenance.
Very slow cadence and changed walking speed can miss a real revisit; this
baseline deliberately makes no speed-invariance claim.

Every informative window queries only previously observed windows; current
enrollment occurs after the query. An old window is eligible only if its **end**
is at least 30 seconds before the current **start**, preventing overlap/self
matches. Adjacent matching old windows with overlapping temporal intervals are
one prior visit group. Matches from multiple separated groups are `ambiguous`,
with no returned candidate. A later third visit can therefore be withheld even
if all visits were to the same true place: conservative abstention is deliberate.

1024 informative windows cover about 34 minutes at ideal cadence, though gaps,
low-information segments and provenance changes affect coverage. Eviction can
forget real revisits. Total retained index is bounded by configuration; the
matching scan is linear in retained windows times window samples. No persistent
database or cloud endpoint is involved. Raw inputs and derived window objects
may be sensitive; do not commit real traces or coordinates.

## Failure boundaries and next qualification

Constant or weakly varying corridors abstain and are never enrolled. Large
absolute offsets do not disappear through normalization, and known calibration
changes cannot cross-match. Two **different informative places** can still
produce the same magnitude sequence; the explicit hard-negative test preserves
that false candidate. Magnitude loses direction information. Repeated patterns,
unknown recalibration and interference can defeat the fixed thresholds.

These tests establish causal mechanics and known failure handling, not magnetic
uniqueness, recall, indoor accuracy or calibrated false-positive probability.
Independent Wi-Fi/BLE/context evidence may help reject candidates later, but
correlated evidence also aliases; it cannot guarantee uniqueness. No radio
corroboration, positioning correction or floor gate is implemented here.

Next, evaluate emitted decisions on checksummed public recordings without
passing future reference labels into the detector. Keep unscorable candidates
separate when sparse references do not label both window endpoints; count
ambiguous and low-information decisions, first visits, time availability,
provenance assumptions and false candidates. Do not fabricate dense truth by
interpolating through unknown movement. A candidate with no labels is unknown,
not a success or a false positive by default.
