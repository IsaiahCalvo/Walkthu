# Gyroscope-seeded LK feasibility — source only

Initial proposal58a1771. Implementation is now authored in this namespace; see
protocol.md for its exact source/API and UNRUN checks. Canonical code is untouched.

A calibrated causal rotation seed is feasible as a new optional experiment.
It is not an existing JSfeat option: merely pre-filling the current point array
would do nothing. No current tracker, plan, app, asset or estimator is changed.
No authored controls or numerical/public replay has run for this proposal.

The completed16-cell/1220-query iteration experiment (0ebe4f0) establishes the
next observed boundary: both16-attempt variants lose at source158, with17/44 and
27/60 FB-retained tracks; the optimizer converges but current support becomes0.
This is evidence to test a better LK starting location, not proof that rotation
caused the loss or that gyroscope seeding will fix it. Translation, occlusion,
blur, patch appearance change and calibration uncertainty remain alternatives.

## Actual API and smallest source adaptation

visual-features/vendor/jsfeat-selected.cjs1846 accepts prev_pyr,curr_pyr,
prev_xy,curr_xy,count,window,iterations,status,epsilon,eigen_threshold. There is
no initial-flow flag/parameter. At1919–1922 the highest pyramid level sets
next_x=prev_x,next_y=prev_y and overwrites curr_xy. Lower levels double the
previous level's solution. Therefore caller curr_xy values cannot seed this API.
The current tracker120/121 calls it forward and backward, then applies the
unchanged1px FB error, border, count and.5 retained-ratio conditions.

Smallest prospective implementation under NEW namespace:

- Preserve a byte-pinned licensed copy/extraction of only the LK factory, with
  explicit cv parameter and optional initial_xy parameter. In the existing
  coarsest-level branch only, use initial_xy[i]*level_scale when provided,
  otherwise execute the exact original statements. Preserve every derivative,
  interpolation, eigenvalue, iteration, stopping, status and cache-return line.
  Keep JSfeat MIT and OpenCV-LK notice. No runtime eval/source string rewriting,
  global cv monkey-patch or canonical vendor edits.
- A mechanically diffed experimental tracker uses this local function. Forward
  seeds come from actual gyroscope rotation; backward starts at original from
  coordinates (a valid expected inverse match). Current points/tracks/IDs are
  still actual LK outputs, never the seed. Preserve both statuses and1px FB,
  .5/min8 frontend and all30/30/.05 +8landmark/3transition provider gates.
- The public comparison should initially isolate seeding on canonical baseline
  with explicit config15, not combine O3/resolution/quota factors. Never pretend
  an initial guess is an observation, visual support, camera pose or heading.
  Product remains default-OFF pending separate actual integration/qualification.

## Coordinate and projection derivation

Basalt headers/calibration/calibration.hpp99–104 explicitly define T_i_c as
camera→IMU (p_i=T_i_c p_c). serialization/headers_serialization.h277 serializes
this same field as T_imu_cam. No inverse guess is needed. imu/preintegration.h
89–96 evolves world-from-IMU as R_w_i(next)=R_w_i(previous)*Exp(dt*gyro).
Let D be the chronological right product of these incremental rotations from
previous image time to current image time. Ignoring translation only for an
initial guess, a stationary world ray is mapped camera0→camera1 by

    R_c1_c0 = R_i_c^T * D^T * R_i_c
    seed_pixel1 = DS.project(R_c1_c0 * DS.unproject(pixel0))

This uses relative camera rotation, not walking direction. The transpose on D
is necessary: a camera turning right moves a stationary ray left in its image.
Extrinsic translation cannot predict pixel translation without depth and is
not invented. Projection failure/out-of-domain or nonfinite ray yields an
explicit unavailable seed; never clamp a bad projection into a good feature.

The existing public model is DoubleSphere, not pinhole. Reuse its exact
project127–175/unproject266–309 formulas and domain checks (including alpha>
.5 radial validity, finite roots and nonzero denominator), retaining Basalt's
BSD3 notice if adapted. Anisotropic320x240 pixel-center K conversion must match
actual imagery exactly; xi/alpha stay unchanged. Do not substitute K*R*K^-1
for the double-sphere model. Runtime phone K, lens matching, gyro→camera
extrinsic and acquisition-clock mapping remain unknown where not provided.

## Causal clock/bias boundary to freeze before code/data experiment

Use exact signed-int64-valid nonnegative nanosecond strings, original rad/s
vectors, stable clock/epoch/frame/transform/calibration identities and ordered
samples. At most80 seed points and a bounded retained IMU window; no unbounded
per-frame history. Unknown/malformed/gapped clock or frame/calibration changes
retire seed continuity. No native→host timing offset is guessed.

Prospective first protocol: causal zero-order hold of each actual sample at or
before its integration interval, clipped to the exact previous/current image
endpoints. Require a prior sample at/before the previous endpoint; integrate
only sample timestamps<=current target, with bounded sample gaps/held-tail10ms.
The backend's existing actual first-later row remains raw ingestion/lookahead,
but MUST NOT provide the current frontend's held angular rate or an interpolated
future value. It can later become an already-known sample for the next image.
Never extrapolate a missing endpoint indefinitely. Use integer differences
before conversion to seconds, not binary64 absolute19-digit timestamps.

The public exported vectors are already author-corrected; current replay sets
calibration affine biases to identity for precisely this reason. Do not apply
those author affine parameters a second time. A remaining dynamic gyro bias is
not measured by this frontend. A first experiment may declare the same zero
residual-bias prior explicitly (or use a causally available past estimator bias
only after an actual ABI supplies it); neither becomes physical calibration.
Do not estimate bias from future GT, static-looking images or assumed heading.
No accelerometer gravity/world-up assumption is needed for relative gyro seeding.

## Prospective meaningful authored controls, before any public run

1. Disabled/null initial flow must reproduce canonical outputs byte-for-byte
   on the same translated/rotated/occluded authored images; source diff must
   prove all LK numerical lines except optional initialization unchanged.
2. Known nonidentity extrinsic and signed x/y/z rotations must project analytic
   rays with the correct inverse/order; wrong transpose/order must fail an
   independent analytic check. DoubleSphere round trips and domain exclusions
   must be checked, including resized pixel centers and distortion tails.
3. Render a fixed textured authored scene with enough rotation to challenge
   zero-flow initialization. Compare actual LK/FB against authored expected
   correspondences, with an intentionally wrong seed negative. Do not weaken
   patch/eigen/FB/support gates or treat fixture rasterization as camera truth.
4. Identity-rotation translation/occlusion, blank/repeated images and rotation
   without parallax must remain valid negatives for unsupported metric pose;
   seed availability alone must never qualify a provider.
5. Sample-unit, clock epoch, int64 overflow/rollback, missing prior bracket,
   gap/tail, extrinsic/calibration change and out-of-FOV seeds remain unknown.
   Prefix/future-sample mutation must not change previously emitted seeds/tracks.
6. Cache isolation and input/output ownership,80-point bounds, stable retained
   old coordinates/IDs and new association lineage must remain unchanged.

Only after these pass should a separately frozen first201 public causal
comparison test baseline/config15 versus gyro-seeded/config15 with independent
101 prefix and empty/frozen negatives, no GT selection/tuning. Native120-square
and later240-square profiles remain independent factors. No source fork,
calibrated gyro input or effect has been executed at this source checkpoint.
