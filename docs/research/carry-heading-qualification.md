# Carry ambiguity and a causal horizontal-axis candidate

Executed October 15, 2026 in a cloud Python environment. This bounded addition
implements the next carry/heading item from the foundation backlog. It uses no
new owner walk, network/source download, paid tool, model, customer plan or native
build. All new inputs are authored mathematical fixtures. Existing source audits
motivate the required contracts; no additional device has been physically tested.

## Concrete code and observed results

[`experiments/carry-heading`](../../experiments/carry-heading/README.md) now has
three executable carry-policy comparisons, a causal horizontal covariance/PCA
axis candidate, 32 tests and deterministic
[`results.json`](../../experiments/carry-heading/results.json).

The carry runner uses 12 fixtures, including phone handling during straight
walking, an actual turn, stationary note taking, one position pin without a
heading, missing orientation, absent magnetics, frame/epoch/clock changes,
orientation gaps, capture gaps and tracking pause/resume. The six axis fixtures
include a known phone rotation, a changed world-motion axis, zero energy,
isotropic motion and non-walking hand motion with a strong axis.

| Executed input | Actual result | Meaning and limit |
| --- | --- | --- |
| Person walks five exact synthetic metres straight while phone yaw changes 90° | Naive yaw and explicitly assumed rigid carry each end **7.071068 m** from the endpoint | Known initial plan heading does not rescue a false body/device coupling. This is a mathematical counterexample, not a measured walk error. |
| Person turns 90° with a rigidly carried phone | Same yaw/step packets; rigid hypothesis endpoint error approximately **0 m** | The two fixtures have byte-identical selected sensor inputs and different evaluator truths. Those selected inputs cannot identify which happened. This does not prove that full raw IMU, VIO, radio or other evidence can never distinguish them. |
| Default conservative policy on either moving fixture | `position_m=null`, `heading_state=unknown`, last explicit fix retained; exact-fixture reachability radius 5 m | It abstains rather than treating device orientation as walking direction. Abstention is not improved positional accuracy. The radius relies on exact supplied distance and a complete fixture event stream. |
| Position pin only, despite available orientation | Conditional rigid variant also leaves moving position unknown | One coordinate does not establish world-to-plan rotation or a body/device relationship. A magnetic heading alone is not walking direction. |
| Confirmed stationary phone handling | Position remains at the fix; previous rigid-carry binding is invalidated | Stationarity is an explicit synthetic confirmation. Resume does not silently re-establish carry calibration. |
| Frame/clock/epoch change or orientation gap | Conditional path becomes unknown; no synthetic turn applied | Reference resets and missing orientation must not look like a person turning. |
| Capture gap or pause/resume | Position and finite reachability radius become unknown | A pause button does not prove the person stood still. No speed bound or missed-motion distance is supplied. |
| Causal PCA with a perfect fixture attitude, same world acceleration and phone rotated 90° | Returns the same pair **[0°, 180°]** before/after rotation | Rotating acceleration into a qualified common frame can remove this idealized carry rotation. The fixture supplies a perfect transform, not a tested real adapter. |
| PCA when the world acceleration axis rotates 90° | Pair becomes **[90°, 270°]** | It detects a changed acceleration axis under ideal conditions. It still does not choose forward versus reverse or emit a walking heading. |
| Stationary / isotropic acceleration | Unknown, respectively `insufficient_dynamic_energy` / `no_dominant_horizontal_axis` | Numerical quality gates execute. Their threshold values are not calibrated reliability. |
| Non-walking hand shaking along one axis | Same PCA output as the ideal longitudinal walking-like input | A high anisotropy score cannot prove locomotion, let alone identify the walked hallway. |

The PCA candidate is a closed-form eigenvector of centered 2×2 horizontal
acceleration covariance. It uses a two-second past-only window, retains both
180° alternatives and reports centered RMS, anisotropy, sample count and failure
reason. It rejects unqualified/gravity-included inputs, stale windows, duplicate
or out-of-order observations and mixing reference frames. The orientation and
PCA paths both keep source clock/frame/epoch and received/acquired time distinct.
Thresholds and the exact synthetic clocks are documented in the experiment
README. No retrospective sign selection, endpoint fitting, label leakage or
trajectory smoothing occurs. PCA outputs are deliberately **not** passed into
the position policy as a signed heading.

## Verification performed

From the isolated worktree based on foundation commit
`1a92268f74eb29002aedcad37f8b2d5dd71a3cbf`:

```sh
python -m unittest discover -s experiments/carry-heading -p 'test_*.py' -v
python experiments/carry-heading/run.py --output experiments/carry-heading/results.json
git diff --check
```

The 32 tests passed and the runner exited 0. Tests cover the indistinguishable
selected-input pair, evaluator truth isolation, forward-only correction/history,
antipodal PCA ambiguity, hand-motion false positives, phone rotation under a
qualified transform, absence/low-energy/isotropy, stale/future observations,
frame/epoch/clock changes, gaps and exact deterministic results. Results retain
SHA-256 hashes of each carry fixture's estimator event stream. No raw recording,
coordinates belonging to a real person, or published dataset was used here.

A follow-up regression reproduces finite acceleration values whose derived
means, squared moments or sums overflow floating-point representation. These
windows now return unknown with `numeric_overflow`, without emitting nonfinite
JSON or inventing a physical sensor ceiling. Constructor checks reject invalid
numeric thresholds. The original 18 fixture results remain unchanged.

No application code or dependencies changed. Monorepo `node_modules` is absent
in this isolated worktree; the standalone standard-library Python gates above
were executed, not the full JavaScript application verification. Integration
verification belongs to the parent feature branch.

## Primary contracts and remaining ambiguity

These existing reviewed primary sources constrain implementation, not the
numerical fixture outcomes:

- Apple's [CMDeviceMotion.attitude](https://developer.apple.com/documentation/coremotion/cmdevicemotion/attitude)
  exposes device attitude; [userAcceleration](https://developer.apple.com/documentation/coremotion/cmdevicemotion/useracceleration)
  and [gravity](https://developer.apple.com/documentation/coremotion/cmdevicemotion/gravity)
  are distinct fields. Device attitude does not label the pedestrian's forward
  direction. A real provider still needs a verified reference frame, component
  order, gravity sign and source-clock mapping.
- Android's [SensorEvent](https://developer.android.com/reference/android/hardware/SensorEvent)
  defines device-coordinate measurements and native timestamps. Unit conversion
  alone cannot make raw acceleration a gravity-free world vector. Rotation
  vectors/reference choices require their documented transforms and epoch.
- Original MIT IndoorFusionNav
  [`pdr.py`](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/location/pdr.py)
  uses device yaw for heading; the existing
  [executed upstream report](runnable-indoor-engines.md) already demonstrates
  its carry sensitivity. This lane does not silently substitute its output for
  person heading.
- [ARCore Pose](https://developers.google.com/ar/reference/java/com/google/ar/core/Pose)
  documents local frames that can adjust; an AR coordinate is not inherently a
  registered floor-plan coordinate. Optional VIO may provide displacement cues
  that this yaw/step counterexample does not contain.
- The [device API contract](device-api-contract.md) and existing Fusion replay
  retain the unresolved real Apple acceleration sign/frame hypothesis. An
  attractively shaped PCA axis is not evidence that that hypothesis is correct.

## Next executable real-data task

Add a **separate causal adapter** from the existing public IPIN recording's
documented attitude/gravity channels into this axis candidate. First inspect
the included format specification for quaternion order, device/world axes,
gravity inclusion and source-clock origin. Verify a world-acceleration
construction with analytic known-axis/tilt fixtures. If the available channels
cannot establish that construction, keep the provider unavailable instead of
feeding raw device XYZ or selecting a sign by reference endpoints.

Once that adapter is qualified under an explicit documented frame assumption,
run both long checksummed public logs, retaining unknown/time coverage,
anisotropy, axis stability and change timing. Preserve both heading signs and
any arbitrary world-to-plan yaw. Use later sparse reference positions only in a
separate scorer, with no causal interpolation through future labels. A
displacement between sparse fixes is a segment chord, not per-step instantaneous
heading on a potentially turning route. Report it only on separately justified
straight segments; never claim every sparse chord is walking truth.

In parallel, an optional VIO displacement-provider candidate can supply a
different cue, subject to its frame/reset and floor-plan registration contracts.
No source is excluded. Neither PCA nor VIO requires shipping a paid SDK, but
stock Expo Go support and physical cross-device qualification remain separate
constraints. No new walk is needed for this next cloud replay task.
