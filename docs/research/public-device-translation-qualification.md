# Public conditional candidate translation assessment

The completed public prefix produced 26 scoreable conditional poses over
1.250056052 seconds. After one fixed first-pose rigid alignment, the 25 later
poses have 4.245mm translation RMSE and 6.167mm maximum error. This is a very
low-motion segment: reference path length is only 13.471mm and net displacement
4.486mm. These results do not establish walking accuracy, phone performance,
long-term drift, heading, floor transitions or live positioning qualification.

The upstream replay remains **failed**. Its prefix completed60/60 and produced
these26 candidates, but its UI heartbeat gate failed at450.9ms; the nominal run
completed2/3 dispatched frames before deadline; full/prefix comparison is
incomplete; the frozen negative is unknown. This assessment does not turn that
attempt into a runtime pass. All candidate executions and publication b8d00ab
were sealed before this scorer opened reference rows.

| Fixed assessment quantity | Actual result |
| --- | ---: |
| Candidate indices | 34..59, exactly26 |
| Bounded query-time reference coverage | 26/26 |
| Reference interpolation bracket width | 8.333ms for all26 |
| Translation RMSE including forced anchor | 4.163mm |
| Translation RMSE excluding forced anchor | 4.245mm (25queries) |
| Maximum translation error | 6.167mm |
| Endpoint translation error | 5.844mm |
| Reference path / net displacement | 13.471mm / 4.486mm |
| Estimated path / net displacement | 23.071mm / 7.238mm |
| Adjacent translation-step error RMSE | 0.795mm (25steps) |
| Endpoint error / reference path | 43.38% of a13.471mm path |

The ratio's tiny denominator makes it unsuitable as a general drift rate. The
estimated path is appreciably longer than the reference path despite millimetre
absolute errors. No error cutoff or model changes were chosen from these results.

## Independent reference and fixed method

The cached author TUMVI documentation says calibrated datasets have consistent
camera/IMU/GT timestamps, corrected IMU measurements and GT poses already in the
IMU frame. Original Basalt's `read_gt_data_pose` reads timestamp ns, position
metres and WXYZ quaternion as T_world_IMU. This matches the actual source output
`Basalt-local-world-from-IMU-body-T_world_imu`; no marker/camera transform or time
offset was added. Room1 has trajectory-wide MoCap, sampled nominally at120Hz.
Its metrology/acquisition uncertainty is not quantified by this assessment.

The protocol was sent to root before candidate or GT row access:
SHA256 `d7f2579116af8ae184f2f67c47044d164bbd7ab334a66533a00c5d8f95ba24b5`.
The unchanged numerical scorer SHA256 is
`82c0ad11ab2df48e939867201b2f218009d7bf0861f808bf5cd6439d4be9c9bd`.

Only the first conditional candidate and its query-time reference determine one
SE(3) transform. Scale stays exactly1; there is no later anchor, trajectory fit,
clock fit, seed search or future endpoint fitting. Reference association uses
exact int64 ns and the immediate surrounding reference rows, with total bracket
width<=20ms; position is linear and orientation shortest-arc SLERP. No
extrapolation. The first reference orientation supplies all three alignment
angles, so this is an offline evaluation and does not prove that one user fix
can register a live trajectory. No reference enters the estimator.

Input hashes are pinned in the experiment's inputs.json: sealed556,360B prefix
`033c196bf1c035f4d00438b1cca643b84033796f587485733b4539fb5e1d952a`,
independent1,876,721B/16,541-row reference
`24c577e2dcddcd54a4b5d9d988277d00b3b1b64785033bce93775da75eb95fa5`,
module `922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f`,
and upstream publication
`7f1b29e3d1398e68c0b058e82041378264e9d52faf5d762afb02932124ab1725`.
Source clocks, consumed-watermark and frame provenance remain in that exact
sealed local source file; source ns is never converted through floating point.
No raw rows, coordinates, features, images, absolute timestamps or alignment
matrix are committed or printed.

## Actual execution and retained failure

All12 authored geometric/negative controls passed before reference loading:
arbitrary rigid orientation/translation, no scale/future fit, missing first
anchor, no extrapolation, exact bracket boundary, large int64 clocks, equivalent
quaternion signs, metric length, missing-gap path exclusion, zero-motion
denominator, duplicate clocks and malformed inputs.

Initial execution computed the aggregate, then exited1 while finalizing cleanup:
this runtime omits `/proc/PID/task/PID/children`. The executed runner, pending
receipt, controls, aggregate and terminal failure are retained unchanged in
`results/initial-runner-failure`. Its final duration was not saved; there is no
claimed combined elapsed pass. An early hypothesis of namespace mismatch was
disproved by a metadata-only check of matching process IDs.

Only the cleanup runner changed, to a bounded /proc parent-ID scan with unknown
on incomplete access; no numerical or reference policy changed. Corrected
execution exited0 in **2.246855420s**, pinned to CPU2. All12 controls pass again;
all6 numerical/protocol input source files and8 external input pins match before
and after; the aggregate is byte-identical to the initial calculation;0 owned
children were recorded. This single-process runner creates no subprocesses.
The original180s execution protection and corrected160s external timeout are
retained as separate attempts; the failed initial interval is not silently reset
or presented as part of a proven combined wall time. No archive rehash, dataset
replay, app changes, network, build or new dependency was used. Root's parallel
APK work used other CPUs; this is not a latency benchmark.

Final receipt SHA256
`37d90bd250cf8f80bb2176ca9ae0342a0940faddf6787beef2f08d5212747912`;
aggregate SHA256
`b2b3df5bf260f574fc3d9a975e7aba1017cb3cc55e9815503f4bbe2cff58dd81`.
Scoped checks only; no new full monorepo verification claim. Root owns the
separate integrated app/build gates. Reproduce with Python3.12.14 using run.py,
an unused external --output directory and the protocol hash above.

Next executable task: repair the actual nominal worker deadline/UI liveness
failure and complete the already declared121-sample causal room1 run, then
predeclare a longer, motion-bearing reference assessment. Preserve all original
visual/graph/optimizer gates and this26-query result. Do not infer a walking
qualification from this almost stationary prefix or request a new phone walk.

Dataset attribution: David Schubert, Thore Goll, Nikolaus Demmel, Vladyslav
Usenko, Joerg Stueckler and Daniel Cremers, *The TUM VI Benchmark for Evaluating
Visual-Inertial Odometry*, IROS2018. Dataset CC BY4.0; original scorer MIT.
Primary source: https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset.
