# Fixed post-seal rolling-policy translation comparison

Freeze before opening any real candidate or reference row. Exactly three nominal
201-query sealed methods: rolling-policy168 at33..200, historical original Basalt
frontend163 at33..195, JS125 at33..157. No estimator rerun or seed/threshold/config
change. JS policy/result seals b175548/2a7780a and historical daab1d2; exact opaque
inputs are in inputs.json. Every waiting/lost query stays unknown in the201
method denominator. New policy eligibility does not retroactively fill the old
method's rejected positions.

Reuse public-device-translation-score/assess.py math and iteration-translation-score
full reference extent unchanged. Actual659... compiled reactor serializes
state->T_w_i translation and WXYZ unit quaternion directly. TUM VI corrected GT is
already world-from-IMU with common author nanoseconds; do not apply T_BS or camera
extrinsics again. Bound exact integer association by immediate GT bracket<=20ms,
no extrapolation/clock fit. Fixed first candidate index33 provides one SE3 from
that query's reference orientation/translation, scale1, no future trajectory fit.
This anchor has orientation information unavailable from a single app map tap.

Report full eligible spans with/without forcedzero anchor, full201 sampled
reference path/endpoint/duration, and fixed common intervals33..157 for all3 and
33..195 for original estimator policies. Crosscheck all168 rolling candidate
poses/provenance against exactly the same raw original estimator query. Common
original163 scores must match. No aggregate accuracy ranking across different
eligible spans. Sampled reference path is not full120Hz MoCap arc length.

Single CPU1, stdlib Python3.12 already installed,170s execution plus bounded cleanup
within180s whole. Original12 geometry controls plus12 new adapter controls run
before real inputs/GT are opened. All selected sealed byte hashes and source
hashes before/after; complete terminal non-GT producer receipts required before
rows. All3 complete timelines validated before one reference parse. No subprocess,
network, images, archive, native/JS/WASM backend, estimator or calibration execution.
Mandatory stdout records actual post-receipt-write wall; persisted receipt time is
a lower bound. Failure stays failed and logs only sanitized phase/type. Raw rows,
poses, source clocks, transforms and reference values stay external. Only hashes,
counts and aggregate errors published. This is a10s development-window score,
not heldout, phone/carry/heading/floor/live or whole-building qualification and
cannot promote an app default. Other jobs may share host memory; no latency claim.

Dataset CC BY4.0 attribution: Schubert, Goll, Demmel, Usenko, Stueckler, Cremers,
The TUM VI Benchmark for Evaluating Visual-Inertial Odometry, IROS2018.
Primary author https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset.
No dataset reference or sensor rows are redistributed.
