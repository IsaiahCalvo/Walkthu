# Frozen original OpenVINS initial-intrinsics qualification

This protocol is committed before any new source/dependency acquisition, build,
TUM-VI sensor/reference rows or benchmark result access in this lane. Parent
explicitly authorized anonymous source<=2MiB, Debian packages<=128MiB and safe
extraction<=512MiB. No compiler/native execution until separate parent compiler
slot release after JS work and independent pre-run source/license review.
All attempts/timeouts/failures count; no result-driven tuning or duplicate replay.
Owned paths: experiments/openvins-calibration/** and
 docs/research/openvins-calibration-results.md only. No application/shared/backend,
phone/QR, paid service/AI, credential, customer document or deployment changes.
Standalone GPL-aware experimental executable only; no GPL app import/distribution.

## Source and dependency stage

Pin OpenVINS69488123ed9362dd44b6f28e7f4680abbff1442b. Source allowlist is exactly125
required native/config/license files,1,352,433 declared bytes, from the previously
saved GitHub commit tree. No whole repository archive (416MB declared blob total),
submodules, images, models or benchmark download. Validate each committed Git blob
SHA1 (with Git object header), byte count, and observed SHA256; store all upstream
bodies externally. Source<=2MiB total,<=1MiB/file, HTTPS anonymous direct requests,
max3 attempts/file within a900s acquisition deadline; cache is usable only if all
pins match. No changing the source allowlist after benchmark results.

Reuse cached CMake3.31.6/Ninja1.11/GCC14.2 and existing OpenCV4.10 native modules.
Reuse signed cached Debian trixie InRelease/Packages.xz only after independently
verifying signature with the system archive keyring and index SHA256 from signed
Release; no apt update/install or system mutation. Packages are pinned by signed
index filename/version/size/SHA256 and fetched anonymously from deb.debian.org.
New .deb transfer<=128MiB combined and acquisition<=900s across all attempts;
metadata<=16MiB compressed/100MiB expanded if
existing authenticated metadata cannot be reused. Fresh native prefix, safe member
paths/relative links only, no device/FIFO/escaping link, global regular extraction
<=512MiB checked BEFORE each member write. No silent overwrite of differing files.
Retain notices and package copyright/license closure. Use Ceres-matching Eigen3.4;
do not force the previous Basalt Eigen5 cache into prebuilt Ceres. Resolve ABI and
exact component/runtime prerequisites from package metadata and observed binaries
before compiler launch. If closure cannot fit budgets, stop with an explicit
failed stage; do not substitute no-op initialization or toy estimators.

## Build stage (requires separate compiler slot)

One serial native ROS-free original library plus a small original serial driver,
compiler/configuration/build attempts<=900s TOTAL,1 job, external build/output
<=2GiB with pre-spawn disk reservations and process-group deadlines. No dataset
opened until authored source/clock/empty-input tests, rights closure and independent
review are complete. Use ENABLE_ROS=OFF, ENABLE_ARUCO_TAGS=OFF, target ov_msckf_lib;
CMAKE_BUILD_TYPE=Release with fixed -O1 -DNDEBUG -g0 release flags for bounded
compile size/time. Record final actual command/source/binary/runtime hashes.
No upstream numerical algorithm changes or disabled source guards. Metadata-only
raw IMU/image consumption and host emission/receipt instrumentation is allowed,
reviewed and hashed; no reference reader or analytic truth function in candidate.
Simulator objects may exist in upstream library but are never used by the driver.

## Six immutable real-image comparisons

Existing CC BY4 TUM-VI room1 512_16 archive, publisher MD5
51d2b8d93ee4ada47ec0b2d10115dcf8, observed SHA256
20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f.
Reuse current verified archive/extraction/notice receipts; no new sensor download.
Exact first601 source camera0 queries at original512x512 cadence/resolution,
first401 warm-up/refinement prefix, final200 scoring suffix. Original16-bit image
intensity quantizes by clip(floor(value/256),0,255) to original OpenVINS uint8 KLT
input; no undistortion/enhancement/crop/resizing or trueK preprocessing. Preserve
raw image identities/source clocks. Correct equidistant lens family is a disclosed
prior. Exact publisher camera/IMU extrinsics, IMU corrected-frame/noise and source
time semantics are separately disclosed priors; this is initial-K qualification,
not simultaneous unknown everything. No source calibration/IMU correction twice.
If no source-qualified conversion can be established, fail before benchmark run.

Three focal seeds fx/W=fy/H in{0.25,0.5,1.0}, centered((W-1)/2,(H-1)/2), four zero
distortion coefficients. Each has camera intrinsic refinement frozen vs enabled:
exactly6 cases, no extra trueK run or seed selected by references. Disable online
extrinsic/time-offset refinement and dynamic initializer for this first ablation;
keep original default intrinsic covariance priors. max_cameras1/use_stereo false,
single-thread/deterministic serial scheduling. Freeze all remaining original
TUM-VI options and initializer behavior in an explicit config hash before sensors.
No new global/prior tuning after rows/results. The online suffix retains causal
normal sensor updates; it is held out from reference-based selection, not from
sensor input or online adaptation. No restart or fitted scale/trajectory.

Total6 candidate execution<=600s; each<=100s within remaining total. Fresh external
UUID pending receipts; per-file128MiB output/log and combined1GiB owned derivative
cap, reserve BEFORE spawning. Prefix may fail initialization: retain all601 missing/
unknown query denominators and score suffix unavailable; never restart later.
Input raw integer acquisition clocks stay exact in journal. Subtract declared
common integer source epoch before conversion to backend relative seconds, keep
source/receipt distinct; time/capture native qualification always unknown.
A bracketing later IMU used for interpolation is actual consumption, not target-
time-only causality or mere ingestion. Preserve actual consumed watermark/gaps,
unknown missing/stale/replayed frames, per-output model values and revisions.

All6 candidates must exit before reference rows are opened. Narrow candidate
stage exposes camera0/IMU and supplied calibration/config only, no GT directory
or reference argument. Source observer records actual consumption and all emitted
state/revision events; statuses/callbacks are not proof of consumption.
First emitted contract-valid source origin only, nearest-past reference<=20ms,
no future/interpolated reference, no later anchor, scale/endpoint/trajectory fit.
No missing first-origin truth => no pose-error scores. No raw image/IMU/GT/feature/
pose/coordinate series in Git/messages, aggregate results/hashes/limits only.

## Frozen evaluation and decision

No guaranteed accuracy. Retain initialization time/first origin,601 query and200
suffix denominators, finite/mechanical/scorable/missing/lost/revised counts, all
parameter values externally and derived recovery aggregates against publisher
camera calibration. State normal filter initialization and diagnostic support
separately from calibrated/physical qualification. Camera model must have finite
positive fx/fy; invalid/unprojectable domain, nonfinite state, clock/identity/frame
violation, failure or loss latches diagnostic unknown for epoch. Apply original
public-comparison gates:30current/shared unique IDs, image bbox>=.05, camera
sourcegap<=250ms, actual consumed IMU gap<=20ms, target-to-consumed<=10ms,
source/clock/unit/frame provenance, monotonic targets/revision0, emission<=receipt.
If original OpenVINS cannot expose comparable support without numerical changes,
report raw frontend counts/finite poses separately and keep comparable support
unknown rather than pretend Basalt IDs/meaning match.

Report suffix first-origin position/rotation error and consecutive supported-step
errors, calibration focal/principal/distortion parameter residuals and projections
of a fixed publicly declared unit-ray grid through the estimated vs publisher
model. These are metrics without an invented source-physics confidence score.
A seed recovers the supplied calibration diagnostically only if suffix median
relative fx/fy errors<=5%, principal point errors<=5px, same-model unit-ray median
reprojection discrepancy<=2px, all associated supported outputs finite and >=80%
of200 suffix queries mechanically supported. State exact counts even if no seed
passes. No success threshold may be changed after results. This is conditional
public source recovery only: native calibration/physical-up/carry/walking heading/
floor/building accuracy remain unknown and native-qualified positions always0.

Unit-ray grid is fixed BEFORE sensors: unit directions proportional to(x,y,1),
x,y each in{-0.75,-0.5,-0.25,0,0.25,0.5,0.75},49 rays; reject unprojectable/invalid
model outputs explicitly, no truth-selected subset. Correct publisher model/K is
read only by the post-run scorer for parameter comparison, never hidden
undistortion or initialization. Exact extrinsics/time/IMU priors are disclosed
candidate inputs and must not be called calibration-free operation.

## Pre-data official-mask amendment

Parent approved retaining upstream `use_mask:true`, rather than disabling it.
Before mask acquisition, freeze exactly2 official configuration PNG assets from
sameOpenVINS pin: `config/tum_vi/mask_tumvi0.png` Gitblob
0eaa66d15c9f53dd1bd52b326eb1184ddf49f065 (12,277B), and
`config/tum_vi/mask_tumvi1.png` Gitblob
9b47e567613a79862595e9cf457b027ef56b2551 (11,930B). The24,207B sum is below the
separate256KiB parent cap and combined with125 native source files below the
existing2MiB source cap. No archive/customer/benchmark images are acquired.
Bodies remain external with observed SHA256/Git-blob verification and projectGPL
notice; no silently permissive asset claim. They are fixed disclosed image-domain
mask priors, identical for all6 cases, not trueK undistortion or calibration-free
positioning. The original125-file native allowlist stays byte-identical; this is
an explicit supplementary asset receipt, not a source/threshold change after data.
Only camera0 mask is used in monocamera runs; both official bytes are pinned.
Sanitized per-seed YAML supplies guessed K/distortion before BOTH manager and
initializer parsers can load camera models. Do not leave an initializer's separate
camera map at trueK. Other detector/threshold/prior/gate values stay frozen.
