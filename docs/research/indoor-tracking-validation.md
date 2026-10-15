# Indoor tracking: datasets and a credible validation strategy

Author date: October 14, 2026 (America/New_York). Research for KAL-508 using Matt Pocock's [Research skill](https://github.com/mattpocock/skills/blob/main/skills/engineering/research/SKILL.md).

## Decision this evidence can support

Use public recordings to compare inertial baselines and expose replay mistakes; collect a small amount of actual note-taking data before selecting an engine. None of the inspected sources establishes reliable passive tracking across iPhone, iPad, Android tablets/phones, and Windows Surface. Phone walking data, rigid camera rigs, and foot-mounted sensors leave substantial device/carry gaps.

This is a source audit and proposed evaluation protocol. No estimator was installed, trained, benchmarked, or run; no physical recordings were collected. Reachable download pages and archive metadata are not a successfully reproduced benchmark. No accuracy or user acceptance threshold has been measured or agreed here. External cameras or infrastructure may supply **evaluation ground truth** without becoming a requirement of the deployed sensor-only tracker.

## Public dataset audit

### RoNIN: first choice for natural phone carry, subject to data permission

The authors describe 42.7 hours from 100 subjects collected with a body-harness Tango tracking phone and a freely handled second IMU phone. The target is the **body trajectory**, not necessarily the freely moving phone. The public release is smaller: the data description lists 327 sequences and says about half the dataset could not be published. Do not equate the complete paper corpus with downloadable coverage. [R1–R3]

- **Signals/rate:** raw Android accelerometer, gyroscope, magnetometer, rotation/game-rotation vectors, gravity, linear acceleration, steps and pressure; some optional signals. The synchronized group is resampled at 200 Hz and excludes pressure in its listed schema. Raw sensors need their own timestamps; do not invent a synchronized 200 Hz barometer. [R2]
- **Time/frame:** raw timestamps are system nanoseconds; synchronized time is seconds on the IMU device clock. Metadata specifies Tango-to-IMU clock offsets and starting orientation alignment. Poses are Tango-derived, combined with area-learning poses. The loader rotates IMU features into that frame using `start_calibration` and initial Tango orientation. Quaternion ordering differs between documented raw Tango output and loader arrays: validate each field rather than copy an assumed convention. [R2, R4]
- **Ground truth:** a body-worn visual tracking device, not an independent perfect reference. Camera failure, synchronization error, harness displacement and body/phone offset matter, especially at stops and turns. The corpus helps test natural phone handling; it does not certify tablet stylus input, Surface carry, handoff or independent user movement while the device is on a table. [R1–R4; implications are this report's assessment]
- **Availability checked:** author site, schema, source and current DOI landing page were reachable. The DOI page advertises Globus/ZIP access and a roughly 14.9 GB collection; its server-rendered page also contains “No files uploaded” and a backup/approval message. The file transfer was not completed here, so current end-to-end downloadable contents remain to verify. [R3]
- **Rights:** repository code is GPL-3.0. The author site limits data and pretrained models to research; the DOI record says a custom license for non-commercial and scientific research, with full terms in the archive's `LICENSE.txt`. Obtain and inspect those terms before commercial R&D, training or model redistribution. A code license does not grant a data/model license. [R1, R3, R6]

**Two evaluation traps:** the official orientation selector can choose a source using end-of-sequence alignment errors and can use `pose/ekf_ori`, which the dataset README explicitly says must not be used during testing. For a product-like causal run, force the sensor-derived game rotation vector and prevent future/ground-truth orientation selection. The loader's starting Tango orientation is also privileged unless the equivalent start-heading calibration is actually allowed in the product protocol. Separately, the supplied model was trained on the entire dataset: results on released sequences are not automatically held out. [R2, R4, R5, R7]

### RIDI: useful historical baseline, a weak main product benchmark

RIDI's paper describes over 100 minutes at 200 Hz, four placements (leg pocket, bag, hand, body), Tango/Lenovo Phab2 Pro trajectory ground truth, and a planar velocity prediction task that ignores vertical displacement. Its authors now recommend RoNIN rather than investing deeply in RIDI code. [D1–D3]

- The RoNIN RIDI adapter reads processed nanosecond timestamps and converts them to seconds, uses acceleration/gyro, Tango position/orientation and game rotation vectors, and initializes using the first ground-truth orientation. This adapter documents a concrete replay path, not proof of platform-independent acquisition. [D4]
- The first-party project page's Box dataset link returned HTTP 404 during this audit. The repository's alternative Dropbox dataset link resolved to a page named `ridi_data_publish_v2.zip`; archive bytes and contained license were not inspected. Its pretrained-model link is visibly malformed in the README. [D1, D3]
- The code license is MIT. A separate data/weights grant was not verified; do not infer it from the repository license. [D3, D5]

Use it to reproduce a known method and understand carry assumptions, not as evidence about floor changes, modern tablets or Surface note-taking.

### OxIOD: valuable older iPhone diversity, with different ground-truth quality by subset

The paper reports 158 sequences, 14.72 hours, approximately 42.6 km, five users, iPhone 7 Plus/6/5 and Nexus 5; handheld, pocket, handbag and trolley carry; slow/normal walking, running and halts. Most data is from an iPhone 7 Plus. It describes two-second, 200-frame learning windows (100 Hz for that experiment). The paper's Vicon camera specification of 250 fps is **not** the smartphone IMU rate. [O1]

Most sequences use Vicon motion capture; two office-floor subsets use body-mounted Tango **pseudo ground truth**. The Vicon system's stated submillimetre precision should not be treated as a measured bound on complete timestamp synchronization, phone-marker geometry, or the Tango subsets. iPhone and ROS clocks were synchronized to UTC before each experiment. “Two floors” means separate office-floor recording environments in the paper, not demonstrated labeled elevator or stair traversals. [O1]

The current Oxford project page is reachable and links its advertised 1.01 GB dataset to a Google request form. The form was reachable; it was not submitted. Archive schema, timestamp units/epoch, quaternion order, full rate distributions, calibration and current license were not verified. No data, model or code redistribution permission is established by the page's description of a public dataset. Do not silently substitute a third-party mirror or its license. [O2, O3]

### ADVIO: strongest inspected supplemental source for stairs/elevators and iPhone pressure

ADVIO publishes 23 sequences with indoor/outdoor routes, offices, shopping mall and metro; its first-party table identifies elevator sequences 7, 14 and 18 and multiple stair/escalator sequences. The collection rig includes iPhone, Pixel and Tango. This is a **rig dataset**, not natural note-taking carry. [A1]

- **Usable sensor-only subset:** iPhone accelerometer, gyro and magnetometer at 100 Hz; pressure/relative altitude at roughly 1 Hz with uneven sampling. Acceleration is reported in g, gyro uses Apple's device axes, magnetometer is uncalibrated µT. Pixel data listed in the release is ARCore poses, not an advertised equivalent Pixel raw-IMU stream. Exclude videos, ARKit/ARCore/Tango poses and platform location from runtime inputs. [A1]
- **Time/frame:** CSVs use a first-column timestamp, synchronized across sensors/devices; iPhone platform-location timestamps are converted to time since boot. The reference poses are 100 Hz. Exact units/frame/quaternion conventions in each pose CSV still require archive inspection before conversion. [A1]
- **Ground truth caveat:** reference camera poses are reconstructed using the IMU and manually annotated known fixpoints from video/floor plans. This is not fully independent ground truth for an IMU estimator; treat intermediate position and uncertainty claims accordingly. Score surveyed fixpoint errors separately from interpolation between them. [A1]
- **Availability/rights checked:** first-party README and Zenodo record/API reachable; Zenodo lists per-sequence ZIPs and checksums (for example sequence 14, 139,189,043 bytes). Full ZIP transfer/replay was not performed. Data is CC BY-NC 4.0, explicitly non-commercial. No separate reusable code/weights permission is inferred from the dataset license. [A1, A2]

### IPIN 2025 Track 3: a promising multi-floor supplement, not yet a verified loader

The organizer-owned Zenodo record describes natural smartphone movement in a multi-floor university building, with inertial, pressure, magnetic and radio/other signals; maps, training/testing/scoring trials and MATLAB evaluation tools. Its API exposes an open 148,299,059-byte ZIP with MD5 `e2d7c6101e9565d857abf228d52c93f4`, under CC BY 4.0. [I1]

This is credible evidence of a published acquisition/evaluation package, **not** proof that an inertial-only algorithm performs well on it. A ZIP retrieval was attempted but its contents were not verified in this bounded audit. Confirm per-log sensor rates, actual phone models/carry, timestamp domains, map coordinates, ground-truth method and evaluation-point density before ranking it against RoNIN/ADVIO. Run an input ablation removing Wi-Fi/BLE/GNSS and any reference positions; evaluation reference fixes must not enter the filter. The record-level CC BY 4.0 statement must be checked against any included third-party scripts before reusing code. [I1; proposed audit steps]

Do not confuse this with **IPIN 2024 Track 4**, which is explicitly foot-mounted IMU positioning. Its long static calibration logs and evaluation scripts may be educational, but foot-mounted zero-velocity behavior is unsuitable evidence for a handheld annotation device. [I2]

### TLIO: useful replay tooling and uncertainty ideas; beware the default network test

The official TLIO repository supplies training, filtering and evaluation scripts, dataset links, calibrated/resampled IMU arrays, processed VIO reference data and raw IMU test CSVs. It warns explicitly that network-only testing integrates using ground-truth orientations and is a debugging tool, **not a benchmark**. Evaluate the causal filter path, audit initialization/offline calibration, and exclude reference attitude from runtime evidence. [T1]

The training/inference software license is BSD-style with three conditions. Dataset archive filenames suggest a non-commercial license, but that is not a verified data license; the full data/weights grant, raw conventions, hardware/carry coverage and downloadable archive were not audited here. TLIO is therefore a candidate tool to examine, not a certified ready-to-use dataset/model for this product. [T1, T2]

## What to measure, with alignment limits stated first

The following are proposed product evaluation methods, not source-reported performance or settled acceptance targets.

1. **Primary score is causal:** freeze the initially allowed map position, heading, scale and floor calibration, then process only events available by time `t`. Permit additional correction only at a logged user correction event. No fitting to future trajectory points, scale optimization after the walk, reference attitude, map snapping to known answers, or uncounted resets. An offline whole-trajectory rigid alignment may be a separate diagnostic, explicitly labeled; it cannot measure the live dot's accuracy on the plan.
2. **Position:** report horizontal Euclidean RMSE, median, p90/p95 and worst sustained error in metres, plus endpoint error and time/distance since the last allowed correction. Report vertical metres and floor identity separately. Define RTE as displacement error over named real-time intervals and/or traveled distances, with sample counts and valid coverage. Use timestamps rather than assuming every device delivered 200 Hz.
3. **Do not compare different “ATE” definitions silently:** RoNIN's code computes `sqrt(mean((est - gt)^2))` over all coordinate components; that differs from RMSE of Euclidean norms by a dimension-dependent factor. Its one-minute RTE helper linearly extrapolates shorter trajectories. Reproduce its published convention when making that comparison, but additionally report the direct, non-extrapolated product metrics above. [R8]
4. **Room/floor:** annotate independently verified room/area polygons and floor labels; measure time-weighted correct room/floor, confusion matrices, wrong-floor duration, transition detection latency, missed transitions, false changes and final landing error. Report ambiguous doorway/landing periods separately, with an explicit labeling rule. Room accuracy cannot be inferred from ATE alone, especially across a wall.
5. **Trust:** record time confidently wrong about room/floor, longest such interval and the rate per walk, alongside the time the UI abstains. Choose what counts as “confident” and meaningful spatial error before scoring. Check empirical containment of declared uncertainty regions at several nominal levels and stratify by device, carry, elapsed time and scenario. A small dot with a small mean error can still be misleading if its large errors are confident.
6. **Recovery/burden:** measure drift per minute and per metre, stationary drift, recovery time after dropout or wrong correction, correction count per hour/distance, interaction seconds, rejected corrections and false correction requests. Report full distributions and failure cases rather than only the average among completed runs.
7. **Ground-truth limits:** publish reference method, timing/geometry uncertainty and gaps; report checkpoint residuals and independent repeat measurements. Do not score unobserved intervals as exact or use the same noisy floor plan as both constraint and unquestioned truth. Report device trajectory versus person trajectory explicitly.
8. **Generalization:** hold out complete people, sessions, buildings and device models; never split adjacent windows of one walk between train and test. Separate model-selection data from the final evaluation and disclose any pretrained-model overlap. Compare identical logs with sensor-only, sensor-plus-plan and explicit-correction conditions to isolate what each actually contributes.

Product owners still need to decide acceptable room/floor errors, uncertainty/abstention behavior, correction burden and supported device tiers. This report deliberately does not invent numerical pass criteria.

## Three complementary kinds of evidence

| Evidence | Useful checks | What it cannot establish |
| --- | --- | --- |
| Unit/property tests and synthetic event replay | Old-page edits cannot change location; node identity and coordinate transforms; causal correction timestamps; correlated-node handling; deterministic gaps/dropouts; UI state transitions | Physical accuracy, real sensor noise, carry generalization, barometer behavior or OS delivery reliability |
| Held-out public recordings with frozen preprocessing | Relative baseline comparisons; carry robustness represented by that dataset; causal vs privileged orientation; error distributions and replay reproducibility | Reliable iPad/Surface use, unrepresented note-taking, new hardware/OS behavior, all floors/buildings |
| Empirical target-device walks | Actual sensor availability, clocks, sampling/batching, pressure, rotations, input workflows, power/background behavior and task correctness | Universal reliability from a small pilot; unseen buildings/users need later held-out replication |

A minimal future replay manifest should identify source/version, source/code hash, archive checksum, split, device, sensor axes/units, timestamps, resampling/gap policy, ground-truth frame, permitted calibration, permitted input channels and model provenance. Preserve raw acquisition timestamps and application receipt times; do not fill gaps with fictitious regular samples. Store annotations/corrections in a separate timestamped event stream so the same physical walk can test several editing scenarios.

## Failure-focused scenario matrix

These are proposed checks; none was executed here.

| Scenario | Required observation/invariant | Evidence needed |
| --- | --- | --- |
| Physically on floor 3, open/edit an annotation on floor 1 | The viewed page and ordinary historical edit do not, by themselves, relocate the person or recalibrate tracking. Current sensor observations continue independently. Capture/review semantics for a new photo/note and any separately asserted location must be specified independently. | Deterministic event test; repeat during a real floor transition |
| Drop a plan node at a location other than the person's current position | The node alone is not an exact device-position measurement. Compare exclusion, a provenance-gated uncertain room/region hint, and an explicit “I am here” observation with timestamp/uncertainty; the owner has not selected among these correction policies. | Logical tests, replay comparison and usability walk |
| Several nodes copied from the same wrong plan/estimate | Do not treat correlated anchors as independent evidence that shrinks uncertainty. Score outcomes with common scale/rotation/translation bias. | Synthetic and replay perturbation; surveyed physical checkpoints |
| Old wall/door, omitted corridor or wrong map scale/floor | Conflict produces uncertainty or an unresolved alternative rather than confident forced snapping; record true-path exclusion and recovery. | Controlled plan mutations plus a physically verified route |
| Elevator several floors; stop at intermediate floors; identical lobbies | Floor result and confidence remain assessable throughout; pressure/transient behavior and final landing are recorded. | Actual device runs; ADVIO adds prior stair/elevator replay |
| Stairs down/up several floors, landings and turnbacks | No assumption that every turn or pressure fluctuation is a completed floor change; track transition latency and wrong-floor time. | Actual devices; relevant held-out recordings |
| Rotate portrait/landscape, use stylus/keyboard, stop to type, carry under arm | Distinguish device motion from walking and report carry-specific failures; device heading is not automatically walking heading. | iPhone/iPad/Android/Surface empirical comparison |
| Set the tablet on a table; person leaves; pick up or hand off | Define tracking as device or person. A stationary device cannot directly sense the absent person's motion; test honest loss of person-location confidence and reacquisition. | Logical observability check and physical collection |
| Sensor missing/dropout, reduced rate, OS suspension, clock reset/gap | No extrapolation across unknown gaps as if observed; record coverage loss, uncertainty, recovery and correction requests. | Event tests plus each target OS/device |
| Two similar corridors/rooms, magnetic interference or pressure changes | Measure confident wrong-room/floor events and recovery, not just positional mean. No site fingerprint data silently supplied. | Held-out building tests |

## Smallest useful next evidence

Before building a tracking subsystem, create a tiny **acquisition feasibility pilot**, separately authorized as implementation work. Use one available model from each target class (iPhone, iPad, Android phone/tablet, Surface); record exact models and treat absent sensor classes as a finding. Repeat one surveyed route containing a corridor turn, two adjacent rooms, a long stop to annotate, portrait/landscape rotation, table placement/pickup, stairs and an elevator ride if available. Include an edit to the prior floor while physically remaining upstairs and a deliberately wrong “I am here” correction. Repeat across people and carry styles enough to expose variability; this pilot is a falsification exercise, not a population accuracy estimate.

Log raw IMU and available device-fused orientation/pressure with monotonic timestamps, actual arrival cadence, lifecycle gaps and interaction events. Use independently surveyed checkpoints and synchronized observer/video timestamps for room/floor transitions; neither the estimator nor its operator should receive future checkpoint truth. If a camera is used by an observer solely for validation, the tested runtime must still receive no camera input. A small optical tracking session can later quantify phone/tablet motion independently where checkpoint-only reference is insufficient.

The immediate questions are: can the required signals be acquired during natural annotation on each device, how different are their statistics from public phone recordings, and does the tracker know when it no longer knows? Compare one simple inertial baseline with one promising learned baseline only after confirming the data licenses and input equivalence. Start with an ADVIO elevator/stair sequence and a RoNIN unseen-subject sequence if available and permitted; add the IPIN package once its raw format/reference method has been checked. Keep an untouched target-device session for a later held-out comparison. There is no evidence yet that additional training or plan constraints will repair a device/carry mismatch.

## Primary sources inspected

- **R1:** [RoNIN author project page](https://ronin.cs.sfu.ca/) — collection protocol, body target, corpus and research-only statement.
- **R2:** [RoNIN data description](https://ronin.cs.sfu.ca/README.txt) — public sequence count, sensor schema, units/time, alignment/calibration and forbidden testing EKF.
- **R3:** [RoNIN official repository record, DOI 10.20383/102.0543](https://doi.org/10.20383/102.0543) — archive access and custom data/model terms.
- **R4:** [RoNIN `data_glob_speed.py`](https://github.com/Sachini/ronin/blob/master/source/data_glob_speed.py) — calibration and feature/target frames.
- **R5:** [RoNIN `data_utils.py`](https://github.com/Sachini/ronin/blob/master/source/data_utils.py) — orientation selection using endpoint errors and EKF.
- **R6:** [RoNIN code license](https://github.com/Sachini/ronin/blob/master/LICENSE).
- **R7:** [RoNIN README](https://github.com/Sachini/ronin/blob/master/README.md) — released fraction, test commands and pretrained training scope.
- **R8:** [RoNIN metric implementation](https://github.com/Sachini/ronin/blob/master/source/metric.py).
- **D1:** [RIDI author project page](https://yanhangpublic.github.io/ridi/) — original dataset and code links.
- **D2:** [RIDI paper](https://arxiv.org/abs/1712.09004) ([full text](https://ar5iv.labs.arxiv.org/html/1712.09004)) — rate, carry, reference system and planar task.
- **D3:** [RIDI official code README](https://github.com/higerra/ridi_imu/blob/master/README.md) — current author recommendation, download links and tools.
- **D4:** [RoNIN RIDI data adapter](https://github.com/Sachini/ronin/blob/master/source/data_ridi.py).
- **D5:** [RIDI code license](https://github.com/higerra/ridi_imu/blob/master/LICENSE).
- **O1:** [OxIOD authors' paper, full text](https://arxiv.org/html/1809.07491v1), especially sensor setup and dataset sections.
- **O2:** [Oxford project/download page](https://deepio.cs.ox.ac.uk/).
- **O3:** [Oxford-linked dataset access form](https://forms.gle/wjE7u5AonoyyrgXJ7).
- **A1:** [ADVIO authors' repository/data specification](https://github.com/AaltoVision/ADVIO/blob/master/README.md).
- **A2:** [ADVIO Zenodo version record](https://zenodo.org/records/1476931) ([metadata/file API](https://zenodo.org/api/records/1476931)).
- **I1:** [IPIN 2025 Track 3 organizer record](https://zenodo.org/records/17087349) ([metadata/file API](https://zenodo.org/api/records/17087349)).
- **I2:** [IPIN 2024 Track 4 organizer record](https://zenodo.org/records/14501047) ([metadata/file API](https://zenodo.org/api/records/14501047)).
- **T1:** [TLIO official code README](https://github.com/CathIAS/TLIO/blob/master/README.md), including network-testing warning.
- **T2:** [TLIO training/inference software license](https://github.com/CathIAS/TLIO/blob/master/LICENSE).

Availability and policy statements above are observations from this audit, not guarantees that third-party hosting or terms will stay unchanged. Unresolved archive details are explicitly left unresolved rather than inferred from mirrors or paper headlines.
