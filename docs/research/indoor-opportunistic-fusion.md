# Opportunistic indoor fusion without a paid service or a preparatory survey

Date: October 15, 2026 (America/New_York).

## Decision and evidence boundary

**Collect the useful signals together, then test which combinations actually help.** Build an open estimator that can use IMU, magnetic field, pressure, available radio observations, explicit position confirmations and verified map information. A dedicated mapping walk, paid positioning SDK, connected Wi-Fi and installed beacons must not be prerequisites. This supersedes the earlier research's blanket exclusion of optional radio inputs. Existing sensors and infrastructure can help when accessible; their absence must remain a tested configuration.

The concrete research hypothesis is: **an uncertain motion estimate, corrected by user confirmations and opportunistically recognized places, will outperform the same motion estimator alone while remaining usable when some cues disappear.** This is a testable hypothesis, not an accuracy finding. No code in this report was executed, no model was trained, no device recording was obtained and no inference, latency, battery or positioning performance was measured. Repository source and license files were inspected. No paid service was used and no customer drawing was uploaded.

There are real open implementations of parts of this system. The gaps are consequential: a fingerprint example needs fingerprints, an online SLAM example still needs usable odometry, and an Android backend can be only a placeholder. The following distinguishes those cases instead of claiming that no apps or algorithms exist.

## New concrete source candidates

| Project, inspected revision | What the source actually supplies | What it does not establish | Reuse status |
| --- | --- | --- | --- |
| **IndoorFusionNav**, `ce44dade702cca816edae921295e363e8bbacb6a` | Python Wi-Fi fingerprint matching, PDR and EKF fusion; Android collection source and sample data. `location/fusion.py` predicts motion and applies a Kalman measurement update. | README explicitly describes offline processing, fixed selected APs and small-area experiments. It acknowledges inadequate inter-source synchronization. Stored fingerprint grid precedes matching; it is not a first-visit, unknown-building demonstration. | MIT source. Useful replay/reference baseline requiring time-aware adaptation, not an SDK to plug in unchanged. Inspect separately sourced dependencies/data before redistribution. [F1–F4] |
| **Online One-Dimensional Magnetic Field SLAM**, `2cd608c6403d46c392a5c61d9bbf567861d7c2c4` | Official MFI 2024 implementation: matches current magnetic observations against earlier trajectory segments and updates path estimates with loop closures. EKF plus RTS smoother; example data included. | `prepareData.m` constructs noisy odometry from ARKit position/orientation. Handheld iPad experiments therefore do not prove arbitrary-carry, camera-free PDR. A previously unseen stretch has no previous magnetic fingerprint to match. | MIT software. MATLAB R2024a is the tested runtime; plotting/scoring uses a paid toolbox. For the user's zero-paid goal, implement/port the method using a free runtime, then establish equivalence. No MATLAB purchase or execution authorized or performed. Bundled data has no separately inspected explicit data grant beyond repository context; do not silently promise redistribution rights. [M1–M4] |
| **rwifi_slam**, `9a106f732ae7cd9919ebe7892abeb6844992191b` | ROS2 Wi-Fi RTT SLAM source, simulated interface, pose graph and loop-closure code. Pose graph fixes the first pose, adds odometry edges and robust DCS loop-closure edges. | **Android RTT backend is literally a placeholder marked not implemented.** Robot/ROS/RTT assumptions are not ordinary iPhone RSSI acquisition. Its identity-pose loop closure also assumes matching pose, which is stricter than similar radio signatures. | Apache-2.0 repository. Useful algorithm inspection; not a working phone backend. `g2opy`, ROS and simulator dependencies need their own rights/build audit before copying a complete distribution. [R1–R4] |
| **calibration-free-indoor-localization**, `6b18c63e54b54e5749a2a228d7d36fea294d0d02` | Python implementation of a multi-floor Wi-Fi crowdsourcing objective. Jointly optimizes scan and AP positions using signal propagation, GPS anchors and smoothness/floor-transition penalties. | `src/IPIN.py` reads an entire CSV, initializes from existing GPS/floor columns, groups by SSID and runs batch SLSQP. It is not causal phone tracking and does not solve access to radio observations. SSID is not a unique physical AP identity. | MIT implementation; **upstream SimonEBurgess/WiFi-SLAM data license says academic use only**. Do not ship its datasets as generally reusable open data. Independently collected authorized logs avoid that artifact dependency. [C1–C4] |
| **GTSAM**, `14b00eb2fd6f757ed9bdb9739b77580ff6ec91e3` | Factor graph library for probabilistic inference, incremental smoothing and localization; factors can express motion, landmark and position constraints. | No automatic understanding of arbitrary PDFs, AP coordinates or body motion. A library solves the supplied mathematical problem, not missing evidence. Mobile integration/runtime size remains untested. | Simplified BSD core; root LICENSE enumerates bundled dependencies and their separate terms. Worth evaluating as a future backend; not a required initial dependency. [G1–G3] |

The earlier engine audit already identified **MIT Fusion** for orientation, and **HuMoLiRe** for wall-aware particle filtering; avoid repeating that inventory. Their roles remain useful. Fusion does not produce position. HuMoLiRe's hard wall rejection needs a fallback for wrong plans. Earlier RoNIN weights/data restrictions remain unresolved and cannot be bypassed by converting the model. [E]

## First visit, later in the same walk, and a revisit are different cases

1. **First seconds in an unknown building:** "I am here" anchors a page-local location and, where known, physical floor. It does not inherently identify drawing scale, rotation, AP coordinates or walking direction. Pressure can show relative elevation change; raw magnetic/radio observations have no building-specific coordinate meaning yet. Preserve these uncertainties.
2. **New territory during this actual walkthrough:** estimate motion and attach observations to uncertain trajectory positions. This builds a provisional magnetic/radio signature history as a by-product of doing the real job. No separate survey walk is needed to collect that history. Its first-pass coordinates inherit the motion estimate's errors.
3. **Returning to somewhere already visited during that walk:** a distinctive sequence of magnetic/radio measurements can propose a loop closure. Accepting a correct loop can reduce current drift and improve the stored history. Similar readings do not prove the same place: nearby floors, symmetric wings, moving transmitters and changed device orientation produce ambiguity. Require temporal sequence consistency, plausible motion, floor compatibility and independent support; otherwise retain alternatives.
4. **An explicit new "I am here":** anchor the current state and a short contemporaneous measurement window with the user's location uncertainty. This gives fingerprints coordinate support during ordinary work. Two anchors can inform alignment/step calibration, but cannot justify arbitrary linear repair through an elevator, tracking gap or uncertain path.
5. **A future visit:** a retained, versioned map can aid earlier recognition. Report this separately from an empty-history first visit. Moved APs, building changes and handset differences require downweighting stale fingerprints rather than assuming permanence.

This interpretation follows the loop-closure construction in M and joint-estimation idea in C; the proposed workflow and acceptance gates are engineering recommendations, not source-reported results. Full first-pass metric localization remains unproven. A magnetic reading is not a wall detector or a unique room number. Repeated signatures help recognize a place already supported by previous observations; they cannot identify the coordinates of an entirely unseen room on their own. [M1–M3, C2]

## What to acquire and what it means

Proposed acquisition is a capability-driven local recorder. Request each available source independently and record unsupported/denied/stale status. Acquisition and estimator admission are separate decisions. Do not stop the walkthrough when one optional source fails.

| Cue | Record cheaply when accessible | Admit to estimator when… | Never assume… |
| --- | --- | --- | --- |
| Accelerometer, gyro, fused orientation, pedometer/activity | Raw vectors, source timestamps, units/frames, accuracy indicators; fused outputs with sensor provenance | Actual timing/handling supports the chosen motion model; stationary/carry classification has been qualified | Phone yaw equals walking direction; integrating acceleration alone stays accurate |
| Magnetic field | Calibrated and available raw vector, quality and device orientation; sequence descriptors at downsampled rates for place matching | Orientation/calibration are consistent and a distinctive sequence matches eligible past data | A disturbed compass cannot help place matching; conversely that a useful anomaly is a trustworthy north reference |
| Pressure/relative altitude | Pressure and relative altitude with source time, quality and baseline changes | Sustained motion/event evidence supports vertical change, with pressure baseline uncertainty | A pressure change means a named floor; weather/HVAC cannot affect it; page browsing supplies elevation |
| Wi-Fi | Permitted scan results or current-network metadata, measurement ages, AP identifiers and RSSI **only if API actually exposes it** | A verified fingerprint, known AP/range relationship, or multi-observation loop candidate supplies spatial evidence | Signal strength alone provides a coordinate, SSID uniquely identifies AP, current network API supplies RSSI, all operating systems allow general scanning |
| Bluetooth | Permitted advertisement/service identifiers, RSSI, freshness, scan mode and discovery gaps | Stable transmitter identity/location evidence or a repeated sequence supports a hypothesis | Every device advertises, advertisement means connection, a moving phone is a fixed beacon, or RSSI is an accurate distance |
| GNSS/OS location | Position, uncertainty, source age and transitions at entrance/outdoors when authorized | Reported quality and observed residuals support anchoring an outdoor/entrance frame | An indoor OS fix is independent of Wi-Fi/BLE already used elsewhere |
| UWB/RTT/other ranging | Capability and actual observations only on hardware, APIs and counterpart infrastructure that provide them | Valid counterpart identity/geometry or a demonstrably observable joint mapping problem is available | A modern handset alone creates ranges to arbitrary objects; every iPhone exposes Wi-Fi RTT |
| Photos/camera/LiDAR | Existing photo timestamps, optional separately enabled visual/depth observations | User explicitly supplies them and a qualified visual system provides useful poses/landmarks | Continuous camera use is mandatory or photos automatically provide surveyed coordinates |
| User asset/proposed-equipment nodes | Node coordinate, page, timestamp, semantic type and whether author explicitly said device was there | An explicit **device-position confirmation** is attached, or the node is a known, separately observed landmark with a defensible relation | The user stood at an asset they placed; proposed equipment exists or broadcasts; typing a room name establishes current location |
| Page links | Directional page adjacency, same-floor assertion where explicitly intended, provenance/version | Topology can narrow page hypotheses; metric seam transitions additionally have registration/overlap evidence | Right means east, page extents share a scale, an entire seam is one hallway, or a link supplies a geometric transform |
| "I am here", confirmed floor, pause/resume | Effective time, page-local point, explicit physical floor if supplied, uncertainty, correction reason | It refers to present device position; validate page/floor semantics before anchoring | Editing another page moves the device; a retrospective annotation is a present-position fix |

API availability is a separate platform investigation: the companion iPhone/radio report and Android/Windows reports own those exact claims. This architecture does not enable a radio API that an OS withholds. Radio scanning commonly does not require joining a network, but permission, scan throttling, observable identifiers and ranging capabilities vary; never turn an Android capability into an iPhone promise. Unsupported inputs remain explicit missing data. [P]

## Fusion design worth testing

Start with one motion estimator plus a multi-hypothesis location/floor state, not a forced average of every sensor. A particle filter is a practical candidate for ambiguous corridor/page hypotheses; a factor graph can retain motion and loop-closure constraints for later smoothing. Compare backend complexity only after establishing useful inputs. [E, G1, R2]

Each observation becomes a typed constraint with **measurement time, receipt time, covariance/quality, frame, provenance and eligibility reason**. Constraints can cover current position, relative displacement, relative elevation, floor membership, a place revisit or topological sheet adjacency. Unknown registration remains an estimated/unknown variable instead of being filled with guessed meters.

**Correlations require explicit handling.** Fused orientation and its underlying magnetic/gyro samples are not independent measurements; neither are pedometer and PDR from the same acceleration, successive cached Wi-Fi scans, or an OS network-location fix and the same raw radios. A fingerprint labeled by the current PDR estimate cannot then be fed back as an independent absolute fix. Track common provenance, use one representation or a joint model/conservative uncertainty, and demonstrate gains in held-out tests. Reprocessing a measurement repeatedly must not shrink uncertainty as if multiple independent sensors agreed.

Reject or soften implausible constraints using observable residuals and quality, with logged reasons. Robust costs help bound a bad loop closure's influence but cannot prove a false association correct. rwifi_slam's robust graph is a concrete example of this distinction. Wrong/missing walls require soft constraints and recovery; never kill every hypothesis because an uncertain supplied plan says movement was impossible. [R2, E]

Live and historical outputs must be distinct. At timestamp `t`, the displayed estimate may use only observations received by `t` and fingerprints created before then. A later anchor or loop closure may improve a **revised historical trajectory**, but must not rewrite previously scored live estimates. Revisions can improve future estimates legitimately. Timestamp every revision. Page viewing, editing and audio remain independent of device location and recording state. [V]

## Collect together; prove contributions with a fixed replay matrix

Use the same local recording for these comparisons. Fix initialization, estimator parameters, map version, available observations, user-confirmation schedule and missing-source policy before scoring. No tuning on the held-out walk. This is a proposed experiment design, not a completed experiment.

| Variant | Purpose |
| --- | --- |
| A: IMU/motion only + initial pin | Establish drift and carrying limitations without other cues |
| B: A + the same explicit user confirmations | Measure value/burden of "I am here" separately |
| C: B + page topology and only genuinely registered map constraints | Isolate page-link/map help without pretending links provide metric alignment |
| D: all **available and eligible** cues, empty fingerprint history at start | Main first-visit hypothesis; online fingerprints learned only from the walk prefix |
| D minus magnetics / pressure / Wi-Fi / BLE / map / corrections, one at a time | Reveal marginal contribution and interactions; same logs and correction schedule where the variant retains corrections |
| D with each optional cue completely absent | Demonstrate graceful degradation; also test combined absence such as no radio and no pressure |
| D with realistic stale/bad cues | Delay/cache scans; move an AP; inject incorrect floor or deliberate map mismatch; vary device magnetic orientation; report rejected and accepted false loop closures |
| D with prior-visit map | Separate revisit benefit from first-visit performance; map must originate from a different earlier recording |
| D historical smoothing | Score repaired history separately; never substitute it for live performance |

Evaluate jointly on **correct / wrong / uncertain room-or-hallway-plus-floor time**, independently checked checkpoint error, worst confidently wrong interval, delay to recognize a floor transition, false and missed loop closures, correction count/time, time since correction, capture gaps and actual processing latency/battery consumption. Unknown or disabled radio does not count as radio gain. Track bytes and scan duty cycle alongside accuracy so "all cues" does not quietly destroy the walkthrough's audio, photos or battery. Use independent references withheld from the estimator; an estimator's own displayed dot is not ground truth. [V]

Start with one short, fully instrumented same-floor walk containing a revisit/loop and a new area; then a separate stairs/elevator test. Both are research routes, not prerequisite building surveys for end users. A single data collection can support many replay comparisons, but it cannot establish broad device/building reliability. Include an untouched second route/person and eventually phone/tablet carrying differences. Do not require the user to do benchmark setup before the app is distributable through the requested QR workflow; this report specifies the estimator experiment, not deployment.

## Practical collection boundary

"Everything available" should mean a configurable source registry and concurrent eligible capture, not permanent maximum-rate recording. Keep high-rate IMU sufficient for the chosen estimator; retain original timestamps and measured delivery rates. Use slower pressure/radio streams at rates the platform actually supplies; record scan age so a reused result is not a fresh measurement. Compute lightweight magnetic/radio sequence features once, preserving bounded raw context around explicit corrections or suspected loops for research replay.

Use chunked local files and a declared per-session storage limit. Preserve durable corrections, accepted/rejected constraints, capability/gap records and enough raw data for the bounded research run; make full raw retention optional for routine product use. Radio identifiers can be locally keyed pseudonyms stable for a building/session, rather than SSIDs/device names uploaded by default. These are concrete data-minimization and battery choices; no external telemetry or backend is needed to run the first experiment. An open-source product and publicly shareable customer recordings are different things: do not commit customer plans, audio, identifiers or logs without separate authorization.

## What to do next

1. Extend the recorder's data contract to capability/status, raw observations, corrections and page-link events, keeping unsupported native sources explicit. Build the delivery route the owner requested separately; an Expo Go limitation is not evidence that the physical phone lacks a sensor.
2. Implement/reuse a free motion replay baseline and causal confirmation handling; prototype magnetic sequence loop proposals and opportunistic radio matching against history with uncertainty. Collect the channels together even while some estimator adapters are still experimental.
3. Run the fixed matrix above, preserve live estimates, diagnose losses, then expand whichever cues demonstrate useful marginal gains. Do not select one cue forever or promise that more cues always improve the estimate.

Vendor descriptions remain **learning references**, not paid dependencies or code we claim to own. Reimplement openly described principles using appropriately licensed code and independently obtained data. Do not claim access to vendors' unreleased algorithms or copy code without a grant. No paid SDK, license purchase or service signup is proposed here.

## Sources inspected

- **F1:** IndoorFusionNav [README at inspected revision](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/README.md): offline analysis, synchronization caveat, fixed APs and demo contracts.
- **F2:** [EKF code](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/location/fusion.py).
- **F3:** [Fingerprint code](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/location/wifi.py).
- **F4:** [MIT license](https://github.com/salmoshu/IndoorFusionNav/blob/ce44dade702cca816edae921295e363e8bbacb6a/LICENSE).
- **M1:** Official [magnetic SLAM README](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/README.md), linking the authors' MFI 2024 paper and stating MATLAB/runtime dependencies.
- **M2:** [prepareData.m](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/tools/prepareData.m): ARKit-derived position/orientation and generated noisy odometry.
- **M3:** [EKF/RTS loop-closure source](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/src/magSLAMwithLoopClosures.m). [runSLAM.m](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/runSLAM.m) includes Procrustes-aligned scoring; do not adopt it as entrance-only live accuracy.
- **M4:** [MIT license](https://github.com/manonkok/1d-magnetic-field-slam/blob/2cd608c6403d46c392a5c61d9bbf567861d7c2c4/LICENSE).
- **R1:** rwifi_slam [README](https://github.com/RohanDwivedi/rwifi_slam/blob/9a106f732ae7cd9919ebe7892abeb6844992191b/README.md).
- **R2:** [Pose graph source](https://github.com/RohanDwivedi/rwifi_slam/blob/9a106f732ae7cd9919ebe7892abeb6844992191b/src/rwifi_slam_ros2/rwifi_slam_ros2/include/backend/pose_graph.py): g2opy odometry and robust DCS identity-pose loop constraints.
- **R3:** [Android RTT backend placeholder](https://github.com/RohanDwivedi/rwifi_slam/blob/9a106f732ae7cd9919ebe7892abeb6844992191b/src/wifi_rtt_interface/wifi_rtt_interface/android_backend.py).
- **R4:** [Apache-2.0 license](https://github.com/RohanDwivedi/rwifi_slam/blob/9a106f732ae7cd9919ebe7892abeb6844992191b/LICENSE).
- **C1:** [Calibration-free implementation README](https://github.com/AmrHendy/calibration-free-indoor-localization/blob/6b18c63e54b54e5749a2a228d7d36fea294d0d02/README.md).
- **C2:** [Batch optimization code](https://github.com/AmrHendy/calibration-free-indoor-localization/blob/6b18c63e54b54e5749a2a228d7d36fea294d0d02/src/IPIN.py).
- **C3:** [MIT implementation license](https://github.com/AmrHendy/calibration-free-indoor-localization/blob/6b18c63e54b54e5749a2a228d7d36fea294d0d02/LICENSE).
- **C4:** Original [Wi-Fi dataset README](https://github.com/SimonEBurgess/WiFi-SLAM/blob/03216315d7ee031d653dd1ebb0e4fe089deb1bdb/README.md) and [academic-use-only grant](https://github.com/SimonEBurgess/WiFi-SLAM/blob/03216315d7ee031d653dd1ebb0e4fe089deb1bdb/LICENSE.md).
- **G1:** [GTSAM README](https://github.com/borglab/gtsam/blob/14b00eb2fd6f757ed9bdb9739b77580ff6ec91e3/README.md).
- **G2:** [Core BSD license](https://github.com/borglab/gtsam/blob/14b00eb2fd6f757ed9bdb9739b77580ff6ec91e3/LICENSE.BSD).
- **G3:** [Bundled dependency license inventory](https://github.com/borglab/gtsam/blob/14b00eb2fd6f757ed9bdb9739b77580ff6ec91e3/LICENSE).
- **E:** Existing [engine source audit](https://github.com/IsaiahCalvo/Walkthu/blob/7281bf50edb2bd42b6ae5eef0f0eb7357dc4ddb0/docs/research/indoor-tracking-engines.md).
- **V:** Existing [validation and dataset audit](https://github.com/IsaiahCalvo/Walkthu/blob/5701454e7940d65d9854d95af273cf5341501bc0/docs/research/indoor-tracking-validation.md).
- **P:** Existing [platform capability audit](https://github.com/IsaiahCalvo/Walkthu/blob/fc123ea991fc162984546b6f6794317fce57996f/docs/research/indoor-platform-capabilities.md), supplemented by the current companion radio/platform investigations; this report does not supersede their verified OS API limits.

Only this Markdown file changed. Documentation verification: `git diff --check`; application tests are not applicable.
