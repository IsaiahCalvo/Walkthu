# Real Basalt optical-flow frontend in a persistent browser pipeline

The real original frontend can produce the IDs/observations accepted by the
persistent VIO API, and its per-image computation is already public. A small
thread-scheduling patch is concrete. Browser compilation remains blocked by the
original OpenCV FAST dependency: only native ELF/headers are cached. This source
study neither compiled a new target nor decoded/generated/replayed images. It
makes no browser, geometric recovery, calibration or phone-performance claim.

| Boundary | Exact original source surface | Consequence |
|---|---|---|
|Specialization|FrameToFrameOpticalFlow<float,Pattern51> in frame_to_frame_optical_flow.h; original public_vio.cpp constructs it directly|No factory/12 alternative template instantiations required|
|Native units|public driver/probe TU + src/utils/keypoints.cpp; cached VIO archive supplies VioConfig symbols|Actual frontend is not inside the headless backend archive; original public binary already contains this specialization|
|Input|OpticalFlowInput{int64_t t_ns,vector<ImageData>}; ImageData holds ManagedImage<uint16_t> and exposure|Copy into owned uint16 image; gray8 browser inputs require a frozen8→16 transform, not reinterpretation|
|Single image|public processFrame(curr_t_ns,input_ptr&)|One admitted frame can be processed directly; caller must enforce timestamp agreement/order and completeness|
|Scheduling|Constructor starts std::thread; processingLoop pops a capacity10 queue and forwards nullptr EOF; destructor joins|Removing thread launch/join is necessary for synchronous WASM; direct processFrame avoids blocking pop|
|TBB|parallel_for blocked ranges for pyramids/tracks; concurrent_unordered_map; bounded output queue|Existing full-range serial shim covers these APIs; native-vs-shim runtime equivalence still needs proof|
|Output|OpticalFlowResult t_ns,per-camera aligned_map<size_t,AffineCompact2f>,pyramid_levels,input_images|Keep persistent full affine tracking state; existing VIO consumes translations, and reactor accepts per-camera[id,x,y]|
|IDs|last_keypoint_id starts0 and increments on new detections; retained tracks retain IDs|Preserve0 and monotone identities; reject overflow aboveINT32_MAX because VIO narrows toint; old JS-only positive-ID wrapper cannot transport0 unchanged|
|Current reactor|Exact int32 IDs including0; <=512 observations/camera; source-ns text; one pending camera|Compatible data shape without canonical/app/reactor edits here; no truncation if upstream exceeds cap|

The minimal generated header patch removes only `<thread>`, constructor thread
launch, join destructor and its member. Source controls compare the entire body
from processFrame through trackPoints/trackPoint/addPoints/filterPoints byte for
byte against pinned original source. Three Python controls pass; this proves
source preservation, not compiled or runtime equivalence. A native authored
parity probe and CMake recipe are provided but UNCOMPILED/UNEXECUTED.

The original frontend already replenishes each frame. addPoints retains current
IDs, detects empty grid cells, allocates new IDs immediately and performs stereo
matching/filtering when multiple cameras exist. With the actual TUM-VI config,
grid40 at320×240 supplies48 cells, not a strict total-track cap because tracks
can migrate between cells. Detection uses raw uint16>>8 per cell, OpenCV FAST
thresholds40,20,10,5, response-only sort, at most1new point/cell and original
EDGE_THRESHOLD19. Preserve these exact rules; the JS replenishment candidate is
not the original algorithm. Do not convert a predicted cell count into a
promise of30shared IDs, geometric inliers or visual observability.

The detector dependency is precise. keypoints.cpp includes features2d/imgproc
and OpenGV; only detectKeypoints is required by this specialization. Other
functions bring unused mapping, BRIEF-like descriptors and OpenGV RANSAC. An
exact function extraction could omit those unused functions, but still requires
real cv::Mat,cv::KeyPoint and cv::FAST. Existing native package version is
4.10.0+dfsg-5; native ELF cannot link into wasm32-WASI. No FAST implementation
source or OpenCV WASM library was found in the cached workspace/source paths.
The exact downstream OpenCV source-unit closure cannot be claimed before that
source exists and is inspected; substituting JSfeat would change the method.
The factory optical_flow.cpp is unnecessary and would instantiate12variants.

The source frontend supplies no source-clock epoch, ordering/rollback, duplicate
frame, repeated-pixel or source-to-host qualification. processFrame can accept
an arbitrary timestamp and does not read IMU. Frozen images can still track;
external source guards must reject them. Exposure is carried but unused by this
specialization. Keep sourceint64 ns separate from software receipt/presentation
and backend raw-popped IMU watermark. Dataset K/extrinsics do not calibrate a
phone or establish acquisition age. Source/capture failure must never silently
reset world state or clear the existing loss latch.

Memory ownership also needs an explicit bridge. Frontend transforms keep
input_images and old/current pyramids. VIO stores OpticalFlowResult pointers in
prev_opt_flow_res until marginalization, so directly passing raw images can pin
more than a single frame. Current reactor translates feature packets into new
OpticalFlowResult without images; a future pixel module can retain its own full
frontend state and hand only observations to VIO. The numerical measure path
uses translations, but raw-result-vs-observation-only runtime equivalence remains
a required proof before claiming that adaptation qualified. Original affine
linear state must remain in the frontend across frames.

Original Basalt/headers are pinned to0f3b2b52c807f70ff4e2973ce253c73329eea7bc and
aa441ba3e51050c47ba1902537792a2e4db7e43d. Source hashes and prepared-header hash
are recorded in results/source-feasibility.json. Existing serial shim and the
current reactor source are fingerprinted read-only. Original code keeps BSD3
notices; wrappers are MIT. OpenCV package notices include Apache2/BSD and other
components: an exact target-source license closure is required before shipping.
The large native imgcodecs/system closure remains local/undistributed and is not
a proposed browser bundle. Raw pixel ingress avoids decoder/imgcodecs needs.

The next executable task is bounded native authored scheduler parity using the
cached actual frontend, then exact detector-source closure and WASM parity.
A fixed320×240 original20Hz known-room1 diagnostic is separately proposed only
after those proofs and parent approval; it is not run or scheduled here. Details
and proposed bounds are in experiments/basalt-browser-frontend/next-task.md.
Canonical frontend, actual app and root reactor remain untouched.

## Selected-source closure amendment (still uncompiled)

The parent authorized free matching primary-source acquisition after the initial
study.26selected Debian4.10.0+dfsg-5 files,598,653B total, were fetched with exact
URL/hash/byte receipts under16MiB transfer/32MiB source caps. No full archive,
package installation or dataset was acquired. Selected FAST/core and seven
Debian patches/notices remain external. Source-acquisition policy was frozen
before transfer. No patch changes selected detector equations; one core-private
build-directory patch affects an unselected full-core alternative.

The exact small target boundary is now concrete: original OpenCV FAST_t<16>,
makeOffsets and cornerScore<16> numerical function text, original Basalt
keypoint-grid function, and original float Pattern51 frontend header. An explicit
bounded image/storage adapter supplies only Mat/InputArray/KeyPoint/BufferArea
operations exercised by those functions; it is not full OpenCV core/API.
Original numeric source, nonmax strict comparisons, score, scan and border loops
are unchanged. SIMD/AVX/OpenCL/OpenVX/customHAL and other detector dispatch are
omitted explicitly. Actual full-core alloc/matrix/buffer sources were inspected
and pinned as references but are not claimed to be compiled by this target.
No substituted detector, new score threshold or response tie-break is introduced.

The scalar target's OpenCV numerical closure is two original source files plus
the adapter and preserved notices; no additional OpenCV source is silently
required. Basalt/Eigen/Sophus/cereal/fmt/JSON/TBB headers and native comparison
runtime are existing pinned cached dependencies. Generated extraction hashes,
original function hashes and all receipts are saved. One initial nonunique
source delimiter failure is retained; the corrected exact boundary changes no
numeric source. Scalar bodies are still uncompiled and unexecuted.

The frozen native method adds full detector extraction parity and authentic
OpenCV default/optimized-disabled comparisons for seeded,empty,frozen,tied,
edge/border,stride/crop inputs and40/20/10/5thresholds/nonmax modes. Native
scheduler controls compare ordered IDs and full affines from threaded, direct,
and direct+scalar frontends. CMake reuses the exact previous keypoints object;
no backend rebuild. Proposed180s build/30s runtime caps are enforced by a
source-prepared fail-closed runner; neither build nor run has been invoked.
Any ISA or response-sort tie differences must be retained, without tuning.
Native samples cannot prove all-input or cross-stdlib/WASM equivalence.

Next executable task is independent pre-data source review and parent-assigned
native parity CPU slot. WASM remains a separate uncompiled target: memory ABI,
compiler exception/trap behavior, serial-TBB parity and cross-stdlib tie behavior
still need actual proofs. No public320×240 sensor diagnostic is authorized yet.

Precompile review found and corrected two source/method gaps before any native
attempt: the actual local relative common.h include is now pinned and checked
against the declared original, and aggregate disk usage is checked after every
child and before passed publication.12 cheap source/resource controls pass,
including wrong-worktree header identity and final-child aggregate overflow.
Prior source freeze is retained. No compiler or detector has run.128MiB is an
admission/post-child/publication guard, not a hard filesystem quota while a
child writes multiple files; transient exceedance can occur and must fail with
artifacts retained.32MiB per-child regular-file limits remain hard. Failure
receipts preserve byte accounting rather than deleting evidence for compliance.


Actual bounded native attempt (no authored parity execution)

The reviewed freeze `3cbabc73041cdcd35b7461a1bc02e11b8725fba396638383bd369d972dbb3835` was attempted once after explicit CPU release. Configuration completed in 0.841s; the serial compilation child timed out with exit124 after 175.832s, including its reserved cleanup handling. Their measured child wall times sum to 176.673s. The frozen 180s build budget was not reset or retried; source verification and publication work are recorded separately from child time.

The extracted scalar FAST object compiled, and the original threaded and scheduling-only direct frontend targets compiled and linked. Compilation was interrupted during the scalar frontend probe translation unit. The scalar frontend and detector-comparison executables do not exist. This is a build-budget failure with partial compiled evidence; it does not establish detector or scheduler equivalence.

All seven authored parity jobs remain unexecuted because the complete four-binary prerequisite failed. No target program, authored C++ image generator, public sensor replay, WASM port or app integration ran. The two linked targets each resolve 21 dependency files whose actual bytes match the pre-data source/runtime closure. All 4,837 selected source/tool/header/object pins and 207 original runtime leaves still match after the attempt, with original Git sources clean. The failed build's external artifacts total 3,359,264 bytes and remain retained. Exact hashes and byte counts are in `results/native-partial-external-inventory.json`; compiled dependency identities are in `results/native-partial-compiled-closure.json`.

The build parent exited. Independent process inspection found zero live owned workers and two adopted zombies: PID191235 in group191234 and PID191516 in group191514, both with no executable. The original process-group receipt reports no active workers; the separate inspection does not claim those groups have disappeared. CPU was explicitly released to the parent's app checks. The earlier source-only publication manifest and audit snapshots remain historical and unchanged; the additive partial-native manifest describes this actual outcome. Native-qualified positions remain0. A separately reviewed exact-cache continuation would be needed to finish the remaining translation units and links before any of the seven jobs can run; no continuation is executed or implied here.


Actual authored native parity, separate post-build authority

All seven frozen authored native jobs now pass: the original threaded frontend, direct scheduling adaptation and direct scalar-detector frontend produce six identical full ordered ID/affine streams; all160 FAST and56 grid comparisons pass. Original ID0 remains unchanged. The actual result and its limits are in [the native parity report](../../experiments/basalt-browser-frontend/results/postbuild-runtime-report.md).

The two earlier build receipts remain failed and313.717s of charged history is preserved. A new independently audited post-compilation four-ELF/953-dependency authority admitted these exact artifacts before their first authored runtime. The previously unpinned system TBB remains disclosed; no historical fully pre-attested build is claimed. This provides sampled software integration/parity evidence, with no WASM, public sensor replay, browser/phone timing or native-qualified tracking. The previous source investigation is retained unchanged as results/source-investigation-before-native-parity.md; earlier publication manifests remain historical snapshots.
