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
