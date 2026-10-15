# Reusable indoor inertial tracking engines: source audit

Date: October 14, 2026 (America/New_York). Issue: KAL-506.

## Decision this investigation supports

Can Walkthru reuse a credible engine for passive building walkthrough tracking on iPhone, iPad, Android and Windows Surface, without site Wi-Fi positioning, installed beacons, extra hardware or deliberate camera scanning?

**Finding: reusable components and research baselines exist; none of the inspected projects establishes that complete product capability.** Start with a camera-free replay comparison, with separate treatment of initial location, direction, motion estimation, uncertain corrections and floor inference. Do not buy an accuracy promise from a demo screenshot or publish an estimator's own location as ground truth.

This is a bounded **source audit**, not a performance benchmark. Source, repository trees, license texts, selected model metadata and first-party papers/project pages were inspected. No engine was built or executed, no model inference was run, no released dataset archive was evaluated, and no live accuracy, battery, latency or background reliability was measured. “Runnable baseline candidate” below means that code and an identifiable input/output route exist, not that a successful run was demonstrated here. Specific gaps are recorded rather than silently treating README claims as validation.

## Ranking and production-input boundary

| Candidate | Classification and useful part | Production inputs / excluded dependencies | Reuse decision |
|---|---|---|---|
| **RoNIN** | First learned inertial **offline baseline candidate**; velocity and body-heading research reference | Calibrated accelerometer/gyro and orientation handling; known initial origin/alignment for map placement. Tango is collection/evaluation infrastructure, not a necessary per-sample input to the neural network. Existing evaluation loader is not a production adapter. | Strongest original lead for freely carried phone motion. GPL-3.0 code; released data and pretrained weights have a separate non-commercial research restriction. Research comparison only until rights and input parity are resolved. [R1–R5] |
| **HuMoLiRe** | First **map-aided PDR replay baseline candidate** and map-filter reference | Accelerometer/gyro, configured step model, initial position/heading and prepared wall map; ordinary PDR path does not require RoNIN or a live camera | Useful to test how much map constraints help and when they fail. README grants CC BY 4.0 to software and dataset; inspect inherited map-editor rights separately. No evidence of arbitrary carry or tablet generalization. [H1–H6] |
| **Fusion** (additional) | Most directly reusable **orientation/bias component**; runnable C/Python example candidates | Accelerometer/gyro; magnetometer optional. External-heading API optional. Needs calibrated sensor measurements and correct units/timing. | MIT, small portable C surface. Does **not** estimate position, steps, floor or body direction. Use as a controlled orientation alternative, not an indoor locator. [F1–F3] |
| **TLIO** (additional) | Strong **algorithm/filter reference**, conditional replay baseline | IMU-only filter route exists, but released runner loads VIO and defaults to VIO initialization; models require training; headset training domain | BSD software; dataset rights need archive inspection (published download is named `cc-by-nc`). Useful 3D displacement + learned uncertainty + EKF design. Not a drop-in camera-free phone/Surface engine. [T1–T5] |
| **IMUNavigator** | **Unverified integration demo** with a real camera-free branch; its ARKit cascade/alignment path is **dependency-excluded** for the baseline | Pure-IMU path uses CoreMotion/pedometer/device heading, sometimes CoreML velocity; ARKit supplies primary pose in fusion mode and automatic alignment reference | MIT repository license does not settle bundled model provenance. Read native sensor/UI plumbing as reference; do not adopt its “RoNIN” artifact or accuracy claims without validation. [I1–I5] |
| **PositionMe** | **Algorithm reference**; published fused results are **dependency-excluded** | Main fusion initializes from GNSS or Wi-Fi and corrects with Wi-Fi; floor/map features come from prepared floorplan data | No repository license found in inspected tree or README. Do not copy pending a clear grant. Its internal comparison explicitly fails as an independent accuracy benchmark. [P1–P5] |

These classifications apply to components, not whole repositories: a source file can be a valuable reference even when a project's evaluated configuration violates Walkthru's constraints. No phone result here demonstrates iPad, Android tablet or Surface behavior.

## Original lead audits

### RoNIN: meaningful evidence, restricted artifacts, nontrivial deployment adapter

The ICRA 2020 work collected 42.7 hours from 100 people using three Android phone models. A body-mounted tracking phone provided visual-inertial reference motion while the other phone could be handled naturally, including in pockets and bags. The target is the **person's body trajectory**, not necessarily the moving hand/device position. This makes it much closer to note-taking needs than a permanently forward-facing phone assumption. It still supplies no tablet/Surface evidence. [R1, R4]

The authors report ATE/RTE on multiple datasets and subject splits. For example, their project page reports RoNIN ResNet ATE 5.14 on unseen subjects in the RoNIN dataset. That is a dataset trajectory metric, not a promise that the user will always be in the correct room, nor a measured live Walkthru floor error. The paper's orientation handling and ground-truth alignment protocols matter to comparisons. The repository says that 50% of the dataset could not be published and that available models were trained on the entire dataset; do not assume a public-data retraining run reproduces the published model. [R1, R4]

The source makes the training/runtime distinction concrete:

- `GlobalSpeedSequence` obtains calibrated accelerometer and gyro measurements, uses orientation quaternions to rotate them, and creates **six feature channels: global gyro followed by global acceleration including gravity**. Tango position provides supervised velocity targets and evaluation positions; the initial Tango orientation and start calibration align the coordinate frame. [R2]
- `select_orientation_source` can force Android game rotation vector only, or choose between game rotation vector, gyro integration and EKF using recorded orientation error metadata. Selecting a source after observing its full-sequence error is not an automatic live selection policy. [R3]
- The inference algorithm need not consume camera data, but shipping the existing evaluation loader unchanged would retain unavailable reference fields. A deployment adapter must provide causally available orientation, initialization, calibration, timing and normalization, and must make body/map heading uncertainty explicit. This is an engineering inference from those input paths, not a claim that RoNIN requires Tango during ordinary operation. [R2, R3]

**Rights:** code is GPL-3.0. The first-party project site and current FRDR deposit explicitly restrict **data and pretrained models** to non-commercial/scientific research under a separate custom license. Do not distribute the pretrained model, or assume that a CoreML conversion removes those restrictions. Training new weights using separately authorized data is a distinct option whose rights and technical work require their own review. [R4, R5]

**Maintenance snapshot:** resolved head `805b7f0f28bb164ce89ada9ac05a9470dbe3d715`; repository last-push metadata was February 3, 2023. That describes activity, not a measured build failure. Python/PyTorch requirements and evaluation code are present; current-environment compatibility was not tested. [R1, M1]

### HuMoLiRe: actual wall constraints; a prepared map rather than PDF understanding

The IEEE Sensors Journal paper has a corresponding Python implementation, supplied IMU sequences, JSON wall maps, figure-generation scripts and experimental scripts. `perform_pdr` estimates orientation from acceleration/gyro, detects steps and estimates step lengths with a Weinberg gain. The main experiment reads the starting position/heading from `keypoints.json`, builds a particle filter, and propagates it using those step lengths/headings. Later landmark timestamps select states for error evaluation; that code path does not establish automatic recognition of landmarks. [H1–H4]

`MapHandler.filter` rejects particles whose transitions cross walls or leave the mapped area, while `ParticleFilter.update_particles` also weights particles by a human-motion likelihood grid. This is a concrete implementation of “the user probably remained in the hallway.” It requires a structured map: the bundled editor produces JSON, and is derived from another project's editor. It does not visually parse an arbitrary PDF or establish which plan is current. [H3, H5, H6]

This is useful precisely because its failure mode is inspectable: hard wall rejection can eliminate the true hypothesis when a door/wall is drawn incorrectly, and the main experiment can terminate when all particles die. A stale-map recovery route is necessary for Walkthru. That product conclusion follows from the rejection logic; it is not a reported guarantee of the paper. [H3, H5]

The supplied data notes identify one main participant and three additional participants with a shared forward sequence, with per-user Weinberg gain and acceleration threshold. One inspected recording identifies a OnePlus A6010 accelerometer/gyro. This is narrower evidence than arbitrary phone handling, writing on tablets or elevator behavior. The publication exists, but its numeric results were not independently reproduced here and no whole-paper numeric claim is adopted in this audit. [H1, H4]

**Rights and dependencies:** README explicitly says “Dataset and Software” are CC BY 4.0. GitHub's missing license classification is therefore not evidence of no grant. The inherited map editor and any separately imported RoNIN prediction artifacts still need their own provenance checks. The ordinary PDR route is camera-free; a separate neural experimental script loads RoNIN-generated `.npy` predictions from paths that are not a self-contained live engine. [H1, H6]

**Maintenance snapshot:** head `29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0`, last-push metadata August 9, 2026. Requirements include older pinned scientific packages; successful installation was not established. Recent repository activity alone does not establish supported SDK status. [H1, M1]

### IMUNavigator: blind mode exists; “RoNIN integration” needs stronger proof

The Swift source genuinely avoids starting ARKit when `coreNavMode` is pure IMU. During walking/running it takes CoreMotion pedometer distance and projects it using **device heading**. It calls CoreML velocity inference in another motion branch, and falls back to damped acceleration integration when inference is unavailable. In fusion mode, valid ARKit pose overrides the inertial estimate; automatic yaw alignment compares against ARKit velocity. Therefore the pure-IMU path exists, but accuracy attributed to ARKit/alignment cannot be transferred to it. [I2]

Important implementation audit findings:

- The bundled `RoNIN_Navigation.mlmodel` is a real approximately 18.5 MB artifact. Inspected embedded strings identify a ResNet1D navigation model, conversion date June 1, 2026 and TorchScript conversion. These are metadata, not proof of its training, license or numerical equivalence. No training/conversion recipe or weights provenance was found in the inspected repository tree. [I3, I5]
- The wrapper resamples a one-second window into `[1, 6, 200]`, filling **acceleration channels first, then gyro**, with `CMDeviceMotion.userAcceleration` from the engine. This is device-frame gravity-removed acceleration, with no explicit m/s² conversion on the model input path. Original RoNIN's inspected loader uses **gyro first, then gravity-including calibrated acceleration rotated into its reference frame**. A suitably retrained/exported model might intentionally accept the app's different contract; the missing provenance prevents verifying that. It is incorrect to call this a verified faithful port just because shapes and filenames match. [I2, I3, R2]
- Using device compass heading as walking direction assumes a relationship between how the device is held and where the person moves. Turning a tablet to annotate while walking is an untested case. Zeroing/damping stationary velocity stops some drift accumulation but does not recover already-lost absolute position. These are implications of the source, not measured performance. [I2]

**Rights:** repository MIT license is explicit. It does not demonstrate the upstream rights of the model; RoNIN's released pretrained artifacts have separate restrictions. No independent benchmark, reproducible test tracks or tablet validation was found in the inspected tree. **Maintenance snapshot:** head `7b5c5af42d86e55f71518382eef6447a6dae933b`, last-push metadata June 13, 2026. [I1, I4, I5, R4, M1]

### PositionMe: valuable negative control for evidence quality

The source is an Android application with PDR, GNSS/Wi-Fi fusion and map constraints. `FusionManager.onStep` does nothing until the filter is ready; initialization comes through GNSS or Wi-Fi, and the recovery logic can re-center on Wi-Fi. `MapMatchingEngine` separately weights particles against walls, accepts Wi-Fi observations/floors, and derives floor changes from barometric elevation and configured floor height. Those inputs are substantive dependencies, not merely optional UI features in the reported fused result. [P1, P2]

Its own evaluation document states that the displayed 0.07 m mean fused deviation came from **application-displayed locations recorded as test points**, not independently surveyed coordinates. It explicitly rejects interpreting this as centimetre accuracy. The same document's practical 5–10 m estimate with useful Wi-Fi and 10–20 m under poor conditions is an estimate, not a controlled camera-free benchmark. [P3]

The floor-change logic also illustrates a transferable caution: checks are called from `predict`, with sustained-change counters tied to prediction/step calls. Elevator travel without steps must be tested separately. Comments describe 30 seconds/five sustained steps while current constants use five seconds/two; reason from executing code, not narrative comments. This audit did not reproduce an elevator failure, but the call structure makes it a required test. [P2]

**Rights:** no license grant was found in the inspected tree/README. **Maintenance snapshot:** head `d247ca88d57911197e4b9a6f342849129d375fae`, last-push metadata August 7, 2026. Its source-version note says the portfolio package comes from an April 1, 2026 group-repository revision; public-package freshness is not a release/support commitment. Without a license, treat the implementation as a reference to ideas rather than code to incorporate. [P4, P5, M1]

## Stronger component alternatives

### TLIO: uncertainty and 3D filtering, with benchmark initialization traps

TLIO regresses relative 3D displacement **and uncertainty**, fusing them into a stochastic-cloning EKF that estimates orientation, velocity, position and IMU biases. Its first-party project explains that training used headset-mounted IMU/camera data, reference trajectories are VIO, and side-stepping/rolling-chair cases absent from training can fail. This is an excellent reference for uncertainty-aware fusion, but evidence from a headset is not evidence for hand-held phone/tablet dynamics. [T1]

The actual runner distinguishes an IMU-only path from reference-aided debug paths. `main_filter.py` nevertheless defaults `initialize_with_vio=True`; the runner can reset from VIO at the first update, inject VIO displacement measurements, or inject VIO biases. An honest camera-free replay must explicitly disable these (`--no-initialize_with_vio`, `--no-use_vio_meas`, `--no-debug_using_vio_ba`) and record the initialization/calibration actually used. The runner still loads reference VIO for the offline harness; a production adapter would remove that loader dependency. Network-only testing is explicitly documented as integrating with ground-truth orientations and **not** a system benchmark. [T2–T4]

**Artifacts/rights:** source includes BSD terms for training/inference and dataloader. README says the user must retrain; the linked dataset zip name says `cc-by-nc`, but its archive/license and downloads were not inspected here. Do not imply BSD code clears dataset-derived commercial weights. Head `d7051c4ff14834b93931984b75b40f894e39654d`, last-push metadata August 8, 2023. [T2, T5, M1]

### Fusion: portable orientation, not solved localization

The MIT C AHRS implementation and Python bindings expose orientation, gravity and gravity-removed acceleration plus gyroscope bias estimation. `FusionAhrsUpdateNoMagnetometer` and `FusionAhrsUpdateExternalHeading` are separate optional routes. Thus it offers an inspectable common orientation front end across native adapters, with magnetic rejection diagnostics. It does not determine body travel direction, absolute yaw without a reference, steps, location or floors; integrating its acceleration twice is not a demonstrated indoor tracking solution. Sensor calibration values must be supplied. [F1–F3]

Head `a8d7224f36a0ec82345ef49a3db50e65f8d3bab8`, last-push metadata September 18, 2026. C/Python example code and example sensor CSV are present, but were not run here. [F1, M1]

## Corrections, nodes and editing another floor

The following are **proposed design constraints**, inferred from the evidence above and the user's workflow. They are not capabilities demonstrated end-to-end by these projects.

1. Keep **observations** (timestamped sensors, annotation events, user confirmations), **inferred state** (position/floor hypotheses with uncertainty), and **confirmed location** (a user explicitly reports “I am here now,” with stated precision) separate. A map click is not automatically a current-location observation.
2. A node describing an asset can be across the room from the surveyor. Treat its coordinates as the **asset's** location, with unknown surveyor offset unless supplied. It can be a room/region clue when association is justified, not an exact hard reset. Do not invent a universal correction radius or covariance.
3. Nodes created from the current estimated dot are correlated with that estimate. Counting them later as independent position evidence creates false confidence. Preserve provenance, shared session/map transform and timestamps; only new independent information should reduce uncertainty.
4. Separate the user's **physical tracking session/building/floor** from the **document page being viewed/edited**. A note edited on yesterday's floor while standing upstairs changes content. It must not move the live person, change sensor origin, calibrate heading or manufacture a floor transition. Explicit historical location correction should refer to its original event time, preserve raw observations and allow a versioned trajectory recomputation.
5. Map matching must retain competing hall/room/floor hypotheses when ambiguity remains. If an outdated map rejects all plausible movement, reduce confidence, allow the map constraint to be questioned and request a useful confirmation; do not silently declare a precise location because one corridor survived a bad assumption.
6. Floor transitions require their own time-driven state: barometer availability, pressure changes, elevator/stair hypotheses, floor-height uncertainty, and explicit confirmation when unresolved. A two-dimensional neural velocity estimate is not a floor detector, and a step-triggered check alone does not establish elevator handling.

These constraints can be evaluated independently of the selected motion model. They avoid turning routine content editing into accidental calibration and protect against “precise” outputs that have no new physical evidence.

## Recommended next executable investigation

Use the candidates above to justify a small replay comparison before integrating a large native engine:

1. Establish a timestamped sensor contract, units, coordinate frames and independently measured route/room/floor labels. Start with phone plus tablet recordings that include ordinary note-taking, rotating the device, standing, backward/sideways motion, stairs and several-floor elevator rides; add Surface hardware as its own tested class rather than claiming phone transfer.
2. Compare a simple PDR/orientation baseline, RoNIN in an isolated research environment with permitted artifacts, and map-aided PDR based on HuMoLiRe. Run map constraints both enabled and disabled. Measure correction-free drift, room/floor confusion, time in an uncertain state, failures to recover and effects of incorrect plans. Report every carry/device condition and initialization method.
3. If testing TLIO, record all reference-aiding flags and distinguish the real filter result from its ground-truth-orientation network debugging output. If testing IMUNavigator, disable ARKit and AR-derived alignment, establish the model's expected preprocessing and rights first, and report pure-IMU results separately.
4. Introduce corrections of deliberately different provenance: independently confirmed present location, uncertain nearby asset, node derived from the estimated dot, and a remote edit to an old page. Evaluate consistency rather than assuming each correction is equally informative.

No numerical acceptance threshold is invented by this report. Target room/floor accuracy, tolerated interruption frequency and correction burden remain product decisions; empirical evidence must then test those decisions. The first adoption gate is not “which README sounds most accurate?” but **which permitted component maintains honest uncertainty on the actual devices and carry behavior?**

## Primary sources

All repository links below pin the inspected revision. Repository API metadata in M1 is mutable and records only this audit's observation.

- **R1:** [RoNIN README and requirements](https://github.com/Sachini/ronin/tree/805b7f0f28bb164ce89ada9ac05a9470dbe3d715); [paper, particularly §§3–6](https://arxiv.org/html/1905.12853v1).
- **R2:** [RoNIN GlobalSpeedSequence feature/target construction](https://github.com/Sachini/ronin/blob/805b7f0f28bb164ce89ada9ac05a9470dbe3d715/source/data_glob_speed.py#L35).
- **R3:** [Orientation-source selection](https://github.com/Sachini/ronin/blob/805b7f0f28bb164ce89ada9ac05a9470dbe3d715/source/data_utils.py#L106); [single-device preprocessing note](https://github.com/Sachini/ronin/blob/805b7f0f28bb164ce89ada9ac05a9470dbe3d715/source/preprocessing/README.md).
- **R4:** [Authors' dataset, evaluation and research-only artifact terms](https://ronin.cs.sfu.ca/); [FRDR dataset and pretrained models: non-commercial/scientific custom terms](https://doi.org/10.20383/102.0543).
- **R5:** [RoNIN code GPL-3.0](https://github.com/Sachini/ronin/blob/805b7f0f28bb164ce89ada9ac05a9470dbe3d715/LICENSE).
- **H1:** [HuMoLiRe README, publication, requirements and software/data license](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/README.md); [publication DOI](https://doi.org/10.1109/JSEN.2022.3222639).
- **H2:** [PDR and orientation implementation](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/humolire/PDR/PDR.py).
- **H3:** [Main experiment: initialization, propagation, landmark evaluation, filter death](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/humolire/main.py#L46); [particle update/likelihood](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/humolire/PDR/ParticleFilter.py).
- **H4:** [Data participant notes](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/data/README.MD); [sequence descriptions](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/data/imus/1/README.MD); [example sensor/device metadata](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/data/imus/1/straight/record.properties).
- **H5:** [MapHandler wall-crossing rejection](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/humolire/PDR/MapHandler.py#L117).
- **H6:** [Map-editor attribution](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/map_editor/README.MD); [neural experiment with separately prepared predictions](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/tests/neural_predictor.py).
- **I1:** [IMUNavigator README](https://github.com/NalaniFlynns/IMUNavigator/blob/7b5c5af42d86e55f71518382eef6447a6dae933b/README.md).
- **I2:** [Engine: ARKit start at L210, inputs at L338, walking at L443, model path at L455, AR-derived alignment at L526](https://github.com/NalaniFlynns/IMUNavigator/blob/7b5c5af42d86e55f71518382eef6447a6dae933b/IMUNavigator/Engine/SensorFusionEngine.swift#L335).
- **I3:** [CoreML wrapper and channel construction](https://github.com/NalaniFlynns/IMUNavigator/blob/7b5c5af42d86e55f71518382eef6447a6dae933b/IMUNavigator/Engine/RoNINModelWrapper.swift#L71); [model artifact](https://github.com/NalaniFlynns/IMUNavigator/blob/7b5c5af42d86e55f71518382eef6447a6dae933b/IMUNavigator/RoNIN_Navigation.mlmodel).
- **I4:** [IMUNavigator MIT license](https://github.com/NalaniFlynns/IMUNavigator/blob/7b5c5af42d86e55f71518382eef6447a6dae933b/LICENSE).
- **I5:** [Inspected complete repository tree](https://github.com/NalaniFlynns/IMUNavigator/tree/7b5c5af42d86e55f71518382eef6447a6dae933b).
- **P1:** [PositionMe FusionManager initialization and GNSS/Wi-Fi recovery](https://github.com/jagsnapuri/positionme-indoor-positioning/blob/d247ca88d57911197e4b9a6f342849129d375fae/app/src/main/java/com/openpositioning/PositionMe/positioning/FusionManager.java).
- **P2:** [Map matching, Wi-Fi updates and barometric floor transitions](https://github.com/jagsnapuri/positionme-indoor-positioning/blob/d247ca88d57911197e4b9a6f342849129d375fae/app/src/main/java/com/openpositioning/PositionMe/mapmatching/MapMatchingEngine.java#L273).
- **P3:** [PositionMe evaluation and explicit circular-ground-truth limitation](https://github.com/jagsnapuri/positionme-indoor-positioning/blob/d247ca88d57911197e4b9a6f342849129d375fae/docs/evaluation.md).
- **P4:** [PositionMe inspected repository tree/README](https://github.com/jagsnapuri/positionme-indoor-positioning/tree/d247ca88d57911197e4b9a6f342849129d375fae).
- **P5:** [Source-version note](https://github.com/jagsnapuri/positionme-indoor-positioning/blob/d247ca88d57911197e4b9a6f342849129d375fae/docs/source-version.md).
- **T1:** [TLIO authors' methods, headset data, VIO ground truth and failure cases](https://github.com/CathIAS/TLIO/blob/d7051c4ff14834b93931984b75b40f894e39654d/docs/index.md).
- **T2:** [TLIO README: dataset, retraining, network-test ground-truth warning](https://github.com/CathIAS/TLIO/blob/d7051c4ff14834b93931984b75b40f894e39654d/README.md).
- **T3:** [TLIO filter options and defaults](https://github.com/CathIAS/TLIO/blob/d7051c4ff14834b93931984b75b40f894e39654d/src/main_filter.py#L90).
- **T4:** [TLIO runner: VIO loading, initialization and debug/reference hooks](https://github.com/CathIAS/TLIO/blob/d7051c4ff14834b93931984b75b40f894e39654d/src/tracker/imu_tracker_runner.py#L146).
- **T5:** [TLIO BSD license](https://github.com/CathIAS/TLIO/blob/d7051c4ff14834b93931984b75b40f894e39654d/LICENSE); [dataloader license](https://github.com/CathIAS/TLIO/blob/d7051c4ff14834b93931984b75b40f894e39654d/src/dataloader/LICENSE).
- **F1:** [Fusion README: outputs, bias algorithm, calibration limits and examples](https://github.com/xioTechnologies/Fusion/blob/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8/README.md).
- **F2:** [Fusion actual AHRS implementation and optional heading inputs](https://github.com/xioTechnologies/Fusion/blob/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8/Fusion/FusionAhrs.c#L433).
- **F3:** [Fusion MIT license](https://github.com/xioTechnologies/Fusion/blob/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8/LICENSE.md).
- **M1:** GitHub repository/commit API snapshots inspected for [RoNIN](https://api.github.com/repos/Sachini/ronin), [HuMoLiRe](https://api.github.com/repos/anisghaoui/humolire), [IMUNavigator](https://api.github.com/repos/NalaniFlynns/IMUNavigator), [PositionMe](https://api.github.com/repos/jagsnapuri/positionme-indoor-positioning), [TLIO](https://api.github.com/repos/CathIAS/TLIO), and [Fusion](https://api.github.com/repos/xioTechnologies/Fusion). Dates above are `pushed_at`, not inferred release or support dates.
