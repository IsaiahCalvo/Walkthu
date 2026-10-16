The new `experiments/basalt-geometric-residual-observer/` component implements
read-only **PRE/POST current-observation pixel reprojection diagnostics** using
Basalt's existing `computeRelPose`, current `getPose()` and calibrated
`linearizePoint` implementation. This is source preparation. No tests, C++
compilation, WASM instantiation, sensor/pose/truth rows or numerical replay have
run, and the existing `92242375…` artifact still has no such diagnostic.

The source-copy generator patches only the already completed incremental
observer CPP, SHA `584631d1…`. It inserts two calls after the existing graph
observer boundaries and a private helper; removing exactly those additions
reconstructs the input byte-for-byte. All original numerical bodies, queue
emission order, existing observer callbacks, support gates, config and class
header remain unchanged. The complete derived CPP is external, not vendored
into Git; the zero-context additive patch is retained in this new namespace.
No SDK, cache, baseline artifact, canonical harness, shared leaf or native app
was modified. Basalt retains BSD-3-Clause notices; additions are scoped MIT.

For each current measurement ID, the helper checks actual LMDB association and
the observation **still stored at the current TimeCamId**. POST never reattaches
an input observation removed by marginalization. It checks host identity,
camera calibration/extrinsics, and retained host/target poses before the getter
that would otherwise abort. A const public base view avoids the derived class's
private `using` declarations without editing its layout. The projection uses
the actual camera variant's validity return; there is no universal negative-Z
rule. The invalid back-hemisphere authored control explicitly uses real Basalt
`PinholeCamera`, not a DS/wide-FOV claim.

Records retain only camera/internal ID (including ID0), host source-ns/camera,
calibrated resolution, association/storage/validity status and scalar pixel-error
norm/squared error. No pixel coordinates, 3D points, poses, IMU vectors, GT or
Jacobian arrays cross the new ABI. Counters distinguish missing current
observations, missing/nonfinite state, invalid calibration, invalid projection
and nonfinite residual. Finite errors have unweighted squared-pixel sum, pixel
RMSE/max and fixed inclusive upper-edge bins at .5,1,2,4,8,16,32,64,128 pixels
plus the greater-than128 bin. These are descriptive bins, not gates.

Host-self observations, older-host observations and other-camera/same-time
observations have separate summaries. An informational count at/below the
**actual existing Huber transition**, plus the actual observation standard
deviation, is explicitly not a statistical inlier test. No robust mixed
visual/IMU/bias/prior objective is mislabeled reprojection error.

Zero denominators produce null RMSE/ratios. Source-denominator uncertainty is
explicitly null, not empty success. Squared-error overflow preserves the finite
norm/count while making SSE/RMSE incomplete and null. Work is bounded to eight
camera maps and 4,096 current keys per phase; the full source count and dropped
count remain explicit when known. The collector holds at most four registered
owners and sixteen pending target snapshots per owner, with no silent eviction.
Buffers are borrowed synchronously and copied within the callback. No source
pointer survives it. Duplicate/reordered phases, duplicate owner registration,
late callbacks after `take`, drops and callback faults cannot yield complete
metadata. PRE and POST snapshots remain distinct.

The new C++ serializer binds to the already sealed original observer emission:
exact target/consumed clocks, source/clock/frame scope, revision0, reactor
handle and old instance epoch, plus a separate diagnostic registration epoch.
It also requires caller-verified calibration/config hashes, restart key and
image-processing identity for complete binding. Missing fields remain unknown.
These metadata bindings do not certify clock mapping, K, sensor origin or
hardware. The optional strict Python decoder rejects malformed/duplicate JSON,
contradictory counts/bins/SSE, unsafe clocks, incorrect scope, unknown extra/raw
coordinate fields and any authority promotion. Absent extension on an old
artifact returns unavailable. Numeric reconciliation tolerance is solely for
serialization arithmetic, not a physical error bound or a new support gate.

The source generator also prepares an additive reactor patch: register its
actual engine before initialization/pumping, take this exact target beside the
old sealed emission, and retire after the old collector's drain check before
destruction/address reuse. Both CPPs reconstruct byte-for-byte after removing
the additions. The new callback is separate from the existing support callback,
and its failures do not alter old output fields or gates. The optional extension
has a separate 256KiB transport cap beneath the old 1MiB response cap; overflow
or serialization failure produces null plus a sticky diagnostic callback fault.
Build-declared calibration/config hashes and image-processing identity default
to unknown, so a fresh artifact needs actual verified input bindings to report
complete metadata. No canonical reactor has been changed or built, and no
current artifact admission is inferred from source reconstruction.

Fifteen decoder and six preparation controls are authored but unrun. The
authored C++ program calls the real Basalt projection function and camera on
tiny explicit values, tests finite zero/5-pixel/invalid/missing/nonfinite cases,
empty denominators, ID0, overflow, owner reuse and immutable target snapshots.
Its containers are authored interface fixtures, not a replacement estimator or
hardware proof. A second authored C++ program exercises the actual new bridge,
registration, empty phase, unknown build context and transport-overflow path.
The projection program can emit one fresh scalar-only packet for a real C++→Python
serialization check. `build-plan.json` records exact proposed commands and
existing source/tool/cache declarations. No binary cache was copied or freshly
hashed during this preparation.

`negative-plan.json` freezes baseline plus wrong-ID coordinate association,
fixed +8px x shift and +1rad/s gyro-x interventions on indices60–79 of the same
0–79 persistent prefix. IDs/counts/bbox survive the wrong-ID permutation. Pixel
shift admission failures, if any, are transport/admission results rather than
proof of reprojection rejection. The index60 intervention never moves based on
qualification or truth; missing startup candidates mean unavailable
post-candidate coverage. No GT, threshold fitting, seed selection, calibration
fit or automatic correction is introduced. Optimization may absorb wrong
geometry or bias, so the eventual response is evidence to measure, not a
promised rejection.

A later native/WASM stage must rebuild the changed estimator TU and new bridge
and diagnostic caller, verify actual header/link/object closure before reusing
unchanged objects, preserve licenses and original outputs after stripping only
this extension, and retain a fresh compiled-artifact receipt. Proposed serial
backend budget is 900s, with fixed 60s backend parity/negative work only after
an independently checked new artifact exists. Separate prospective 120s source
controls cover the 21 Python controls, real projection/bridge C++ compilation
and execution, and C++→Python packet validation. These are proposals, not executed
or CPU-released stages. Low fitted pixel error will still not prove physical
correspondence, metric scale, calibration, observability, walking accuracy or
recovery. All geometric inlier, covariance, recovery and physical qualification
fields stay null/false.
