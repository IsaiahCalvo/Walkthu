# Fixed native raster comparison, before outputs

Three original normalized-patch Flow profiles fixed upfront: provided reference
320×240 INTER_AREA; exact native tracking-320x240 cap yields240×240 on full512square;
diagnostic-160x120 cap yields120×120. Each first201 chronological original20Hz
camera0 images (~10s), independent first101 prefix, empty1/frozen2:915 queries,
12 independent cases. Same source PNGs/clocks/raw author-corrected IMU, exact raw
source digests across profiles. Pixels deliberately differ. No data/GT acquisition
or truth read/selection. This known development interval is not a holdout.

The checked native7d12 frontend cannot accept new dimensions: ingress calibrations,
headers, image allocation/row strides are hardcoded320×240. Recompile ONE ingress
TU with only dimension parameterization for the three allowed sizes; immutable
original Flow/config/detector/backend numerical equations/objects unchanged.
Fresh binary must reproduce exact original48 authored320 affine packets byte for
byte, preserve zero IDs/full six coefficients and pass deterministic48-packet
repeats at each raster plus6 real native scope/clock terminal rejections before
public images.18 Node+8 Python authored controls precede compilation. Native
selftest10 assertions unchanged. No stubs or fabricated native-ready result.

Use unchanged659 lifecycle backend/host and exact b175548 rolling-four-set leaf;
config15 gives16 actual inclusive attempts.30current/30persistent/.05coverage,
8 exact landmark-host identities across ALL3 transitions, complete solver/
observer/clock/owner/fatal checks unchanged. Sticky loss, no world reset or
provisional pose on nonconvergence. All physical/native/accuracy authority stays
unknown; conditional configured model/gravity assumptions stay explicit.

Source sampler is actual pinned CaptureContracts.copyGray: scale=min(1,capW/cw,
capH/ch), positive floor output dimensions, sampleX=left+floor((2*x+1)*cw/(2*ow))
and likewise Y. Declared crop full[0,0,512,512], no rotation/mirroring, independent
public uint16→gray8 conversion only after selecting raw pixels. Reference instead
converts uint16 to float64, AREA resizes, then floor/256. Do not conflate with a
historical prequantized gray8→AREA producer; no historical pixel parity inferred.

ProvidedDS nominal pixelcenter K: focal*=out/512, center=(center+.5)*out/512-.5;
xi/alpha and mono T_imu_cam retained. Native nearest grids are NONAFFINE for both
512/240 and512/120. Actual sample coordinate differs from nominal continuous
center by≤.5 source pixel; this is deterministic quantization, not physical
camera calibration/error qualification or an exact new K. No inferred extrinsic,
clock mapping, acquisition uncertainty, walking direction or physical height.
No claim of an actual phone crop/resolution/cadence or released app profile.

Whole900s including pure controls, cache/source guards, one ingress compile≤330s,
link≤45s, selftest≤15s, authored native streams≤90s, public12cases and cleanup.
Execution880s; final20s reserved for guards/cleanup/publication. Public nominal
≤180s/prefix≤100s/negative≤35s each also limited by remaining execution. Monitored
512MiB aggregate+512MiB reserve, hard32MiB/file/1MiBrow, one ACK before decoding
next camera. Raw images not copied; exact pre-call ABI tapes/raw rows/profiles
external fresh UUID only. All12 denominators initialized even on failures;
partial/missing/timeout/guard/cleanup failure retained, no silent retry/shrink.

All3 causal101 comparisons consume full201/101 denominators. Exclude only four
actual host emission/receipt clock names; preserve IDs/full affines/raw clocks/
consumption/graph/solver/pose/candidates. Actual empty/frozen0candidate +source
poison/no-reentry required. Sourceclock/epoch/rollback/dilution/lineage negatives
inherited authored leaf controls remain software-only. CPU3 only, other owners
on0/1/2/4 and shared cache/memory may overlap; no responsiveness/native-latency
or physical accuracy inference. No app/default/asset promotion from this study.
