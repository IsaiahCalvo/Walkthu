# Frozen native-only method before compilation or authored image execution

Source closure: Debian OpenCV4.10.0+dfsg-5 selected primary-source URLs in
source-acquisition.json, transfer<=16MiB/source<=32MiB.26files598,653B acquired;
no archives, packages, dataset or unreviewed dependencies. All seven Debian
patches are pinned: build/docs/packaging changes, no selected FAST algorithm
patch. Actual target numerical source: unchanged FAST_t template<16>,
makeOffsets and cornerScore<16>, scalar branches CV_SIMD128=0/CV_TRY_AVX2=0,
VERIFY_CORNERS=0, original default FAST9_16/nonmax=true. Keep full original
Basalt detectKeypoints body with EDGE_THRESHOLD19, grid40/one per cell,
threshold40/20/10/5 and response-only sort. No tie-break additions or tuning.

Explicit adaptation: own bounded Mat/InputArray/KeyPoint/BufferArea memory/view
surface only, not full OpenCV API/core. Copy/inputview size<=640×480 with
stride<=width+4096; required span checked before access. Six typed-aligned
scratch buffers with <=641 elements each; no globals, pool history or detector
substitution. Omit OpenCL/OpenVX/customHAL/AVX/SIMD/object-API dispatch. All
numerical function text remains verbatim; generation hashes/stripping tests
check this, symbol names differ only to link native comparison controls.
Original BSD3 Rosten/Basalt and OpenCV Apache2/package notices remain explicit.

Four native executables, one serial <=180s configure+compile attempt. Reuse
exact original GNU14 keypoints.cpp.o (originalsource/compilecommand/object
hashed), unchanged backend archive for VioConfig, and genuine OpenCV4.10 ELF
runtime/headers. No backend rebuild or compiler retry. Native recipes:
frontend_threaded(original),frontend_direct(thread removed only),frontend_scalar
(direct +actual extracted scalarFAST/Basalt detector),detector_compare.

Native subprocess runtime<=30s total including 4s reserved INSIDE each remaining command budget
for whole-owned-process-group cleanup. Fixed seven jobs: each frontend executable
once with actual OpenCV default optimization and once optimized-disabled, then
detector_compare matrix. Three authored in-memory sequences per frontend:
nominal translated texture,empty,frozen;16frames each,320×240/50ms exactint64.
All six binary full ordered ID+affine outputs must byte-match, with exact
aggregate counts. No coordinates/images are copied to Git or messages.

Detector comparisons use two seeded textures,empty,two frozen repetitions,tied
ring corners,40×40edge/border,nonpacked stride/crop,6×6 and7×7border cases.
Every input uses thresholds40/20/10/5,nonmax true/false, both native default and
optimized-disabled. Compare ordered full KeyPoint fields exactly. Eligible
320×240 inputs also compare full original Basalt detector vs exact function
extraction vs scalarFAST, with empty and occupied-cell contexts. No pre-sort,
relabelling, relaxed tolerance or post-result tie repair. Default-disabled ISA
and stdlib tie differences, if present, remain failures; samples do not prove
universal equivalence or WASM portability.

Fresh UUID/pending-false/all7job denominators/history and fail-closed receipts.
One native build and one runtime claim, no hidden retry. All source/object/
header/tool/native dependency pins verify pre/post. New externaldisk<=128MiB,
childfile<=32MiB, outputreceipts<=1MiB; source acquisition budgets independent
and lower. Sources/prepared TUs and all binary outputs/logs stay in this lane's
external root. No C++ compiler or detector execution until independent source
preflight and explicit parent CPU release. No WASM compile, public sensor
replay, phone/app integration or native/metric promotion authorized by this method.

Pre-compile mechanical amendment: retain initial-native-freeze.json before adding
explicit inclusive compile-wall failure and per-run exception receipt updates.
Source fingerprinting/report IO is recorded outside native subprocess sums;
no compiler or detector has run during these source-only controls.

Precompile independent-audit amendment: preserve pre-audit-native-freeze.json.
Pin the actual compiled local ../basalt-runtime/authored/common.h and verify its
bytes equal the declared original copy; another worktree's pin cannot substitute.
After EACH child (including a failed/final child), measure aggregate external
files and fail above128MiB before continuing/publishing passed. Recheck before
success; preaccount external result-receipt growth and check after publication.
Failures retain files and record per-file byte accounting; failure metadata may
add a small amount after the sampled guard measurement. Reservations are
admission checks, not proof of a filesystem quota: aggregate usage can transiently
exceed128MiB while a child writes multiple files before its exit. No hard quota
is available here.32MiB per-child regular-file caps remain hard, while aggregate
exceedance is detected after child exit and can never become a passed receipt.
No artifacts are deleted to manufacture compliance. Authored sparse-file controls
exercise final compile/runtime-child aggregate exceedance without a compiler,
detector or image execution. Algorithm/config/test-image policy stays unchanged.
