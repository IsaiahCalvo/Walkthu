# Online calibration during an ordinary walkthrough

There is an actual free open-source route worth testing: **OpenVINS optimizes
camera intrinsics, camera-to-IMU extrinsics and a camera/IMU time offset online**.
It can use natural feature tracks while someone moves, without first surveying
the building or recognizing floor-plan walls. The inspected implementation starts
from supplied camera models and numerical priors. It does not establish recovery
from missing acquisition timestamps, an unknown image transform, arbitrary FOV,
or motion that cannot constrain the requested parameters.

This is a source qualification and a predeclared next experiment, not a successful
self-calibration replay. No benchmark sensor/pose rows or benchmark result tables
were opened, and no estimator was compiled or run in this lane. The existing
reports already identified these projects and their licenses; the new findings
below trace the actual parameter path, quantify its default priors, and identify
a startup calibration state-retention limitation.

## Exact source and licensing

| Source | Inspected revision | Rights and useful role |
| --- | --- | --- |
| [OpenVINS](https://github.com/rpng/open_vins/tree/69488123ed9362dd44b6f28e7f4680abbff1442b) | `69488123ed9362dd44b6f28e7f4680abbff1442b` | GPLv3 root LICENSE; inspected implementation headers specify GPL version 3 or later. Actual online filter calibration reference and possible separately audited replay. It cannot silently become BSD/MIT Walkthu source. |
| [VINS-Mono](https://github.com/HKUST-Aerial-Robotics/VINS-Mono/tree/90dabb5ec79946ae42fd2e1e91d4e69aabe1e25d) | `90dabb5ec79946ae42fd2e1e91d4e69aabe1e25d` | GPLv3 LICENCE. Actual extrinsic initialization/refinement and temporal calibration alternative; not an inspected online intrinsics solution. |
| [Basalt](https://github.com/VladyslavUsenko/basalt/tree/0f3b2b52c807f70ff4e2973ce253c73329eea7bc) | `0f3b2b52c807f70ff4e2973ce253c73329eea7bc` | BSD-3-Clause source; dependency notices remain separate. Current Walkthu native/WASM work accepts supplied calibration; the separate calibration application is not an automatic online replacement. |

No license fee is implied by GPL. Adopting or distributing GPL implementation is
a copyleft integration choice requiring an explicit compatibility review. A
separate executable is not automatically exempt, nor does a source investigation
relicense its algorithms. This lane vendors no upstream implementation, adds no
app dependency and makes no distribution decision. All downloaded upstream text
and license files remain in an external cache. The committed original checker
uses short source-pattern assertions, with pinned URLs and hashes.

The [machine-readable pins](../../experiments/online-calibration-source/source-pins.json)
cover 37 files, **651,015 bytes** of primary source/configuration/license text.
Files are individually capped at 1 MB and the reproducible query at 2 MB total.
OpenVINS and Basalt reuse the revisions already identified in
`free-browser-vio-next.md`; the Basalt source text also matched the existing cache
byte for byte. No new model, sensor archive or customer material was acquired.

## OpenVINS: real online parameter updates, supplied priors

All links below refer to that exact OpenVINS revision:

- [`StateOptions.h:47–59,115–119`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/StateOptions.h#L47)
  maps YAML `calib_cam_extrinsics`, `calib_cam_intrinsics`, and
  `calib_cam_timeoffset` to `do_calib_camera_pose`,
  `do_calib_camera_intrinsics`, and `do_calib_camera_timeoffset`. These are real
  switches, not UI or documentation-only options.
- [`State.cpp:97–130`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/State.cpp#L97)
  allocates the one-dimensional time offset, a six-dimensional extrinsic pose and
  eight intrinsics parameters per camera, and includes enabled variables in the
  active filter state. Intrinsics are `fx,fy,cx,cy,d1,d2,d3,d4`.
- [`VioManager.cpp:84–97`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/core/VioManager.cpp#L84)
  initializes those states from `params.calib_camimu_dt`,
  `params.camera_intrinsics` and `params.camera_extrinsics`. Online optimization
  does not make these initial numerical/model inputs optional.
- [`UpdaterHelper.cpp:207–222,404–419`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/update/UpdaterHelper.cpp#L207)
  includes enabled extrinsic/intrinsic blocks in the measurement Jacobian; the
  intrinsic block uses `dz_dzeta` from the actual camera model.
- [`StateHelper.cpp:184–196`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/StateHelper.cpp#L184)
  updates active variables with the EKF delta and copies the optimized intrinsic
  state back into the camera objects. Thus ordinary online K refinement is real,
  including model updates used by subsequent frames.

The hard-coded prior standard deviations in
[`State.cpp:149–164`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/State.cpp#L149)
are **1 pixel** for `fx,fy,cx,cy`; **0.005** for distortion;
**0.005 rad** for extrinsic rotation; **0.015 m** for translation;
and **0.01 s** for time offset. They describe refinement around an initial value,
not a validated broad-FOV bootstrap. Using only the checked-in public camera
metadata, the predeclared focal guesses at ratios 0.25, 0.5 and 1.0 of image width
are approximately **63, 65 and 321 one-pixel prior standard deviations** from the
config's camera0 focal length. That predicts a difficult test; it is not an
executed convergence/failure result. Do not widen priors after seeing outcomes.

[`VioManagerOptions.h:234–279`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/core/VioManagerOptions.h#L234)
requires lens model, four intrinsics, four distortion coefficients, image
resolution and the camera/IMU transform. It selects equidistant or radtan, rather
than inferring an arbitrary lens family. The TUM-VI config enables all three
camera calibration switches, supplies an equidistant model and actual parameters,
and disables dynamic initialization. Downsampling explicitly scales the first
four intrinsics; it does not infer an unknown crop, normalized texture mapping or
camera preview transformation. `CamBase.h:56–81` copies the eight parameters into
the camera representation; this setter checks vector size, not a complete
physical-calibration validity certificate.

### Startup refinement is a different code path

[`DynamicInitializer.cpp:753–825`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_init/src/dynamic/DynamicInitializer.cpp#L753)
can add supplied extrinsic/intrinsic blocks to a Ceres initialization problem and
make them variable with `init_dyn_mle_opt_calib`. However,
[`lines969–976`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_init/src/dynamic/DynamicInitializer.cpp#L969)
leave writing optimized calibration back to the persistent calibration states as
**TODO**. Do not advertise this flag as a verified retained startup
self-calibration implementation at this pin. That limitation does not erase the
ordinary online EKF update/copy-back path described above.

Dynamic initialization rejects inadequate frame coverage, insufficient integrated
rotation (`init_dyn_min_deg`), a rank failure, nonconverged Ceres termination and
failed covariance recovery; see lines158–192,413–417,902–905 and1012–1016. The
TUM-VI config disables this path; its configured 10-degree threshold is not a
general proof of online calibration observability. The source's
[`calibration guidance:117–121`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/docs/gs-calibration.dox#L117)
states that spatial/temporal calibration needs translation and two degrees of
orientation change, with as much orientation variation as practical. This is the
authors' stated excitation requirement, not an independently reproduced theorem
or proof that ordinary phone carry will satisfy it. Their guidance still prefers
accurate offline intrinsics; online refinement is not documented as a substitute
for every unknown camera parameter.

## Clocks and transforms cannot be guessed from the optimization flag

The OpenVINS source relation is **`t_imu = t_cam + calib_dt`**, in seconds.
[`Propagator.cpp:54–69`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/Propagator.cpp#L54)
uses the previous offset at the old state and the current offset at the new image.
[`StateHelper.cpp:604–614`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/state/StateHelper.cpp#L604)
introduces time-offset sensitivity through angular velocity and velocity in clone
augmentation. That is a relative offset model, not discovery of missing exposure
acquisition times, a host receipt-clock mapping or a clock-rate drift model.

IMU selection interpolates bracketing measurements, including a later sample
(`Propagator.cpp:315–341`). A future replay must instrument the last actual raw
IMU used, preserve receipt separately and report delayed causality. A timestamp
assigned to an interpolated target is not evidence that no later sample was used.
The API uses floating seconds. Preserve original integer source nanoseconds and
frame/epoch in the wrapper; subtract one declared integer epoch before conversion
to relative seconds, rather than converting a large Unix nanosecond value to
`double` first. Do not claim unknown native-camera acquisition became qualified
because a constant offset converged.

Input YAML can contain `T_cam_imu` or its inverse `T_imu_cam`.
[`opencv_yaml_parse.h:492–534`](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_core/src/utils/opencv_yaml_parse.h#L492)
explicitly inverts the alternative spelling. `VioManagerOptions.h:263–269` then
constructs the internal `q_ItoC,p_IinC`. Keep that direction explicit when adapting
Basalt's `T_IMU_camera` or a device provider; similar names are not interchangeable.
Keep source raw-clock/frame provenance, unknowns and initialization/loss statuses
outside the optimizer. A finite pose, small covariance or accepted feature update
alone is not a metric or physical calibration certificate.

## Alternatives and the existing Basalt path

[VINS-Mono's source README:122–134](https://github.com/HKUST-Aerial-Robotics/VINS-Mono/blob/90dabb5ec79946ae42fd2e1e91d4e69aabe1e25d/README.md#L122)
explicitly requires camera calibration, while `estimate_extrinsic:2` can initialize
camera/IMU rotation through initial device rotation. `parameters.cpp:79–85`
starts that mode at identity rotation/zero translation;
`initial_ex_rotation.cpp:58–65` requires sufficient frames and a singular-value
threshold before accepting its rotation. `estimator.cpp:140–155` uses the result
before proceeding with refinement. This is more than merely optimizing a known
rotation, but it is not unknown-K recovery. `estimate_td:1` uses image feature
velocity in time-offset residuals (`estimator.cpp:740–746`); rolling shutter still
needs a supplied readout time. Both the root license and dependency obligations
must be retained if its GPL implementation is used.

The existing BSD Basalt estimator copies supplied calibration in
[`sqrt_keypoint_vio.cpp:61–74`](https://github.com/VladyslavUsenko/basalt/blob/0f3b2b52c807f70ff4e2973ce253c73329eea7bc/src/vi_estimator/sqrt_keypoint_vio.cpp#L61),
uses it for IMU calibration and feature geometry, and leaves applying camera time
offset commented at line183. The inspected live VIO path does not offer the
OpenVINS online-K state switches. Basalt's separate
[`cam_imu_calib.cpp:269–291`](https://github.com/VladyslavUsenko/basalt/blob/0f3b2b52c807f70ff4e2973ce253c73329eea7bc/src/calibration/cam_imu_calib.cpp#L269)
uses calibration corners and rejects missing intrinsics with “Calibrate camera
using basalt_calibrate first!”. It is not a no-target online walkthrough feature.
Adding original permissively licensed online-calibration states to the present
Basalt integration would be new estimator work; it should not be claimed from its
calibration application's existence. A building survey remains unnecessary for
these algorithms, but usable source calibration must still come from somewhere.

## Concrete next executable experiment

The [hypothesis](../../experiments/online-calibration-source/follow-up-hypothesis.md)
was committed as `8dc8c59` before opening benchmark rows or benchmark outcomes in
this lane. It fixes three focal-ratio guesses `{0.25,0.5,1.0}`, centered principal
point, zero distortion and the correct supplied lens model. It separates an
intrinsics-only trial from a later extrinsic/time-offset trial. A guessed focal
ratio is not a measured FOV when lens model, distortion and image crop are unknown.

The next bounded implementation is a **standalone GPL-aware native OpenVINS
replay, with no app import/distribution yet**, reusing the existing verified TUM-VI
room1 512_16 archive and its CC BY4 rights/notice audit. No extra walk, calibration
board, building survey, download of another sensor dataset or payment is needed.
Proceed in two explicit stages:

1. Build the pinned ROS-free library and a minimal serial driver using the actual
   `VioManager::feed_measurement_imu(ImuData)` and
   `feed_measurement_camera(CameraData)` APIs (`VioManager.h:75–81`). The upstream
   CMake path is `cmake -S source/ov_msckf -B build -DENABLE_ROS=OFF
   -DENABLE_ARUCO_TAGS=OFF -DCMAKE_BUILD_TYPE=Release`, then
   `cmake --build build --target ov_msckf_lib -j1`. These exact configure/target
   names are source-checked, **not executed** here. Audit/reuse Eigen/OpenCV/Boost/
   Ceres and other notices first; missing dependencies are an explicit build-stage
   result. Predeclare a serial 900-second build cap and bounded dependency transfer
   before doing that work. Add raw consumption/emission instrumentation without
   changing estimation math, and authored invalid-clock/calibration/empty-image
   guards before opening benchmark sensors. No GT loader belongs in the driver.
2. Freeze a six-run protocol: three fixed seeds, calibration frozen versus normal
   online intrinsics enabled; camera0 only, original 512x512/time/pixel semantics.
   Disable camera-pose/time-offset refinement for this first ablation and disclose
   exact publisher extrinsics/time semantics. Keep default intrinsic priors,
   dynamic initialization disabled and all other options fixed. Use first601
   camera queries: first401 as a fixed warm-up/refinement prefix, final200 as
   scoring. The suffix is held out from reference-based seed/threshold selection;
   normal causal camera/IMU updates, including online calibration, continue there.
   It is not a sensor-withheld or frozen-parameter generalization test. No restart
   or seed selection is allowed. Hash the existing archive/subset/config before
   running. Bound six candidates to600 seconds total
   and no raw artifacts in Git. Preserve every source query, initialization/loss,
   feature support, source/consumed/host clock, emitted revision, calibration state
   and missing output. Open reference pose only after all candidates exit. Use
   first-emitted-origin alignment only, no per-seed scale or trajectory fit.

Before sensor access, that executable protocol must also fix an availability
criterion, focal/principal/distortion recovery tolerances against publisher
calibration, initialization time, suffix pose metrics and seed-independent loss
rules. Do not infer calibration success from pose error alone. The declaration is
not authority to tune priors to fit results: if all broad guesses fail with the
source's narrow priors, retain that negative result. A separately declared
wide-prior/original estimator extension would be a new comparison, not a corrected
claim that the existing default solves calibration-free operation.

Even success would qualify only this known-model, correctly timed and calibrated
source experiment. Extrinsics/time-offset perturbations are a later fixed trial;
arbitrary carry, unknown sensor frames, native Go camera exposure timing/crop,
rolling shutter and real device calibration remain unqualified. Product behavior
can keep manual fixes and other signals available while camera calibration is
unknown; it need not require a separate building walk or silently fabricate pose.

A later prefix-only calibration generalization trial would need an audited state
freeze operation. Merely flipping `do_calib_camera_intrinsics` after initialization
does not remove the existing variable or its filter cross-covariances; the generic
EKF update still updates active variables. Do not quietly treat that flag flip as
a proven parameter freeze. That would be new implementation, separate from the
unchanged-source continuous-online comparison above.

## Actual executed source checks and evidence

```sh
python experiments/online-calibration-source/check_sources.py \
  --cache /workspace/scratch/online-calibration-sources \
  --output experiments/online-calibration-source/source-check-results.json
```

Result: **37 file identities verified; 32 source-path assertions passed; five
broken-plumbing mutations rejected**. The original standard-library checker follows
YAML→option→state→measurement Jacobian→state/model update strings, plus time/frame
and failure guards. Mutations remove state registration, prior loading, intrinsic
Jacobian, camera-model copy-back or time shifting. This is executable source-text
checking, not C++ execution or a mathematical reachability/observability proof.
No full application gate is applicable to this source-only lane; the parent owns
current app builds/browser tests.

SHA-256 identities:

- Hypothesis: `9c290b88180dbaf42c3227eb9e59dcacd88eaae7527c85d70546e3266477d342`.
- Source pins: `b6fd70ba278cf3d58f807d01b3a7fce0d6af57fdd47ec27e1da02dcd58206ce2`.
- Original checker: `48aa7449fdcd05748e0bbfb2d7b62bd2d7d5b5b01829e5a0619f574be2bd4ea7`.
- Results: `a22596ede922d58848738137027b2f2b977635e2ddc7446fefce8d6a6b783ea1`.

Full per-file primary URLs/byte counts/hashes and separate license notices are in
`source-pins.json`. Three guessed live documentation URLs (`ref_calib.html`,
`ref_init.html`, `ref_state.html`) returned404 and were not treated as evidence;
the cited calibration guidance is the successful hash-pinned upstream Doxygen
source. Anonymous free GitHub text/API requests only; no billed research tool,
account, vendor outreach or private data access.
