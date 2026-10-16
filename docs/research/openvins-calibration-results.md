# OpenVINS initial-intrinsics experiment: acquisition and native preflight

This checkpoint has **no OpenVINS target build, linked-estimator execution,
benchmark row read, estimator result or native-phone qualification**. The first
reviewed CMake configure attempt failed before source-target compilation; compiler
identification/ABI probes did run. It prepares an actual
ROS-free OpenVINS executable, rather than a replacement numerical model. Native
execution requires the separately reviewed compiler slot after the incremental
Basalt attempt. The later six-case sensor runner/scorer needs its own final
pre-data review before it can open the existing public dataset.

The committed protocol fixes three guessed focal lengths and frozen versus
normal online intrinsics refinement, six cases total. The experiment asks whether
the genuine filter's online updates can recover broad initial K errors under its
original narrow priors. It does not assume unknown camera family, unknown
extrinsics, unknown source acquisition time or arbitrary device carry are solved.
Original equidistant lens family, source resolution, extrinsics, IMU corrected
frame/noise priors and official masks are explicitly supplied. No hidden true-K
undistortion, fitted scale, later origin or reference-selected seed is allowed.

## Pinned primary source and rights

OpenVINS is pinned to [69488123ed9362dd44b6f28e7f4680abbff1442b](https://github.com/rpng/open_vins/tree/69488123ed9362dd44b6f28e7f4680abbff1442b).
The 125-file native/config/license allowlist declares 1,352,433 bytes. Each file
was checked against its Git blob SHA-1 including the Git object header, exact
length and observed SHA-256. Actual new transfer was 912,967 bytes in 54.154 s;
matching existing public source bodies were reused. No 416 MB repository archive
was acquired. The source receipt preserves the initial protocol hash; later
pre-data dependency-deadline and mask amendments remain separate commits/receipts.

The root [LICENSE](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/LICENSE)
is GPLv3; original source headers permit GPL-3.0-or-later. All source bodies and
notices remain external. This is a standalone GPL-aware research executable.
Nothing here silently relicenses that source, imports it into the Walkthu app or
approves application distribution. Debian copyright notices are retained for all
68 acquired packages and the installed recursive runtime closure, including
copyleft components; a single permissive label would be inaccurate.

The official `config/tum_vi/mask_tumvi0.png` and `mask_tumvi1.png` were separately
frozen before acquisition: Git blobs `0eaa66d15c9f53dd1bd52b326eb1184ddf49f065`
and `9b47e567613a79862595e9cf457b027ef56b2551`, 12,277 and 11,930 bytes. Both
PNG headers declare 512×512. Their combined 24,207 bytes fit the separate 256 KiB
mask cap and existing 2 MiB combined source cap. No mask-specific permissive grant
was found in the inspected project metadata; no MIT or dataset-license claim is
made. These are disclosed image-domain priors, not camera imagery from a customer
or the benchmark. Camera0 mask bytes are identical in every candidate config.

## Actual dependency and ABI metadata

Anonymous Debian acquisition used the already cached signed trixie InRelease and
Packages index, independently verified with the system archive keyring. Exact
package names, versions, filenames, signed-index lengths and SHA-256 values are
in `dependency-pins.json`. No system install, apt update or paid service ran.

The 68 selected `.deb` bodies declare 46,637,112 bytes; 41,967,896 bytes were new
transfer, the remainder reused from matching public package cache. Safe extraction
wrote 384,102,369 regular bytes in 79.407 s, below the 128 MiB transfer and 512 MiB
extraction caps. Paths, link destinations, differing shared-file overwrites and
prospective global bytes are checked before member writes. Copyright texts are
retained in the isolated prefix, not removed by an assumed permissive license.

Static inspection found 36 prefix ELF objects and resolved 205 recursive runtime
objects from Ceres, four Boost and the eight OpenCV roots. No unresolved SONAME or
missing system runtime package owner/copyright remained. Exact paths, ELF NEEDED
names, SONAMEs, SHA-256 values and notice hashes are in `results/dependency-audit.json`.
This is not a successful link or an executed ABI test.

The important version boundary is explicit: Debian Ceres 2.2 requires **Eigen
3.4.0 exactly**, matching the acquired headers. The separate Basalt Eigen5 cache
is not used. Ceres's imported target requires C++17; the pinned OpenVINS source
has a Ceres2.2 Manifold compatibility branch. OpenCV headers and existing actual
runtime roots are 4.10.0. Existing GCC14.2/CMake3.31.6/Ninja1.11 tools and compiler
helpers are pinned by observed file hash without invoking compilation.

The preserved stock OpenCV config imports every development target and expects
runtime `.so.4.10.0` files under its extracted prefix. Those locations are absent;
the corresponding required runtime libraries exist in the system path. This is
a **source/existence-check incompatibility**, not a claimed failed configure run.
An original isolated CMake descriptor imports exactly eight real audited SHARED
libraries: core, imgproc, imgcodecs, features2d, flann, calib3d, video and highgui.
It has no numerical stub, fake implementation or algorithm patch. Its version
descriptor rejects major3 so upstream's initial OpenCV3 search cannot mislabel4.

An initial metadata audit used 12 OpenCV roots and is retained separately. The
final approved eight-root audit reduces the actual closure to 205 files. A
first runtime-notice lookup exceeded its 20 s metadata guard; its failed receipt
and log hash are retained. The replacement scans installed package file lists
once instead of making hundreds of repeated wildcard dpkg searches. No estimator
or source threshold changed after these metadata-only corrections.

## Source plumbing and causal audit contract

Both genuine option loaders read `relative_config_imucam`: [VioManagerOptions.h](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_msckf/src/core/VioManagerOptions.h#L250)
and [InertialInitializerOptions.h](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_init/src/init/InertialInitializerOptions.h#L284).
Each of six generated config directories contains only its guessed-K camera YAML,
the original IMU config, original mask0 and sanitized estimator config. No true-K
camera YAML is copied alongside. Before constructing the manager or reading
sensors, the native driver asserts **both** parsed maps equal the declared seed
and zero distortion. The no-sensor smoke mode is planned, not yet executed.

Changes to the estimator config are limited to the predeclared monocamera,
calibration switches and serial scheduling, plus the guessed-camera YAML path.
Unused ROS output/GT paths and camera1 mask entry are removed. Original detector,
mask, initialization, noise and calibration covariance settings remain. In
particular the original normal intrinsic covariance remains narrow; broad seed
success is not inferred from merely enabling the flag.

The original serial driver uses `feed_measurement_imu` and
`feed_measurement_camera`, source grayscale16 pixels quantized exactly by integer
division by256, original 512×512 images and no source GT/simulator APIs. Integer
nanosecond source clocks are parsed as int64, a common integer source epoch is
subtracted before double relative seconds, and host steady emission/receipt
clocks remain separate. Source integer clocks do not become native acquisition
qualification through that conversion. An actual future IMU interpolation bracket
is explicitly retained as consumed input rather than called target-time-only
causality.

Metadata-only hooks observe raw source identities at static initializer numeric
mean loops and propagator direct raw copies/interpolation endpoints. They do not
modify original numeric expressions, measurements or control flow. A pinned
unified source patch and all130 generated source/asset/helper file hashes remain
external. Ingested identity and actual observed numeric use are separate; an
unmapped observation makes the consumption contract unknown. Dynamic init and
ZUPT are disabled in this ablation, and the driver never calls fast propagation.
The source prefix is bounded by its declared input limits; no unbounded history
or raw camera frames are added to Walkthu journals.

The driver exposes raw current/shared software feature-ID counts, image bbox,
finite original state/K, exact source and host clock provenance, consumed source
watermark and gap metadata externally. These are candidate diagnostic values,
not physical feature identities, calibrated positions, walking direction or
native backend availability. Nonfinite output values are explicit null/failed
states. All raw images, IMU values, features, poses and coordinate rows stay out
of Git and messages.

Each per-query snapshot is a **driver publication after the synchronous feed
returns**, with driver host steady publication/receipt timestamps and revision0.
It is not an instrumented upstream state-emission callback and cannot prove the
filter emitted no internal intermediate state/revision. Actual raw IMU numeric-use
hooks are a separate provenance channel. The real replay report must preserve
this distinction rather than call driver receipt backend consumption.

Independent review found and corrected two pre-launch bookkeeping defects. A
failed subprocess now retains structured started/PID, actual exit code, timeout,
wall time, log hash and process-group TERM/KILL outcome. The aggregate900s charges
**complete attempt wall time**, including failed preflights, not only compiler
execution. A fixed60s portion is reserved for post-attempt integrity work; it is
not extra native time. Every attempted build rechecks frozen owned source,
generated source/config/descriptor, tool and runtime hashes before and after,
including failed attempts. Full dependency prefix inventory pins17,344 regular
files and133 link targets, so headers cannot change behind unchanged package
receipts. That inventory took19.453s of metadata work; no library was loaded.

## Checks run and exact remaining task

Executed acquisition/preparation commands, from this worktree:

```sh
PYTHONDONTWRITEBYTECODE=1 python experiments/openvins-calibration/acquire_source.py --external /workspace/scratch/openvins-calibration-external
PYTHONDONTWRITEBYTECODE=1 python experiments/openvins-calibration/acquire_dependencies.py --external /workspace/scratch/openvins-calibration-external
PYTHONDONTWRITEBYTECODE=1 python experiments/openvins-calibration/acquire_masks.py --external /workspace/scratch/openvins-calibration-external
PYTHONDONTWRITEBYTECODE=1 python experiments/openvins-calibration/audit_dependencies.py --external /workspace/scratch/openvins-calibration-external --output experiments/openvins-calibration/results/dependency-audit.json
PYTHONDONTWRITEBYTECODE=1 python experiments/openvins-calibration/prepare_native.py --external /workspace/scratch/openvins-calibration-external --output experiments/openvins-calibration/results/native-preparation.json
PYTHONDONTWRITEBYTECODE=1 python experiments/openvins-calibration/patch_observer.py --external /workspace/scratch/openvins-calibration-external --generation preflight --output experiments/openvins-calibration/results/observer-preparation.json
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s experiments/openvins-calibration -p 'test_*.py' -v
```

The final authored run passed **29 tests in0.734s**. These cover exact Git body
checks, extraction bounds/links/overwrites, all six guessed configs, preserved
source hooks, malformed config/runtime-file rejection, real small authored child
output, nonzero/timeout/flood termination and pre-spawn disk/deadline/freeze guards.
No compiler, estimator, benchmark rows or original test images were used by these
tests. Earlier complete 27-test runs took0.285s,0.892s and2.283s and also passed;
the initial review-amendment28-test run passed in0.295s. Timings are
execution observations, not estimator performance. No repository-wide app verify
was rerun for this isolated experiment; parent owns the separate app integration
gate and compiler/browser queue.

Next: independent source/freeze review, wait for incremental whole-attempt
no-child release, then one serial native attempt with `build_native.py --execute`
under the aggregate900s/2GiB build budget and six no-sensor parser smokes. The
helper creates fresh pending/failed/passed receipts, retains nonzero logs and
charges all execution attempts to one budget. It does not accept dataset paths.
Before any TUM-VI rows are read, freeze/review the actual six-case narrow-input
runner and post-run-only scorer and validate original consumption hooks with
authored native inputs. A failed build or no initialization is a result, not
permission to substitute a toy estimator, tune priors, restart or skip missing
query denominators. Native physical calibration/carry remains unknown throughout.

Independent precompiler review subsequently passed18,010 checks and reran all29
frozen authored controls successfully in0.565s. It independently rehashed the
complete prefix, toolchain,125 original Git blobs, generated source/configs,
eight real OpenCV targets and runtime closure. Removing only metadata/build
additions recovered all four original upstream files byte-for-byte. Its compact
artifact is copied unchanged at `results/independent-native-preflight.json`, SHA256
`df052afc763545a78ed6a954363bde97d70ff8691ad13e41bc25f707ef380090`.
This clears only the parent-released native build and six no-sensor option-parser
smokes. No benchmark execution is authorized by that audit; pending scorer/runner
source is explicitly outside that frozen native scope.

## First actual configure attempt and source-only correction

After independent clearance and the previous compiler owner's explicit no-child
release, parent authorized build plus six no-sensor parser smokes. Attempt
`784e0034-beb9-4df1-8c89-a0055a545b72` exited1 during CMake configure in1.697s;
whole attempt20.553s includes pre/post integrity checks. Full input postcheck
passed, original process group was absent, and no OpenVINS target binary or
sensor/reference row was produced/opened. The exact failed receipt is retained
at `results/native-configure-failed-attempt.json`, SHA256
`b24c13623d744a20331406720d8e02ddee2577e40cb101ad4e878be191a88e1c`.
The external log is pinned by the receipt.879.447s remained in the aggregate900s
budget after this failure; the budget is not reset by the correction.

OpenVINS first searches OpenCV3 QUIET, then4 REQUIRED. Rejecting the custom genuine4
descriptor during the3 search caused CMake's search to replace cached OpenCV_DIR
with the incomplete stock prefix config. The subsequent4 search selected that
stock config and failed at its absent imported runtime path. The source-only
correction keeps the real-eight descriptor **first in CMAKE_PREFIX_PATH**, and
sets CMAKE_IGNORE_PATH to only the known incomplete stock OpenCV config directory.
The descriptor still truthfully rejects major3; no fake version/target, system
package deletion or upstream source/algorithm/prior change is introduced.

CMake3.31's installed primary help explicitly says CMAKE_PREFIX_PATH is a
semicolon-separated package search-prefix list, and CMAKE_IGNORE_PATH excludes
Config-mode `<Name>Config.cmake` files in listed directories. Exact primary source
paths/hashes, public documentation links and observed cache value are retained in
`results/cmake-search-correction-source.json`. No follow-up configure/compiler is
run until the next compiler owner releases and this correction is independently
reviewed. Work continues on the separate, still unexecuted benchmark source.

## Second configure attempt: real math-library discovery

The reviewed retry `a8f6bf35-c31d-49f0-bf63-77c086097431` got past OpenCV and
Boost, then Ceres's FindSuiteSparse failed to discover BLAS. Configure exited1 in
2.279s; whole attempt17.762s and the first20.553s stay charged to the same900s
budget. The failure receipt is copied unchanged at
`results/native-blas-discovery-failed-attempt.json`, SHA256
`b93992810dc55d73457dea92b28163c58468daf690f1fef9bd0c835aa586d9c8`.
Post-attempt frozen input checks passed and the original child group was absent;
the CPU slot was explicitly released. No source target, sensor or reference ran.

The actual authenticated BLAS and LAPACK libraries already exist under nested
`lib/x86_64-linux-gnu/blas` and `lapack` directories, with SONAMEs libblas.so.3 and
liblapack.so.3. Their exact paths, hashes and recursive dependencies were already
in the205-file ABI audit. CMake and the ELF loader do not recursively search a
parent directory. The next source-only correction adds those exact directories
to CMAKE_LIBRARY_PATH, build RPATH and LD_LIBRARY_PATH. It does not invent
BLAS_FOUND, skip a symbol/link test, alter a package, introduce a stub or change
the estimator's numerical source/config/priors.

A successful future target build will additionally run the actual system loader's
dependency trace under the same library path. Every resolved nonvirtual library
must match the previously audited file hash (plus the newly built original
OpenVINS shared library); missing/unrecognized/different paths fail the attempt.
This checks actual cloud loader selection rather than presuming the intended
prefix is used. It is not a native-phone, physical calibration or runtime plugin
exhaustiveness claim. The loader tool/shell/notices are pinned before execution.
The remaining aggregate budget after both configure failures is861.685s, not a
new900s attempt. No retry happens until source review and CPU release.

## Third generate failure: original glog module relocation

The next reviewed attempt `23978a72-509b-469d-bcb4-0e2ac4d59a24` successfully found
the real math libraries, SuiteSparse7.10.1, Eigen3.4, Boost1.83 and Ceres2.2. Its
generate stage then failed because Ceres's glog dependency did not define the
required real `glog::glog` imported target. The actual installed glog0.6 library
and headers match Ceres's declared0.6 build version. The packaged
`glog-modules.cmake` hardcodes `/usr/share/glog/cmake`; after isolated extraction
that path omits its original `FindUnwind.cmake`. The QUIET dependency lookup
therefore returns before importing glog's original real SHARED target.

The source-only correction adds the actual isolated `usr/share/glog/cmake`
directory to CMAKE_MODULE_PATH. It does not create an alias/stub, force GLOG_FOUND,
skip Unwind version checks or edit packaged numerical/library code. Actual
signed-package config/module/target/header identities and observations are pinned
in `results/glog-module-correction-source.json`. The failed receipt is retained
at `results/native-glog-module-failed-attempt.json`, SHA256
`fedab3af966acfb8b82c698267e5cd4c85b70cabe2fa59d822418198cbe77600`.
Configure/generate2.955s and whole28.842s are charged, leaving832.843s across the
original900s budget. Posthash checks passed, process group/proc scan was empty,
and the slot was explicitly released to observer. Still no source target binary
or benchmark sensors. This correction requires source review and a later slot.

## Separate frozen runtime source, still unexecuted

The genuine native library/driver is not built yet, and this lane has still read
no TUM-VI sensor index/image/reference rows. `replay-protocol.md` now fixes the
actual narrow staging, eight original-native malformed-input controls, six-case
runner, and original stdlib post-candidate scorer. It preserves the initial seeds,
normal priors,49-ray model and601/200 denominators. `replay-freeze.json` identifies
that separate source and the required native source freeze; native build review
does not authorize sensors. A parent-released CPU slot plus independent runtime
source review is required before execution.

The latest authored suite passed **64 tests in4.192s**. It exercises source and
dependency guards, exact19-digit clocks, source-prefix retention, no reference
staging, deadline/file reservations, real small authored child exit/timeout/kernel
file limits, no-release CLI failure receipts, proper rotations, equidistant versus
pinhole projection, derived numeric overflow, first-origin-only basis alignment,
no scale fit, nearest-past labels, missing denominators, loss latching and false
native qualification flags. Authored parser-process tests do not emulate or stand
in for OpenVINS numerical execution. The planned eight actual C++ parser rejection
controls remain unexecuted until a genuine built binary exists.

Exact final authored command:

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s experiments/openvins-calibration -p 'test_*.py' -v
```

Its local log/hash and pre-data limits are saved in the aggregate runtime source
check receipt. All Python test camera/IMU/pose bodies are authored controls, not
public/private traces, and report no measured accuracy. No app/full-build checks
or native/public replay are implied by64 passing controls.

## Pre-data runtime review corrections

Independent review supplied an authored missing-query/duplicate-query
counterexample: dropping query500 and duplicating600 could retain601 rows and200
model records while satisfying the earlier recovery check. Recovery now requires
the exact unique complete601-query set and200 unique finite/projectable suffix
models, with no duplicate/order violation or latched contract loss. The original
parameter/support thresholds are unchanged. This is a pre-data integrity repair,
not evidence that calibration recovers.

The complete six-case not-executed manifest is now durable before preflight.
Each launch writes durable intent before Popen and its actual PID/started state
immediately after; interrupted unknown launch intent blocks a fresh batch. The
actual audited process wrapper enforces the authored-control1MiB pipe cap before
writing rather than bulk-capturing first. Controls reserve cleanup within their
inclusive2s/10s allowances; candidates reserve4s within their100s/600s allowances.
Actual inclusive wall/overrun fields prevent an exit0 overrun from being called
execution integrity. Partial failed output remains diagnostic only.

These changes are separately re-frozen and require independent runtime-source
review before sensors. No TUM-VI sensor/image/reference rows or original estimator
have been executed in this lane. The native glog source correction separately
passed independent46-pin/nine-guard verification; the next native retry is still
subject to the shared compiler queue and the original remaining832.843s budget.

Final authored validation passed **69 tests in10.218s**, using the same command
above. An intermediate69-test repeat failed one100ms test-only timing race: the
host terminated the authored Python child before its expected exit0. That test
now injects a deterministic elapsed cleanup cost after real child/group cleanup,
so it checks exit0-overrun rejection without racing startup scheduling. Both
logs/hashes and actual outcomes are retained in
`results/runtime-authored-review-fixes.json`. Candidate implementation, numerical
thresholds and real execution allowances did not change for that test correction.

A further read-only review independently passed69 tests in10.063s and found two
receipt truthfulness gaps. Launch intent now durably sets remaining-child state
unknown, actual PID callback sets it false, and successful cleanup alone restores
true. Source staging first durably records access started with completion unknown,
so a partial-stage failure cannot claim no source reads. Thirteen focused lifecycle
tests passed in1.139s, including two new authored main-runner interruption seams;
these simulate receipt boundaries without spawning a native process or reading
public inputs. The prior freeze is preserved before this metadata-only amendment.

## Original target discovery diagnostic before fifth native attempt

The fourth configure935f4b5b... again failed the missing glog::glog link interface.
Actual CeresConfig.cmake line137 replaces the caller's module path before its
QUIET glog lookup. The original caller module-path correction was therefore
insufficient. Its whole16.295s and successful posthash/no-child receipt remain
charged, leaving816.547s.

Parent authorized a tiny source-frozen no-sensor CMake target diagnostic. Import
original glog0.6 first while the real relocated FindUnwind module is visible, then
find original Ceres2.2 and assert the imported real library paths. No FOUND
variables, fake targets, aliases, version bypass or package source edits. The
first diagnostic18e6c9f5... successfully imported genuine glog/Unwind/Ceres but
failed a guard that incorrectly queried Ceres's RELEASE location. Original signed
CeresTargets-none.cmake exports IMPORTED_LOCATION_NONE. That source-evidenced
assertion repair was committed before its one repeated diagnostic; the failure's
whole3.092s is retained and charged.

The second diagnostic4cbdd88e... passed in2.399s inclusive. Its original target
paths are recorded in results/glog-actual-targets.txt, SHA256
507ace3157ff217f8541739be2f963f220013b2dbaecd79e9ca0c89990f1c9e7.
Receipt0bc8f655ea97a43e9b9b0753f0e93e67ddbd4b7fd9d3b21075b7d39bd67e3ae5
retains actual exit0, complete posthash check, within20s, and no children. Real
compiler/ABI discovery probes ran, but no OpenVINS target or sensor/image/reference
input. The next full configure uses CMAKE_PROJECT_ov_msckf_INCLUDE to import this
same genuine glog before Ceres; no upstream numerical/source code changes.
Nine focused process/freeze/budget guards passed in0.497s. The complete native
budget remaining is811.057s, not a new900s allowance. This amended source requires
independent review before another full build. Host target discovery alone does
not qualify estimation, calibration or native-phone operation.

## Original native-stage deadline: partial build, no estimator replay

The reviewed fifth attempt8b1ddb82-c6b5-4feb-9a62-7e74a5aaf1d4 finally passed the
real configure/generate stage. The original serial target build then hit its
frozen deadline: actual child exit-15/timed_out, whole769.940s, complete input
posthash passed. The immutable receipt SHA256 is
92e7a7310a2c5e9b4569c651817dc2056525eac5faecf7f442136a43fa676dbf.
All prior configure and diagnostic failures remain charged; the first original
stage has only41.117s left, below its60s postcheck reserve. There is no permitted
retry within that stage and no implicit budget reset.

Ninja registered27 completed object actions, each verified as a64-bit little-endian
ELF relocatable with matching exact source/compile-command identity. They total
3,779,656B. The requested target has36 compile actions plus2 links (38steps);
nine translation units and both links remain. The compilation database has39
entries because it includes other upstream executable targets; it is not the
requested-target denominator. No unregistered object was found. Exact identities,
actual flags, source hashes, Ninja/cache/compilation-database hashes and the
inventory program are retained in the partial-inventory evidence. There was no
source compiler error before the deadline, but partial objects do not establish a
working estimator or rule out a later compile/link/runtime failure.

No OpenVINS shared library/driver exists. Loader tracing, six no-sensor parser
smokes, eight actual-native malformed-input rejects, and all six public cases
remain unexecuted. The lane has opened no TUM-VI sensor/image/reference rows.
All calibration/trajectory/carry performance remains unknown; native-qualified
positions remain0. The compiled object hashes establish host build progress only.

The original receipt truthfully retains no_children_remaining=false: after TERM
and KILL, group183918 still contained PID183919 as a PID1-owned zombie with no
executable. The supplementary post-exit group audit found0live non-zombie members
and no owned compiler/build worker. CPU was explicitly released; the original
receipt was not rewritten into a clean-group success.

The next executable work is an independently reviewed, separately bounded
continuation of exactly these completed objects and unchanged source/flags/tools,
with all original858.883s retained as cumulative history. First validate the
partial inventory and source parity, then freeze a smaller resume cap for the
nine remaining units/links and original checks. No continuation compiler or sensor
execution is authorized by this evidence alone; root's app gate owns CPU next.


Independent post-timeout audit passed615 checks, including all27 object/source/
command identities, the requested link graph, all7receipt accounting and preserved
zombie state. Artifact SHA256
70a904ad466c9b58c67d55f13e62d62a69df87efdf660814c1be0f3c43e1d1c4.
Its scope is source/partial artifact evidence, not a working build or full
historical header-ABI attestation. The proposed single600s exact-cache continuation
is described in native-resume-proposal.md. It first requires captured/reviewed
Ninja header dependency closure, an independently frozen wrapper and a later CPU
release; no new compile or sensor execution follows from the proposal itself.
