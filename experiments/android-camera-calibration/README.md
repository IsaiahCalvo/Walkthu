# Camera2 metadata to output-video geometry

Pure TypeScript leaf intended for a later native capture consumer. No Android,
app/controller/shared index or provider is changed. Code and55 authored controls
are SOURCE-ONLY/UNEXECUTED pending independent source review and root CPU lease.

`qualifyAndroidVideoCalibration(metadata, currentOwnedFrame)` validates an explicit
normalized Camera2/CameraX metadata view. The current lifecycle scope is supplied
independently. It returns a conditional geometry candidate or UNKNOWN/failed, plus
owned frozen raw source fields. Extras are ignored; getters/nonfinite/oversized
fields fail closed. Current v1 native events lack the required fields and stay
UNKNOWN. Named mode strings in this adapter contract represent exact native API
constants; a future native adapter must retain raw integer values separately and
map names from its actual compiled constants, not guess them from ordinal values.
No source/profile string proves a loaded binary or physical calibration.

The narrow supported subset is deliberately explicit:

- Same current image/result scope, exact decimal-ns timestamp and opaque optical
  frame/epoch bound to matching characteristics. Frame number is an ordinal.
- PRE_CORRECTION and ACTIVE rectangles equal, zero origin. Their difference is a
  nonlinear/domain bridge, not an arbitrary size-ratio conversion. Nonzero origins
  remain unsupported rather than guessing local/absolute CameraX coordinates.
- Result distortion correction OFF, default sensor pixel mode, zoom ratio1, full
  sensor crop, rotate-and-crop NONE, EIS/OIS OFF and no extension. Missing modes
  remain UNKNOWN; this subset does not imply other device configurations cannot work.
- A genuinely populated concrete CameraX1.5.1 ImageAnalysis sensor-to-buffer
  mapping, not `ImageInfo`'s identity default or a matrix copied from another use
  case. Only positive-axis affine scale/translation is currently supported.
  Producer provenance is a future adapter assertion, not hardware attestation.
- Unrotated/unmirrored native buffer, explicit crop and exact floor-nearest-center
  sampler. Crop/source dimensions and integer per-axis downsample factors are
  checked. Noninteger factors produce a nonuniform raster and cannot have an exact
  single transformed K under this sampler. No bilinear/area filter is invented.
- Optional output quarter rotation and horizontal mirror are operations declared
  actually applied after sampling. `rotationDegreesToUpright` is preserved only;
  it never silently rotates pixels. Width/height and ray geometry follow actual
  rotation/mirror. Standard positive-axis pinhole output is returned only for the
  zero-distortion, unrotated, unmirrored subset.

Camera2 K is in PRE-local **pixel-edge coordinates**: source pixel(x,y) center is
(x+.5,y+.5). Downstream integer-center output uses the exact actual sampled source
center: `left+floor(q/2)+.5+q*x` for integer q. Even q includes a half-source-pixel
shift that an ideal continuous resize would miss. The function composes this
inverse sampling transform with the raw ACTIVE-to-buffer map and Camera2 K.

`projectCameraRay` applies all five raw Android Brown-Conrady coefficients in
Android order[k1,k2,k3,p1,p2] then output geometry. It is a conditional forward
model, not a claim that distorted pixels are an undistorted pinhole. The optional
zero-distortion ray inverse abstains on nonzero distortion; there is no guessed
iterative inverse or silent dropped radial/tangential coefficient. A backend
needing inverse rays or another lens parameter order must explicitly implement
and validate that model; this boundary never claims that every VIO backend can
consume it directly.

Lens pose is retained in its original reference. PRIMARY_CAMERA shares Android
sensor axis definitions, **not its origin**; UNDEFINED can report default identity/
zero; AUTOMOTIVE has a different origin; GYROSCOPE names the primary gyroscope,
not necessarily the particular streamed IMU. No supplied reference alone binds
actual camera/IMU source clocks, frames, axes or lever arm. cameraToImu, acquisition
qualification, native hardware, pose, walking heading and estimator admission
always remain null/false. A source-only geometry candidate never clears loss.

Prepared checks (NOT RUN): bundle calibration.test.ts with existing esbuild into
an external Node test file, run exactly55 authored node:test cases, then typecheck
this directory. Root must first allocate a finite serialized CPU lease. No
Android/CameraX class compilation, phone frames or physical accuracy follow from
these numerical controls. Upstream Apache2 sources stay external; original leaf/
controls are MIT under this directory's LICENSE.

Routine one-shot command after source review and root lease:

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/android-camera-calibration/run.py --expected-freeze-sha256 <reviewed-source-freeze-sha256>
```

The routine reuses the existing hash-bound Linux cleanup/Budget helper, existing
installed tools only, one external test bundle, a fresh ledger and60s inclusive
new-stage cap. Exact55pass/zero-skip counts are required. The ledger/receipt
elapsed observations are labelled lower bounds; a post-publication cap gate
controls return, without claiming the same-process interpreter exit tail.

The concrete CameraX profile must also agree with the centered uniform map from
the pinned CameraUseCaseAdapter source. Scale acceptance is relative only:
8u*abs(expectedScale), u=2^-24. Translation's separate cancellation bound is
16u*(bufferDimension+abs(expectedScale)*sensorDimension). These conservative
Float32-operation consistency bounds are not eightULPs, pixel/optical accuracy or
a source-to-image uncertainty claim. The actual supplied matrix is preserved,
never snapped. Small scales get no absolute-epsilon floor. A contradictory default
identity or inconsistent source/buffer map is UNKNOWN even when labelled concrete.
