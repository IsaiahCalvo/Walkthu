# Online magnetic SLAM without a separate mapping walk

Research snapshot: October 15, 2026. Scope: first-visit, freely carried phone/tablet tracking on supplied floor plans, without paid positioning services or a mandatory advance survey. This extends the earlier indoor engines audit. Sources were inspected; no localization benchmark, phone recording, MATLAB execution, or product accuracy was reproduced here.

## Findings

**Learning a magnetic map during the actual walkthrough is an established research direction**, called magnetic simultaneous localization and mapping (SLAM). There are actual MIT-licensed author implementations worth experimenting with. An already-surveyed vendor database is not a necessary premise. [1–5]

**This does not establish that one phone can accurately locate every new step from magnetism alone.** Published systems use motion estimates, revisits, field assumptions and uncertainty. The most relevant handheld-iPad open implementation generates motion increments by artificially corrupting ARKit trajectories; it does not validate camera-free pedestrian odometry. The authors explicitly leave PDR integration and changing carrying orientation to future work. [1–3]

Keep IMU, magnetic measurements, pressure, permitted Wi-Fi/BLE, user fixes and reliable map relations in scope. Test each cue's contribution. Accepting every reading as reliable is not sensor fusion: a false magnetic match or an asset pin misinterpreted as device position can damage a plausible route. [1–6; engineering implication]

## What the magnetic signal means

Buildings' steel and other ferromagnetic material distort the local field. A three-axis magnetometer measures that field at the device, not walls, room names, turns or floor numbers. Distinctive spatial sequences can help recognize earlier measured routes. Furniture and moving metal can also affect the field. [1,4,7]

Two modes must be distinguished:

- **Surveyed-map localization:** compare readings against a previously measured, spatially registered field map. A supplied architectural PDF is not itself that magnetic map. [5,7]
- **Online SLAM:** propagate uncertain movement, associate magnetic observations with uncertain positions, and compare later sequences against the accumulating history. Credible revisits constrain present and earlier path/map estimates. The working walkthrough is also the mapping session; the concept needs no additional pre-walk. [1,4,5]

At the first visit to an unfamiliar spot there is no stored local fingerprint to match. Other cues carry the motion estimate until repeats or independent constraints become available. This is a cold-start/observability distinction, not a proof that further magnetic methods are impossible. Array-based research extracts magnetic odometry during exploration using several spatially separated sensors, rather than one normal phone magnetometer. [4,6,8]

**A sequence is more informative than one field magnitude.** The inspected 2024 code compares consecutive three-component measurements and spatial plausibility, rejecting insufficiently varying segments. Magnitude reduces sensitivity to rotation but discards directional information. Components retain information but require consistent frames/calibration. Similar values can occur at unrelated places. [1–3]

The anomaly useful for place recognition may also make simple magnetic compass heading inaccurate. Preserve magnetic readings and quality/calibration provenance so orientation and place-recognition components can use them differently. Neither should assume a rotated tablet faces the walking direction. [1–4; engineering implication]

## Inspected implementations

### MIT: Online One-Dimensional Magnetic Field SLAM with Loop-Closure Detection

Kok and Solin, MFI 2024. Official repository inspected at `2cd608c6403d46c392a5c61d9bbf567861d7c2c4`; MIT software. Bundled data: `square.mat`, `eight.mat`, `library.mat`, `mall.mat`. README supplies example data; no separate data-specific license was located. Preserve provenance and resolve data reuse terms before redistributing a derived benchmark. No pretrained neural model is required. [1–3]

Actual source includes EKF displacement/heading propagation with gyro bias, forward/backward magnetic sequence matching, spatial proximity weights, rejection of weak magnetic excitation, dataset-specific closure thresholds, filter re-running and backward smoothing after accepted closures, and rejection of inconsistent closures. [2]

**Input audit:** `tools/prepareData.m` explicitly preprocesses ARKit. It constructs reference position from `dPos`, derives orientation and tilt from ARKit quaternions, and adds artificial noise/bias to reference increments. This is not measured pure-IMU drift. Paper limitations include reasonably accurate odometry, roughly constant walking speed, fixed sensor-to-body orientation, and severe degradation from erroneous closures. It does not validate ordinary note-taking rotations, 30-minute capture, background operation or floor labeling. [1–3]

“One-dimensional” refers to matching along traveled path history. Its state estimates x/y/heading; it is not restricted to a literal straight hallway. It also does not solve general open-room, different-height or arbitrary 3D matching. [1]

**Zero-cost runtime gap:** author scripts target MATLAB R2024a. Core functions require no additional toolbox, but RMSE/plot code uses `procrustes` from Statistics and Machine Learning Toolbox. MATLAB is not an acceptable no-cost product dependency. MIT permits a validated port to a free runtime. Octave compatibility was not tested; this is reference code, not a ready mobile SDK. [2]

### MIT: Rao-Blackwellized Particle Smoothing for SLAM

Kok, Solin and Schön, Data-Centric Engineering 2024. Official source at `4a48e49bf6ea88bd3f279415c5ea902cc0fe176d`, MIT. Inherited helpers such as `multiprod.m` have separate permissive redistribution notices to retain. No pretrained model or vendor service required. [5]

Filtering/smoothing explicitly allows later evidence to improve earlier state/map hypotheses. Includes dense magnetic, radio, visual and magnetic mapping/localization examples. This provides useful machinery for joint first-walk learning. [5]

**Evidence audit:** `examples/slam-dense-mag/main.m` calls a simulation generator and defaults to loading saved simulation results. Its magnetic plots are not a handheld field trial. Its separate mapping/localization example trains on earlier robot paths and tests held-out paths; that example is surveyed-map localization, not first-visit proof. Source targets MATLAB R2022b and example plotting uses Statistics and Machine Learning Toolbox. A free port remains a task. [5]

### Primary paper: Scalable Magnetic Field SLAM in 3D Using Gaussian Process Maps

Kok and Solin 2018: full 3D pose and locally tiled GP maps with particles, with iPhone 6s experiments including up/down stairs. The 2024 repo supplies related methods, but this audit did not establish an exact reproduction of every original tiled experiment. [4,5]

**Important caveat:** odometry uses ARKit, explicitly camera plus IMU. Extra recorded pressure and GNSS were not used by SLAM. On the stair experiment, particle resampling begins when revisiting on the way down. Inertial-only PDR is future work. This supports online 3D magnetic constraints, not proven camera-free phone tracking or ordinal floor detection. [4, §§4–5]

### Apache-2.0: Inertial Magnetic SLAM Systems Using Low-Cost Sensors

Huang, Hendeby and Skog, arXiv 2512.10128. Official source `wq1989/IM-SLAM`, inspected at `65a2b17fb5f00566a32f171a1ec00c9e742e3875`, Apache-2.0. MATLAB project includes nine recordings: corridor, long corridor and spiral stairs. No separate data-specific terms were found here; repository source license should not silently clear all benchmark redistribution. [6]

**Hardware/evaluation boundary:** paper uses seven magnetometers on a 345 × 245 mm custom board physically equipped with 30 sensors, with joint IMU/magnetometer calibration. The shipped magnetic-array configs select all 30 sensor indices; exact reproduction must reconcile source configuration with the paper's seven-sensor experiment. Spatial gradients measured by an array cannot be assumed available from one phone sensor. Magnetic odometry plus online global field-map ideas are useful, but performance does not transfer merely by changing sensor config. MATLAB runtime remains a free-execution gap. [6,8]

### Public data/code with rights gaps

- `AaltoML/magnetic-data`: robot data with Nexus 5 among three sensor types, Vicon reference and deliberate metal-shelf changes. README asks attribution and provides as-is disclaimer; no explicit LICENSE/standard reuse grant located. Public download alone does not clear redistribution. [7]
- `fridaviset/EKFMagSLAM`: first-party MATLAB code, README says `main.m` reproduces results. No explicit license located in README/tree. Read for ideas; do not incorporate without cleared rights. [9]
- `scilari/mf_slam_data`: real iRobot/MicroMag magnetic recordings, processed CSV and loop-closure validation indicators. No explicit license grant located in inspected README/tree. Benchmark lead, not cleared redistribution. [10]

## Floors, nodes, supplied plans and corrections

3D/stair experiments show magnetic SLAM is not inherently 2D. They do not establish a universal mapping from field magnitude to “Floor 4,” nor that a 2D matcher distinguishes vertically stacked locations. A first visit to an elevator landing has no preexisting fingerprint. [1,4,6]

The following is a proposed division of responsibilities, not end-to-end validated product capability:

| Cue | Potential contribution | Limitation |
| --- | --- | --- |
| IMU/PDR | Short-term movement, stationary/activity clues | Drift; device pose differs from body direction |
| Magnetic history | Candidate revisits and learned field map | Unknown first-visit field, ambiguous patterns, calibration/height/carry changes |
| Pressure | Relative vertical-change hypothesis | Floor label needs baseline/building association; see platform research |
| Optional Wi-Fi/BLE | Repeated signatures or known anchors | OS access and anchor knowledge need verification; RSSI is not exact range |
| “I am here” | Current position/floor registration | Timestamp, precision and physical state independent from editor |
| User asset node | Asset location, possible room clue | Across-room/historical placement is not device position |
| Directional page link | Same-floor/adjacency relationship | Does not itself establish scale, north, seam alignment or current sheet |

A user fix can register accumulated magnetic history to a plan point; later independent fixes may constrain heading/scale drift. A prior estimate must not be written into the field map as exact ground truth. Nodes generated from the estimated dot are correlated with that estimate and cannot later count as independent confirmation. These are implications of joint state/map estimation, not measured app results. [4–5]

## Concrete free experiments

1. Preserve synchronized raw/calibrated magnetic vectors, exposed accuracy metadata, acceleration, gyro, device orientation provenance, pressure, device/capture lifecycle and explicit fixes. Keep radio observations optional where APIs permit. No vendor upload is required.
2. Port the compact MIT 1D loop detector/filter to a free runtime, validate against known fixtures/upstream outputs and retain notices. This port is not done here. Establish example-data reuse terms before redistribution.
3. Automatically replay generated routes with loops, no repeats, ambiguous parallel corridors, bad closures, speed changes and device rotations. This tests mechanics without pretending synthetic data proves phone performance.
4. Replay actual **camera-free** phone movement, then add magnetic closure, then user fixes and permitted radio/pressure/map constraints. Record initialization assumptions. Measure incorrect closures and route damage as well as successful corrections.
5. Include outward-only exploration, changed holding height, standing/rotating to annotate, stairs, elevators and moved metal. Report live causal estimates separately from later smoothed routes.
6. Compare all cues together and each cue removed. This honors the user's goal of exploiting everything available while identifying which inputs help, fail or introduce false confidence. No paid SDK, extra pre-survey or physical sensor array is required to begin this work.

**Decision:** online magnetic mapping/sequence loop closure belongs in the free/open investigation. Published methods establish feasibility of learning during traversal. Robust camera-free tracking, first-pass odometry and floor-plan registration for this workflow remain experimental questions.

## Primary sources

1. Kok and Solin, [Online One-Dimensional Magnetic Field SLAM with Loop-Closure Detection](https://arxiv.org/pdf/2409.01091), especially §§II–VI.
2. [Official source/README/data](https://github.com/manonkok/1d-magnetic-field-slam/tree/2cd608c6403d46c392a5c61d9bbf567861d7c2c4), [matching/filter](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/src/magSLAMwithLoopClosures.m), [MIT license](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/LICENSE).
3. [ARKit preprocessing and artificial odometry](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/tools/prepareData.m).
4. Kok and Solin, [Scalable Magnetic Field SLAM in 3D Using Gaussian Process Maps](https://arxiv.org/pdf/1804.01926), §§4–5.
5. [Rao-Blackwellized Particle Smoothing publication](https://doi.org/10.1017/dce.2024.12), [official MIT implementation](https://github.com/manonkok/Rao-Blackwellized-SLAM-smoothing/tree/4a48e49bf6ea88bd3f279415c5ea902cc0fe176d), [magnetic simulation harness](https://github.com/manonkok/Rao-Blackwellized-SLAM-smoothing/blob/4a48e49bf6ea88bd3f279415c5ea902cc0fe176d/examples/slam-dense-mag/main.m), [inherited helper notice](https://github.com/manonkok/Rao-Blackwellized-SLAM-smoothing/blob/4a48e49bf6ea88bd3f279415c5ea902cc0fe176d/tools/multiprod.m).
6. [MI-SLAM paper](https://arxiv.org/pdf/2512.10128), §V; [official Apache-2.0 source/data](https://github.com/wq1989/IM-SLAM/tree/65a2b17fb5f00566a32f171a1ec00c9e742e3875); [sensor config](https://github.com/wq1989/IM-SLAM/blob/65a2b17fb5f00566a32f171a1ec00c9e742e3875/config/config_corridor.json).
7. [AaltoML magnetic-data README](https://github.com/AaltoML/magnetic-data), mutable repo inspected October 15, 2026; no license located.
8. Skog et al., [On the Connection Between Magnetic-Field Odometry Aided Inertial Navigation and Magnetic-Field SLAM](https://arxiv.org/abs/2503.04286), supporting abstract-level source for array-based exploration; no numerical reproduction here.
9. [Viset EKFMagSLAM](https://github.com/fridaviset/EKFMagSLAM), README/tree inspected October 15, 2026; no explicit license located.
10. [Vallivaara magnetic SLAM robot data](https://github.com/scilari/mf_slam_data), README/tree inspected October 15, 2026; no explicit license located.
