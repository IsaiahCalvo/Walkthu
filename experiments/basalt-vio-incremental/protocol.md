# Actual full Basalt target-at-a-time kernel, frozen before executable runs

Owner authorization: parent Goal explicitly authorizes this isolated lane from
root a2776d3, owns only experiments/basalt-vio-incremental/** and its resultsdoc.
Original pinned Basalt/source/dependency/SDK caches, authored native fixtures and
full WASM batch milestone remain immutable. No downloads/newdependencies/data,
paidservice/AI/customeruploads/phonewalk/phonepublish/QRchange/productionmerge.

API: explicit typed IMU ingestion, one-camera-target pump, explicit EOF. IMU
Accepted/Duplicate/Invalid/Closed differ from actual consumed watermark. Pump
WaitingImu/WaitingOutput/Emitted/Duplicate/Invalid/Closed never silently become positions.
Keep original worker state (previous frame, calibrated IMU lookahead, bias and
noise vectors) across calls. Preserve the exact original one-target numeric body
except unreachable queue-underflow breaks become terminal errors; preserve the
entire measure/optimization/marginalization suffix byte-for-byte except the
existing raw-consumption/emission observer. No equations/calibration tuning.
maybe_join/destructor never run a hidden batch or EOF; finish is explicit.
The legacy explicit-pose initialize(t,pose,velocity,bias) overload is unsupported
and throws before any mutation, including on active engines; explicit user fixes
remain a separate registration/provider boundary, never assumed native poses.

Atomic preflight: require monotonically ingested finite raw IMU through a strict
lookahead after target, with no IMU gap>100ms, before any pop/calibration/integration.
Without it, Waiting consumes0/emits0 and does not modify numerical state. First
target cannot precede first raw IMU. Maximum300 queued IMUs; native class capacity
unchanged. Camera deltas>250ms, invalid features or IDs>2147483647, conflicting
same-time payloads, backwards/negative clocks and malformed/nonfinite inputs
return Invalid and latch failure until fresh-engine reset. Initial biases must be
finite before state allocation; invalid initialization throws terminal error.
Admit1..2 calibrated camera observation maps,<=512features each/1024total,
<=2 bounded pyramid maps(<=512each), finite full affine matrices and no attached
input images; reject before copying. These resource caps are declared before
numerical execution (existing authored generator has189world landmarks). Exact last accepted
IMU or exact last processed camera duplicate is idempotent and emits nothing.
Preserve owned IMU/frame snapshots. EOF is idempotent and distinct from temporary
no-data, loss and reset. A fresh engine resets queues/bias/state/clock lineage;
its physical world is unknown, never continued or glued to a previous epoch.
Initialization requires an empty dedicated state-output queue, no visualization
or marginalization sinks. Its capacity is16. WaitingOutput yields before any
numerical mutation when full; finish returns false until space permits EOF,
without silently closing. No blocking push is allowed in the supported API.

No camera pose/phonecalibration/frame/clockmapping/heading/floor qualification is
inferred. Actual emitted estimate is current target, never backfilled; exact raw
int64 ns consumption watermark is separate from ingress and host timing. Ideal
fixture supporteligible is not native/live qualification; all native qualified
positions stay false. Pressure is not input to this backend: ancillary pressure
changes cannot manufacture displacement or change numerical state.

Compile queue: after JS wrapper→grid→deviceenvelope→parentbrowser lanes release.
Freeze exact source/API/patch/tool hashes and get independent sourcepreflight
before compiler. One separately persisted900s wall budget including preflight,
pauses/amendments, native first thenWASM; one compiler, max180s/unit and90s/link,
max3 attempts, no source edits during an attempt. Rebuild affected estimator and
driver objects; reuse others only with exact compiler/source/include/ABI evidence,
not an assumed header shortcut. No CMake wholedependency rebuild. Native baseline
library and WASM14math/fmt objects remain read-only. If time/compatibility stops
progress, retain commands/exit/timeouts/object identities and unprocessed work.
Official -fignore-exceptions applies only to NEW WASM estimator0/driver/control
translation units (parent explicitly approved before compile); cachedmath1..14
retain exact old flags/bytes. Actual same-flag throw/bad-bias/unsupported-seed
controls must hard-fail, never catch/recover. This inherits audited hard-fail contract;
no fake lpad/unwind/exception support. Memory64/512MiB,stack8MiB,module64MiB,
artifacts512MiB,files/log16MiB; outputs bounded and drained after each pump.

Actual numerical protocol: same existing authored stereo/mono/empty121 queries,
61-query prefix and121-query future mutation used by the batch milestone.
Do not regenerate fixtures or feed future truth. Verify existing native input/
output and WASM batch module/result hashes before row access. First use native
incremental vs original native outputs, then WASM vs original batch outputs and
native incremental. Full exact query/count/consumed-clock/frame/category coverage;
maxposition Euclidean1e-3 authoredmetres/.01degrees, and prefix component/sign-
invariant quaternion component<=1e-10. Preserve missing/extra/duplicate/reordered
outputs and every failed result. Empty visuals may be finite but eligible0.

Authored state controls before numerical fixture runs: repeated no-data calls
before firstinput/strictlookahead consume0/emit0; exactduplicates emit0; conflicting
or backwards/gapped clocks fail without output; newepoch reset equals freshengine
on sameprefix; EOF has no hiddenpump and rejects laterinputs; input/output
mutation does not affect retained state; loss/empty support stays unqualified;
pressure-only ancillary mutations leave IMU/feature estimates unchanged. Capture
actual ingress/consumed watermarks, target decision statuses and current output
snapshots at each step. Preserve failure and unknown even if no estimator runs.

Native/WASM numerical replay each<=120s total and30s/case, no threshold selection
or tuning after results. Controls are authored qualifications only, no physical
mobile performance or success claim. Runtime ownership and compiler release only
after whole process exit plus confirmed child absence. Only licenses/source/
patches/aggregate metadata and hashes inGit, never raw poses/features/GT/images.
