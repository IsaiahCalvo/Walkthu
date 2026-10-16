# Frozen iteration-factor translation qualification

Source prepared before opening any new candidate or GT row. Four and only four
sealed nominal201 cases from upstream0ebe4f0 are fixed in inputs.json. No selection
by GT/error: baseline8 indices34..139, baseline16 and quota60x16 indices33..157,
quota60x8 indices34..142. All201 packets must be present; startup waiting and
post-loss unknown remain denominators, never filled from raw rejected poses.

Reuse the existing MIT public-device-translation-score/assess.py unchanged;
its12 geometric controls are already tested and are not rerun here. New authored
controls qualify the adapter and full201 coverage/extent only. Existing primary
TUM VI author and Basalt loader sources remain pinned: corrected GT is already
world-from-IMU, timestamps share the author common nanosecond clock. Do not apply
T_BS/camera extrinsics twice. Dataset CC BY4.0 attribution: David Schubert,
Thore Goll, Nikolaus Demmel, Vladyslav Usenko, Joerg Stueckler, Daniel Cremers,
The TUM VI Benchmark for Evaluating Visual-Inertial Odometry, IROS2018.

Exact integer ns association; immediate reference bracket <=20ms, no extrapolation.
Fixed SE3 from each case's FIRST eligible candidate orientation/translation and its
reference only, scale1, no future trajectory fit. Reference interpolation is an
independent post-seal score, never causal estimator input or parameter selection.
Report existing translation metrics including/excluding forcedzero anchor,
matched eligible reference path/span, and independently full201 reference path,
endpoint and duration at camera query times. This sampled path is not full120Hz
MoCap arc length. Missing reference interrupts path accumulation. No threshold
changes method acceptance, live/device qualification or automatic registration.
All methods remain conditional; heading/carry/floor/physical uncertainty unknown.
First-anchor GT orientation exceeds the app's manual one-point fix knowledge.

Python stdlib, single CPU2, 170s execution +10s cleanup <=180s whole. No subprocess,
network, estimator, replay or image/archive read. Source and exact bounded input
hashes verified before AND after. Controls run before any GT body access; all four
sealed raw cases are parsed/validated before loading GT once. No partial results
are called complete. Failure emits only sanitized type and execution phase; raw
poses, clocks, reference rows, alignments, images and tapes never enter Git/logs.
Only aggregate JSON, counts, hashes and code published. Existing upstream16/16
operational comparison pass is not tracking success. No product default changed.
