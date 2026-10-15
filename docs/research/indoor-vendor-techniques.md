# Techniques behind real indoor positioning: what can be reproduced without paid services

Research date: October 15, 2026. This extends `indoor-positioning-product-options.md` with primary methods and platform documentation. Scope: free research/experiments, no commercial SDK integration, account registration, vendor contact or paid API. Customer drawings were not uploaded. Only this report is committed; downloaded sources remain scratch evidence. No live localization or phone experiment was run for this report.

## What the public evidence actually gives us

**People have built indoor systems that learn as people walk, without a preliminary signal survey.** Those methods usually combine drift-prone motion with repeated recognizable places, multiple traces, or prepared geometry. They do not establish a perfect first walk on a noisy arbitrary PDF. The strongest immediate design is to preserve raw sensor events and explicit current-position fixes, then compare progressively richer estimators in replay. Treat a learned signature or page link as evidence with limited scope, not as proof of exact position.

Commercial products confirm that the category exists. Oriient describes a trained mapper collecting a building's magnetic landscape; Mapsted claims no external hardware but does not publicly document enough of the positioning engine to reproduce it. IndoorAtlas requires mapping; its current getting-started guide calls for beacon coverage for iOS users. Those are meaningful deployment distinctions, not reasons to dismiss the products. This report does not reverse-engineer their binaries or claim that the following papers describe any vendor's proprietary implementation. [V1–V3]

## New substantive primary sources and useful mechanisms

### 1. UnLoc: discover natural landmarks during ordinary walking

The authors' **No Need to War-Drive: Unsupervised Indoor Localization** paper describes dead reckoning from a known reference such as a building entrance, automatic recognition of natural landmarks, and iterative improvement of both user and landmark locations. Examples include elevator acceleration patterns, distinctive magnetic fluctuations and Wi-Fi signatures. Wi-Fi partitions the environment into smaller areas so a landmark need only be distinctive locally. Locations from multiple visits/phones refine a landmark; subsequent encounters recalibrate the walk. Its abstract reports a 1.69 m median, but that figure is the authors' evaluation, **not a performance target or reproduced result for Walkthu**. [S1, abstract, §§2–4]

**What “no survey” means here:** no dedicated war-driving phase, not zero learning. The paper explicitly says the first users can have inferior accuracy and describes convergence with additional data (less than two person-hours in its test). Heterogeneous hardware was not tested; arbitrary phone orientation remains future work despite hand/pocket experiments. Android Wi-Fi observations used by the design cannot simply be obtained through a general iPhone scanning API. [S1, introduction, §5; S6]

**Free experiment it suggests:** learn candidate landmarks from explicit revisits during a replay: retain a short acceleration/turn/magnetic window around each independently confirmed current-position fix. Match later windows using a conservative sequence-distance gate and predicted reachable region. Compare PDR alone, PDR plus true manual fixes, and PDR plus learned candidate revisits. Split enrollment and evaluation visits; count false loop closures separately. A magnetic pattern recorded at one point is not automatically unique across the building. Omit Wi-Fi on the iPhone path; label that as a reduced-input experiment, not a reproduction of full UnLoc.

### 2. CrowdInside: natural anchors reset drift and traces gradually reveal topology

The original **CrowdInside: Automatic Construction of Indoor Floorplans** paper reconstructs traces and topology from crowdsourced Android inertial data. Its pipeline identifies anchors such as entrances, elevators, stairs and escalators, resets trace error at recognized anchors and clusters traces/segments into higher-level spaces. It describes acceleration patterns for elevator ascent/descent and estimates for floor travel, and a classification tree for motion activities. CrowdInside does not require that the input PDF already be machine-readable. [S2, §§2–3, Figs. 4, 6–8]

**Limits:** a crowd-generated floor shape is not a surveyed architectural drawing. Walked traces support traversed-space hypotheses; they do not prove walls, unopened rooms or the absence of alternate routes. The paper's entrance anchors use GPS-loss events and aggregation across traces, which is weaker than the owner deliberately identifying an entrance. Its finite-device Android evaluations and historical activity classifiers do not establish modern iPhone/Surface, arbitrary note-taking, elevator stops or floor numbering. [S2, §§2.2–4]

**Free experiment it suggests:** implement a transition-event detector with states `walking`, `stationary`, `possible stairs`, `possible elevator`, and `unknown`; use vertical acceleration, steps and available relative height, without immediately assigning a named floor. Replay elevator-like acceleration pulses with and without pressure evidence, long stationary periods, phone handling and stair-like periodic steps. Track false transitions, missed transitions and detection delay. A user-confirmed physical floor resolves the name and re-seeds the transition model. Later, aggregate confirmed routes into a **walked-path graph**, without inferring building walls.

### 3. Magnetic-field SLAM: online mapping exists, but check the odometry input

**Scalable Magnetic Field SLAM in 3D Using Gaussian Process Maps** builds the magnetic map while localizing: local 3D Gaussian-process field models, reduced-rank representations, and a Rao–Blackwellised particle filter maintain pose and field uncertainty. Map blocks are allocated as the path reaches new space. On revisits, magnetic likelihood helps select motion hypotheses and close loops. The world origin/orientation are gauge freedoms: the paper explicitly states absolute position and orientation are unobservable without an external reference. [S3, §§2–3, Algorithm 1]

**Critical dependency:** the empirical smartphone odometry is **Apple ARKit using IMU plus camera**, not pure handheld IMU. Its implementation ran offline in MATLAB. The conclusion explicitly calls inertial PDR as odometry future work. Therefore this paper establishes online magnetic-map/loop-closure mechanics, not an already-proven camera-free solution for the owner's workflow. On the first pass through unvisited space, there is no existing magnetic map to relocalize against; Algorithm 1 avoids collapsing hypotheses until revisits. Height and device orientation also affect a full 3D vector-field observation. [S3, §4, Algorithm 1, §5]

**Free experiment it suggests:** first test a much smaller orientation-tolerant magnetic **sequence revisit detector**, not a full 3D GP SLAM port. Retain magnetic magnitude and calibrated orientation-relative features separately. Score same-place return sequences against different-place hard negatives, including similar corridors and changed carrying height; require temporal consistency and reachable-position consistency. Then optionally evaluate whether a magnetic likelihood improves an existing particle replay. A camera-derived reference trajectory can be ground truth or an explicitly separate comparison, but never hidden as a production input in a claimed camera-free run.

### 4. Android Wi-Fi RTT: geometric ranging without connecting, with infrastructure prerequisites

Google's engineering guide explains Wi-Fi RTT as round-trip-time distance to compatible APs; three or more APs with known positions can support multilateration. The requesting phone need not connect to the APs. Android 9 introduced the API; the guide also documents Android 15 802.11az support, compatible hardware/standards, permissions and background throttling. AP coordinates must come from prior data or supported location information. [S4]

**Why it is not the default here:** “does not connect” does not mean “does not need Wi-Fi infrastructure.” Existing AP compatibility, coordinates, Android device support and access restrictions remain prerequisites, and this is not a general iPhone API. The guide's typical 1–2 m result is not a guarantee across our venues. RSSI fingerprinting is another mechanism, requiring its own signal map and calibration; it is not interchangeable with RTT.

**Free experiment it suggests:** build an optional ranging-adapter interface and validate it entirely with synthetic distance measurements, known AP coordinates, noise, outliers and insufficient-AP cases. Compare robust multilateration residuals and uncertainty against a baseline. Keep this adapter disabled when no compatible evidence exists. This experiment can demonstrate a correct estimator but not a venue/device's ranging accuracy. It need not block the no-infrastructure path.

### 5. Apple platform limits: Wi-Fi scanning and altitude data are separate capabilities

Apple **TN3111** states that iOS has **no general-purpose Wi-Fi scanning/configuration API**, and applies the discussion to iPadOS. `NEHotspotHelper` requires a special entitlement and is restricted to hotspot integration; Apple explicitly says it is not for Wi-Fi-based location. Therefore old Android Wi-Fi landmark methods cannot be ported by assuming native iOS unlocks arbitrary AP RSSI scanning. [S6]

Apple **CMAltimeter** documentation provides relative and absolute altitude events, calls for checking availability separately and requires a motion-usage declaration. **CMAltitudeData** represents a recorded change in altitude with pressure/relative-altitude fields; it is not a named-floor identifier. [S5]

**Free experiment it suggests:** validate separate capability flags (`relativeAltitudeAvailable`, pressure source, units, timestamps) and feed a floor-transition module synthetic stable-height, stair ascent, elevator ascent, weather-like slow drift, abrupt pressure disturbances and missing-data cases. It should output `up/down/unknown` evidence plus uncertainty until a physical-floor reference is available. The existence of a pressure API does not establish background continuity or automatic floor naming. Never invent pressure samples on devices that lack them.

### 6. Situm engineering instructions: floor transition hints and barometer acceleration

Situm's floor-transition guide describes two accelerators: **path mode**, using configured floor heights and cross-floor connection nodes, and **barometer mode**, using the device's barometer without path/floor-height information. Path mode's published heuristic helps a transition when near a connection node (the page states 20 m), requires nodes in calibrated regions, and regenerates the venue model. This is direct evidence of how an established product combines topology and sensor evidence rather than extracting every transition from a drawing automatically. It is still an existing calibrated positioning system; this guide does not reveal the complete estimator or justify copying the numerical radius. [S7]

**Free experiment it suggests:** use optional manually confirmed stair/elevator connections as *hypothesis priors*. Compare floor inference with no topology, correct topology and deliberately wrong topology. Route page editing must not trigger an event. Unknown connection location or stale geometry must lower confidence rather than force a floor jump. A bridge is a connector between building contexts, not necessarily an altitude change.

## How to use page links and “I am here” without pretending to know the walls

These are proposed implementation choices derived from the above methods, not vendor behavior or measured product results:

1. **Directional page links form a logical adjacency graph.** Record the two sheets, side of attachment and explicit same-physical-floor relationship if confirmed. Keep it separate from a metric transform. A topological loop is a consistency check; it does not determine how many meters the sheets overlap or their scale/rotation. Label missing alignment instead of silently equating page edges to a building seam.
2. **Track in an independent physical coordinate frame.** A supplied drawing is a display/reference layer until scale, orientation and alignment have evidence. When there is no metric registration, retain a local trace and explicit sheet anchors; do not manufacture precise cross-sheet coordinates.
3. **“I am here” is a timestamped observation with uncertainty and provenance.** An explicit present-location confirmation can update the live estimate and begin a new segment if the old estimate is lost. Keep raw measurements and old estimates for diagnosis. The default correction applies forward; editing past notes/assets or navigating to another PDF page supplies no position observation.
4. **An asset node is not a calibration anchor by default.** A proposed camera across a room, or one entered later from memory, provides no evidence of where the phone stands. Only a separate deliberate action confirming current physical position may supply a fix. A node created from the app's estimated dot must not be counted as independent truth.
5. **Two reliable spatial fixes can constrain heading/scale.** In a replay, estimate an SE(2) rotation/translation (and optional step-scale factor) from PDR displacements and confirmed coordinates. Require enough displacement and report residuals; arbitrary long looping motion is not a straight-line distance calibration. Keep heading and scale uncertain when the evidence is degenerate. One starting point alone cannot supply both.
6. **Maps constrain only what was confirmed.** Clean verified geometry may support soft map-matching likelihoods; a page-link graph only supports page/floor adjacency. Noisy aerials, handwritten sheets and stale plans should run with weak/no wall likelihood. Never reject every plausible motion hypothesis merely because the drawing lacks a door.

## Concrete free experiments that do not wait for a phone walk

| Experiment | Inputs available without new field capture | Comparison and pass/fail evidence |
| --- | --- | --- |
| **A. Fix recovery and editor isolation** | Analytic 2D paths, injected heading/step errors, true current-location fixes with known noise, PDF-page edits and unrelated asset nodes | Compare no fixes / explicit fixes / incorrectly trusting every node. Measure recovery time, trajectory discontinuities, time confidently wrong, and whether edits change the tracker. Exact correctness of state transitions is testable now; real drift is not. |
| **B. Linked sheets without fake stitching** | Two- and four-sheet graphs, different synthetic scales/rotations, overlap, missing/wrong links | Establish that page adjacency is preserved without emitting unsupported metric crossings. Require an anchor/alignment observation before exact cross-sheet placement. Test a broad seam and a bridge as separate fixtures. |
| **C. Transition evidence** | Synthetic timestamped step, acceleration and relative-altitude/pressure sequences, missing sensors, known actual transition labels | Compare pressure-only / motion-only / fused evidence; report false floor changes during note taking, unknown time, confidence and recovery after an explicit floor confirmation. Do not grade using the estimator's own labels. |
| **D. Revisit utility and harm** | Synthetic spatially varying magnetic fields with device bias/height changes; later use permitted published traces | Compare no revisits / oracle correct revisits / detector revisits including deliberate false positives. Report false closures and recovery, not only lower endpoint error. Synthetic success proves logic only. |
| **E. Optional ranging adapter** | Known virtual APs and deterministic range noise/outliers/dropout | Robust multilateration must return bounded residual/uncertainty when supported and `unavailable/uncertain` when underdetermined. No dependency on a paid service or customer network. |

Start with A–C because they test required behavior independently of the selected engine; D evaluates the most relevant no-survey idea; E remains optional. A later phone recording is still needed to determine actual iPhone sensor quality, natural carry behavior, background interruptions and room/floor accuracy. We should not ask the owner to perform field tests before providing a simple runnable capture path and a short script.

## Reproducible evidence extraction and limitations

The source PDFs were downloaded directly from authors/arXiv, checked for PDF signatures and extracted with Poppler `pdftotext -layout`. Relevant sections were read, including limitations and experiment inputs; source provenance is more informative than marketing accuracy numbers. The new primary documents S1–S7 were read in this pass. V1–V3 are commercial source context carried from the earlier audit, not counted as new technical evidence. Microsoft-hosted Zee paper/page returned HTTP 403 and was not used to claim an inspected result. A mistakenly queried unrelated arXiv HTML was excluded.

To reproduce the three inspected paper extractions in a disposable directory:

```bash
curl --fail --location https://synrg.csl.illinois.edu/papers/unloc.pdf --output unloc.pdf
curl --fail --location https://arxiv.org/pdf/1209.3794 --output crowdinside.pdf
curl --fail --location https://arxiv.org/pdf/1804.01926 --output magnetic-slam.pdf
pdftotext -layout unloc.pdf unloc.txt
pdftotext -layout crowdinside.pdf crowdinside.txt
pdftotext -layout magnetic-slam.pdf magnetic-slam.txt
rg -n 'LIMITATIONS|Orientation|first few|ARKit|future work|anchor|WiFi' ./*.txt
sha256sum ./*.pdf
```

Observed PDF hashes:

| Source | SHA-256 |
| --- | --- |
| S1 UnLoc | `d9a3016e125c926bc1d71439fd518bb45e1708821971faddb3851f5c62ac333a` |
| S2 CrowdInside | `5fae2c40e17152d9588ff35f9e495e1bfc7f0a8402f56fd0db0eaf3bf4e71152` |
| S3 Magnetic SLAM | `7ae875e72e1d3176cd4a59be9f8c18198fb14c60be881d54d2f6ecb5fdbcea61` |

Apple's documentation was read through its public DocC JSON representations (`https://developer.apple.com/tutorials/data/documentation/coremotion/cmaltimeter.json`, `.../coremotion/cmaltitudedata.json`, `.../technotes/tn3111-ios-wifi-api-overview.json`), retaining `abstract`, content sections and referenced APIs. Public web/API docs are mutable; this is an October 15 snapshot, not an SDK-runtime qualification. Reading an algorithm paper is not permission to copy separately licensed code or models; no third-party implementation or patent freedom-to-operate assessment was performed. The proposed free experiments can be implemented independently with analytic fixtures and ordinary numerical libraries; they do not establish commercial distribution rights for any vendor SDK.

## Primary citations

- **S1:** Wang, Sen, Elgohary, Farid, Youssef and Roy Choudhury, *No Need to War-Drive: Unsupervised Indoor Localization*. [Author-hosted full paper](https://synrg.csl.illinois.edu/papers/unloc.pdf), especially architecture, natural-landmark refinement, evaluation over time and §5 limitations.
- **S2:** Alzantot and Youssef, *CrowdInside: Automatic Construction of Indoor Floorplans*. [Authors' arXiv full paper](https://arxiv.org/abs/1209.3794), §§2–4, particularly anchor-based resets and Fig. 7 elevator signatures.
- **S3:** Kok and Solin, *Scalable Magnetic Field SLAM in 3D Using Gaussian Process Maps* (2018). [Authors' arXiv version](https://arxiv.org/abs/1804.01926), §§2–5 and Algorithm 1; camera odometry dependency is in §4, pure-inertial substitution in §5 future work.
- **S4:** Google, [Wi-Fi location: ranging with RTT](https://developer.android.com/develop/connectivity/wifi/wifi-rtt), hardware/permissions/AP-location requirements and background behavior.
- **S5:** Apple, [CMAltimeter](https://developer.apple.com/documentation/coremotion/cmaltimeter) and [CMAltitudeData](https://developer.apple.com/documentation/coremotion/cmaltitudedata), capability checks and altitude event meanings.
- **S6:** Apple, [TN3111: iOS Wi-Fi API overview](https://developer.apple.com/documentation/technotes/tn3111-ios-wifi-api-overview), general scanning absence and HotspotHelper use restrictions.
- **S7:** Situm, [How to speed up floor transitions](https://situm.com/docs/how-to-speed-up-floor-transitions/), path mode, floor-height/connection-node setup and barometer mode; page says updated February 13, 2026.
- **V1:** Oriient, [Geomagnetic indoor positioning technology](https://www.oriient.me/geomagnetic-indoor-positioning-technology/): mapper, location-map generation and smartphone magnetic matching.
- **V2:** Mapsted, [Indoor positioning technology](https://mapsted.com/indoor-positioning-technology), [CMS](https://mapsted.com/indoor-mapping-cms) and [SDK setup](https://developer.mapsted.com/mobile-sdk/getting-started/): hardware-free claim, floor-plan import and property-scoped licences.
- **V3:** IndoorAtlas, [Getting started](https://www.indooratlas.com/get-started/): floor-plan registration, physical mapping, quality validation and iOS beacon coverage instructions.
