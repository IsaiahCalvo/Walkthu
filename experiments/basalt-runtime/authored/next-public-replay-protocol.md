# Next bounded public replay: predeclared before sensor data access

This is an executable next task, not a result or permission to exceed the authored
stage budgets. No room1 imagery, IMU rows or truth have been acquired/read in this
lane. Freeze this file's SHA256 again before the next candidate/source freeze and
before opening public sensor rows. If implementation cannot meet a declared
condition, preserve failure and revise a separately versioned protocol before use.

Use pinned original Basalt plus the small raw-IMU/emission observer, with actual
image frontend enabled. First finish the authored mono/stereo/empty execution.
Build/instrument the real frontend without a GT-loaded runner. Separately declare
its bounded dependency download/build/compute task before spending it. Current
subset intentionally excludes the frontend; a subset library is not that result.

Source: TUM-VI room1 EuRoC 512_16 public author archive, CC BY4 data, author MD5
51d2b8d93ee4ada47ec0b2d10115dcf8; HEAD 1707110400 bytes. Existing source audit
records URLs, sidecar hash, 2GB acquisition/6GiB extraction caps and attribution.
Require available disk before download, bounded transfer, observed SHA256 and
publisher MD5 verification, safe extraction and internal notice audit. Reuse a
verified existing copy if another lane acquired it. 16-bit pixels are intensity,
not depth. Never commit images, sensor/pose/time-series rows or coordinate arrays.

Three fixed cases on the same input sequence, without post-result tuning:

1. Stereo+IMU, original image source timestamps/resolution/calibration.
2. Camera0+IMU only, original timestamps/resolution and only its extrinsic/intrinsic.
3. Camera0+IMU only, causal <=8Hz subset and 160x120 readback-like pixel transform.

Case3 first retains the first source image; subsequent images are retained only
if their original timestamp is >=125000000ns after the last retained image. Do
not interpolate/resample source times or synthesize exactly8Hz capture. Report
source/retained/skipped counts and actual intervals. Keep every original IMU time;
no future IMU disguised as target-time data. Known dataset center-of-exposure
source semantics remain distinct from actual consumption watermark/host emission.

Case3 transform: resize source 512x512 intensity to160x120 using fixed area
resampling, quantize with clip(floor(value/256),0,255), then multiply by256 only if
required by the upstream uint16 frontend. Pixel centers map as
x'=(x+.5)*160/512-.5 and y'=(y+.5)*120/512-.5. Scale fx/fy independently and apply
that center transform to cx/cy; preserve upstream lens distortion parameters and
extrinsics. No crop, learned enhancement or result-selected photometric scaling.
Preserve the transform ID/hash and output/source dimensions. Confirm real frontend
camera model exposes this correct transformed calibration before executing.

This deliberately tests anisotropic normalized-UV low-resolution stress. It does
not assert the dataset's camera/aspect/exposure/photometry matches a native phone.
Current Go observation pipeline has WIDTH160, HEIGHT120, INTERVAL_MS125, normalized
texture UV sampling and top-down readback. Inspected source snapshot:
experiments/iphone-motion-check/camera-observations/pipeline.js SHA256
e44bb7ed53a14bed61fbeeaa5fbb1a2153e8e5560edf74792a51fa9a23128cd8.
Its native K/exposure/source capture identity/IMU-camera extrinsic remain unknown.

Truth must remain outside candidate/loader process. Use first emitted origin only,
independent scoring after exit, no all-trajectory/scale/endpoint/global fit. Require
explicit source/consumed/host clocks, source capture/frame epochs, lag, missing
queries, loss/unsupported status and output revisions. Report support eligibility
separately from actual metric errors; raw finite Basalt states never suffice.
Include an empty-image/feature control and repeated-frame control with unvalidated
capture identity: zero qualified native positions regardless of finite states.
A later-consumed IMU can support a delayed older-image estimate only at its actual
watermark/output time; it cannot be labeled target-time-only/current position.

Calibrated public IMU, known camera model/extrinsics and host replay are conditional
algorithm evidence. Original stereo baseline does not establish monocamera metric
observability. None of these runs qualify stock Go/iPhone/Android/Surface source
clock mapping, walking direction, physical up/floor or building reliability.
