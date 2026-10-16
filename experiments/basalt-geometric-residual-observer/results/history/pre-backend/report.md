The new `experiments/basalt-geometric-residual-observer/` component implements
read-only **PRE/POST current-observation pixel reprojection diagnostics** using
Basalt's existing `computeRelPose`, current `getPose()` and calibrated
`linearizePoint` implementation. Authored Python and small real-projection/C++
plumbing controls now pass. The actual estimator TU and WASM artifact have not
been rebuilt or instantiated, no sensor/pose/truth rows or numerical replay have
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
and nonfinite residual. The fraction is explicitly **finite residual coverage**,
not the camera model's raw validity return alone. Finite errors have unweighted squared-pixel sum, pixel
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

A final lifetime review tightened invalid registrations further: after duplicate
or address-reused registration, subsequent capture is refused and `take()` drains
the target without exposing any retained PRE/POST rows. Incomplete metadata is
not permission to publish old scalar rows under a new caller scope. An actual
stdlib-only C++ control compiled and passed 11 checks in 2.793749s, including
retained old phases, failed registration, refused new capture, suppressed rows,
drain and a genuinely fresh registration epoch. Numerical projection/solver code
and valid-owner phase handling were unchanged.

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

Fifteen decoder, six preparation and six backend/context controls pass. The
authored projection C++ program calls the real Basalt projection function and camera on
tiny explicit values, tests finite zero/5-pixel/invalid/missing/nonfinite cases,
empty denominators, ID0, overflow, owner reuse and immutable target snapshots.
Its containers are authored interface fixtures, not a replacement estimator or
hardware proof. A second authored C++ program exercises the actual new bridge,
registration, empty phase, unknown build context and transport-overflow path.
The bridge program emits one fresh scalar-only packet for the actual C++→Python
serialization check; its 5px input is authored, and the separate projection
program checks the same explicit 5px example using real Basalt equations.
`build-plan.json` records exact control commands and existing source/tool/cache
declarations. No binary cache was copied. The standalone projection control
links the unchanged 207,488B pinned fmt archive, separately from any estimator.

`negative-plan.json` freezes baseline plus wrong-ID coordinate association,
fixed +8px x shift and +1rad/s gyro-x interventions on indices60–79 of the same
0–79 persistent prefix. IDs/counts/bbox survive the wrong-ID permutation. Pixel
shift admission failures, if any, are transport/admission results rather than
proof of reprojection rejection. The index60 intervention never moves based on
qualification or truth; missing startup candidates mean unavailable
post-candidate coverage. The plan binds the existing stereo tape/config/calibration hashes from the
completed runner source, with 320 fixed query slots per runtime (640 across
native/WASM), retaining failed/unexecuted/unknown slots. Its first80 prefix ends
at camera79’s first later raw IMU; gyro bias is limited to the declared
camera60-through-final-lookahead source-time interval. These are source
declarations; no tape or K/pose rows were opened to prepare the plan. Configured
calibration is an ordinary backend input; no GT, threshold fitting, seed
selection, calibration fit or automatic correction is introduced. Optimization may absorb wrong
geometry or bias, so the eventual response is evidence to measure, not a
promised rejection.

`build_backend.py` and `backend-build-plan.json` prepare a fresh 900s serial
native/WASM build: nine compiler actions and two links, including changed
estimator, separate new bridge and diagnostic reactor; existing native/WASM
math cache objects remain read-only. The builder checks original source/cache
and 1,740-header declarations, compares the existing SDK extraction with its
archive in an owned bounded child, captures actual preprocessor dependencies
before compilation, compares compile dependency sets, and rechecks bytes after
the build. Its Linux subreaper, identity-checked member signaling and repeated
adopted-child reaping follow the root gate pattern; final unknown/live/zombie
residue fails. All outputs go to a fresh external prefix. No heavy build has
started. Native loader tracing would be separate from numerical or parser proof.

The build requires explicit calibration/config files and image-processing
identity and compiles their hashes into the reactor extension. The future runtime
caller must use `verify_runtime_context.py` against the expected build receipt
before inputs; changed files or processing identity fail. These bindings identify
software inputs and never establish physical K, camera–IMU origin or timing.
Existing source/header/cache declarations are checked, not rewritten; this does
not claim complete operating-system/ABI attestation. No old compiled module is
promoted to having geometric diagnostics.

Fixed 60s backend parity/negative work follows only after a fresh artifact and
actual closure check. Memory exhaustion or a WASM trap may still terminate the
fresh runtime; ordinary C++ handled callback failures do not imply universal
fail-open behavior under the original WASM exception flags. Low fitted pixel error will still not prove physical
correspondence, metric scale, calibration, observability, walking accuracy or
recovery. All geometric inlier, covariance, recovery and physical qualification
fields stay null/false.

Actual authored evidence retains both early failures. The first O1/header-only
fmt compile timed out at its 55s cap (61.552811s whole attempt); its immediate
cleanup was false, and the compiler later became PID277970 zombie/PPID1 in group
277969. The separate post-exit observation had zero live workers but strict group
absence remained false. A first continuation assertion failed before spawning
because that cleanup flag was false. The next O0/header-only compile timed out at
100s (101.496302s attempt), with corrected subreaper/reap cleanup proving its new
group absent. Those failures remain failed.

Separating projection/Eigen from JSON serialization and linking pinned fmt
reduced compilation work without changing backend O1 flags. A subsequently
authorized complete 300s control run passed all six commands in 113.656006s:
21 Python controls, 46 real-projection checks, 17 bridge checks and real C++ JSON
decoding; all six launched groups were absent. Six new backend/context controls
then passed in 0.514020s/20. Finally the fraction field was named precisely
`finite_residual_fraction_of_stored_current`; a narrow continuation reran all
27 Python controls, rebuilt/ran the 17-check bridge, and decoded its packet in
28.720519s. Combined with the successful complete run, its recorded pre-final-
publication lower bound was 142.376492s/300. The real projection/helper bytes
were unchanged by that semantic field rename. CPU3 was shared with Gradle/root
work throughout, so none of these times qualifies performance. Current successful
groups were absent; this does not rewrite the historical zombie result.

Three additional actual-process controls passed in 5.806691s/20: a normal
leader, a separately-sessioned TERM-ignoring adopted child after leader exit,
and a real timeout retaining signal exit -9/failed command while requiring
strict cleanup. An extra combined 30-Python run subsequently failed its 20s
outer bound (actual outer -9, 24.525184s tool-observed wall). Its stdout completed
29 tests; the final detached-child test was interrupted with its inner receipt
still pending and cleanup unknown. The old leader group was later absent and
an exact authored-program argv scan found no current live match, but the
detached child's exact terminal identity was not retained. This does not prove
strict/global absence or a passing combined suite. The prior targeted 27-Python
and separate three-process passes remain separate evidence; no further broad
rerun was made. The prospective routine plan gives Python discovery 45s within
the same finite 300s ordinary-control ceiling rather than hiding this failure.

Receipts/logs and sanitized hashes are in `results/authored/` and
`results/authored-summary.json`. Binaries and authored packets remain external.
The final same-process publication/return tail is unmeasured; retained external
tool exits distinguish terminal success from persisted lower-bound timestamps.

The interrupted raw Python stdout ends with its original trailing space. That
exact evidence is retained; source/code/documentation whitespace checks exclude
raw `.log` files rather than editing or relabeling the captured bytes.
