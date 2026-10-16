# Actual Basalt separates phone rotation from authored travel

The unchanged native Basalt estimator passed all ten frozen ideal carry controls
in one run. Stationary phone yaw/roll produced no travel-direction output;
straight translation retained its travel direction while the phone independently
turned and rolled. This is calibrated synthetic full-estimator evidence, not
pedestrian walking detection, physical carry accuracy or an iPhone deployment.

The negative controls also show why finite supported poses cannot establish valid
sensor frames: deliberately wrong gravity still produced a visually plausible
trajectory. Its known source-physics violation disqualified it separately. An app
cannot reproduce that rejection from unknown device calibration using this oracle.

## Frozen implementation and actual inputs

[The protocol][protocol] was committed as `a740ced` before input generation.
The standalone Python generator/scorer/runner were frozen in `44eeab7`, with
pre-execution corrections through `b33ab4e`. Parent and independent source review
preceded generation;14 authored contract tests passed in1.715s. The reviewer also
independently ran five analytic/calibration tests in0.372s. No thresholds changed
after results; no actual case was rerun.

The actual estimator was the existing compiled original
`basalt::SqrtKeypointVioEstimator<double>`, binary SHA256
`dc95f80ce50e539f76c242123d8353b38e2be1fe07ae1d11fadd36847702ace6`.
It retains the earlier raw-IMU-pop/emission observer and source/build/license
provenance in `experiments/basalt-runtime/authored`. No upstream optimizer,
parameter, generator or earlier result changed. This lane used no compiler,
download, dependency install, new dataset, private trace, phone walk or paid tool.

Each case supplied1,202 IMU samples at200Hz and121 stereo feature queries at20Hz,
with exact integer nanoseconds and camera targets offset2.5ms from the IMU grid.
Inputs use420 fixed surrounding landmarks, noiseless stable feature IDs, original
shipped DS camera models, known gravity and calibrated IMU. Raw measurements
invert upstream `(I+M)raw-bias`, then the actual candidate applies that calibration.
This is not image frontend evidence. Input/truth generation ran in its own process;
the candidate received only event/calibration/config/output paths. Truth was opened
by the scorer after each candidate exited.

All ten native processes exited0. Generation used **13.091s** of180s and candidate
execution **24.006s** of120s; each stayed below20s. External artifacts occupy
16,595,014 bytes, within256MiB. Per-child32MiB file limits and conservative disk
reservations preceded writes. Exact source/input/truth/output/calibration/log
identities and byte counts are retained in [aggregate replay][replay] and
[external artifact identities][artifacts]. Raw features, poses, clocks as rows,
truth vectors, logs and binaries remain external.

RunID `1a310b17-c672-4b56-bae7-c71618fb150e` began with a fresh pending receipt.
It finished execution-complete, controls-passed, state `success`, exit0. The
runner separately represents unmet controls as `controls-failed`/exit2 and
preflight/execution failure as exit1. Tests cover those states. No pending or
older output was interpreted as success.

## Actual outcomes

All cases emitted121 finite states. Source-contract violations, support-count
mismatches, missing queries and native-qualified positions were zero. Mechanical
support is recomputed from actual feature IDs, image spread, latched loss and raw
consumed-clock evidence, rather than accepted from a finite pose or permission.

| Case | Mechanically supported | Known-fixture qualified | Max position error | Max rotation error | Available translation directions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Stationary yaw | 120 | 120 | 2.260mm | 0.0382° | **0** |
| Stationary roll | 120 | 120 | 0.587mm | 0.0249° | **0** |
| Straight, fixed phone | 120 | 120 | 0.039mm | 0.0023° | 83 |
| Straight, phone yaw | 120 | 120 | 4.603mm | 0.0809° | 83 |
| Straight, phone yaw+roll | 120 | 120 | 2.898mm | 0.0774° | 83 |
| Consistent rotated body basis | 120 | 120 | 2.898mm | 0.0774° | 83 |
| Wrong gravity convention | 120 | **0** | 2.958mm diagnostic | 0.0559° diagnostic | 83 diagnostic |
| Wrong body frame | 120 | **0** | 0.492m diagnostic | 27.887° diagnostic | 83 diagnostic |
| Empty visuals | **0** | **0** | unknown | unknown | **0** |
| Lost visuals at query60 | 59 | 59 before loss | 0.181mm before loss | 0.0667° before loss | 22 before loss |

Errors use only a single rigid transform from the first emitted origin at its
exact source target. That origin must pass clock/provenance/revision/capture and
input-support metadata checks; its expected first shared-ID unsupported state is
allowed. Invalid first origins leave all later scoring unknown, never borrow a
later anchor. There is no fitted scale, endpoint, later restart or trajectory fit.
The table rounds conservatively; exact scalars and denominators remain in JSON.
An independent stdlib-only audit recomputed saved authored rows without importing
this scorer or rerunning the estimator:1,761 checks passed, including every IMU
sample's source physics, all61 artifact identities, support/clock gates and
first-origin errors. A separate aggregate/report audit passed13 publication
identities and confirmed the oracle-only negative rejection limits.

Travel direction uses only estimated XY displacement over a trailing500ms window
of mechanically supported states, and stays unknown below.025m displacement.
No phone yaw supplies missing motion. Across the four moving positive cases,
maximum scored direction error was **0.3423°**. The independently yawing phone's
orientation differed from estimated travel by at least30° in60 windows in each
yaw/yaw+roll case. Each positive moving case has111 candidate windows:83 available,
28 unknown and77 scored against sufficiently large truth displacement; six
available windows remain unscored at low truth displacement. Stationary yaw/roll
had111 unknown and zero available directions. These windows describe authored
translation; they do not classify pedestrian activity.

The matching body-basis control rotates body pose, IMU, camera extrinsics and
biases consistently by known Q. Shipped zero scale matrices/isotropic noise are
hard prerequisites; the generator refuses unsupported substitutions. After each
case's first-origin alignment, applying `R_original=R_new*Qᵀ` gives120 matching
supported queries, maximum world-position difference **2.253e-14m**, and maximum
rotation difference1.208e-6°. The initial yaw gauge is explicitly aligned, rather
than counted as a carry error or claimed as real metric calibration.

## Rejected conventions and timing limits

Independent preflight source-physics reconstruction found19.62m/s² wrong-gravity
and7.182m/s² wrong-frame violations, versus maximum1.776e-15 for valid cases.
The wrong-gravity candidate nevertheless retained120 finite mechanically
supported poses with small first-origin-aligned position errors. The wrong-frame
case also retained120 supported poses while accumulating0.492m/27.887° errors.
Both get zero qualified simulation positions because their deliberately invalid
source conventions are known. Their plausible output is preserved; neither
finite support nor a small aligned error is a calibration/freshness certificate.
The oracle uses authored knowledge unavailable to an uncalibrated deployed app.

Empty visuals produced zero supported states. Loss at query60 invalidated all61
subsequent targets and all direction windows at/after loss, even though raw finite
states continued. Raw unsupported and missing denominators remain explicit.

Every consumed IMU watermark was a real input-grid sample **target+2.5ms**;
none was called acquisition at the camera target. Host emission and receipt are
separate steady-clock values. Sensor-to-host mapping, physical up, native build,
native camera capture timing/extrinsics and actual carry accuracy remain unknown;
native-qualified positions stay0. Ideal calibration and exact persistent feature
IDs do not establish a real image frontend, monocamera behavior or building drift.

## Next executable step

Keep these actual-estimator controls as regression inputs for the full VIO WASM
port and actual image frontend, comparing the same current feature identities,
raw source clocks and consumed watermarks. A device provider still needs measured
camera intrinsics, camera/IMU extrinsics and acquisition synchronization before
these ideal results can justify metric outputs. The immediate implementation
task is to feed actual frontend observations through that backend boundary while
retaining unknown calibration/time states and translation-only direction logic;
no additional owner walk is needed for that plumbing or public replay work.

[protocol]: ../../experiments/basalt-carry-controls/protocol.md
[replay]: ../../experiments/basalt-carry-controls/results/replay.json
[artifacts]: ../../experiments/basalt-carry-controls/results/external-artifact-identities.json
