# Indoor replay: executable evidence and remaining observability gaps

Executed October 15, 2026. This report accompanies `experiments/indoor-replay/`, a Python standard-library cloud/local lab. Public-data experiments run without a phone, paid account, positioning SDK or model weights. A supplied iPhone trace is optional diagnostic input. Raw owner data, raw public measurements, identifiers and coordinates are not committed.

## What now runs

The lab normalizes actual Android IPIN and Walkthu iPhone recordings, preserves native and app receipt clocks internally, replays observations chronologically and withholds future references from the estimator. Synthetic scenarios add known paths/floor changes and controlled missing signals, dropouts, random loss and pressure drift. `results.json`, Markdown and SVG plots are generated outside Git.

Fifteen tests cover future-label invariance, causal correction timing, time-order rejection, stale pressure, missing heading, motion outages, page/node edits not being physical fixes, public CSV labels remaining outside observations, owner unit conversion, raw timestamp preservation and unsupported-unit rejection. These are executable safety/estimator invariants, not substitute field measurements.

From the repository root:

```sh
python -m unittest discover -s experiments/indoor-replay -v
python experiments/indoor-replay/replay.py --download-ipin --scoring-trial 03
```

For the already acquired cloud copy:

```sh
python experiments/indoor-replay/replay.py --ipin /workspace/scratch/ipin2025-track3/verified-full.zip --scoring-trial 03 --output /tmp/walkthu-replay-scoring03
```

Optional owner trace is supplied with `--iphone /path/to/walkthu-motion.json`. It is read locally, never uploaded or copied into the output. Generated output contains owner stream counts/timing diagnostics, not raw readings or checkpoint text. `--synthetic-only` runs without any external input or network.

## Actual long public-data result

Source: organizer IPIN 2025 Track 3, `IPIN2025_T3_ScoringTrial03.txt`, with its separate `GT_IPIN2025_T3_ScoringTrial03.csv` used by the scorer. The complete ZIP's published MD5 was verified as `e2d7c6101e9565d857abf228d52c93f4`. Selected raw scoring-log SHA-256: `8dedddc57c07cf8858813cdb77f9407649c60e037a9608c4e05dc19b66a39d4a`.

This run parsed **576,036 observations across 1,748.157 seconds**, approximately 29 minutes: 86,988 accelerometer, 173,982 gyro, 86,988 calibrated and 86,988 uncalibrated magnetic observations, 9,665 pressure, 19,323 Wi-Fi, 8,241 BLE, plus orientation, light, sound-level, GNSS and step records. Availability in this Android archive is not proof of availability in Expo Go/iOS.

There are 51 separately published reference points. The first supplies the simulated starting “I’m here”; the remaining 50 are evaluated without exposing their labels to the baseline, except when an explicitly scheduled confirmation is simulated. Labels between reference points are unknown. The two-correction policy places confirmations at reference indices 17 and 34, with each point scored **before** that confirmation is applied.

The baseline uses a five-sample causal pressure median, the standard relative-pressure altitude approximation, a fixed **3.5 m nominal storey height**, and the confirmed starting floor. The storey-height assumption was not tuned to this route's labels. This is a small pressure baseline, not completed multi-sensor positioning.

| Actual scoring03 replay | Starting fix only: correct / wrong / unknown floor labels | Starting fix plus two simulated confirmations |
| --- | --- | --- |
| Original recording | 49 / 1 / 0 | 49 / 1 / 0 |
| Pressure removed | 0 / 0 / 50 | 0 / 0 / 50 |
| Observations removed for middle 40% of record | 33 / 0 / 17 | 29 / 0 / 21 |
| Injected pressure drift of +0.01 hPa/s | 0 / 50 / 0 | 1 / 49 / 0 |
| Seeded independent 15% sample loss | 49 / 1 / 0 | 49 / 1 / 0 |

The clean run's one wrong floor estimate occurs at a reference timestamp around 668 seconds. This result is **49 of 50 sparse floor checks on one supplied Android route**, not a claim that indoor tracking is 98% accurate. It says nothing about room/corridor position, correctness between labels, unseen buildings or floor plans. The injected drift is a deliberate stress case, not a measured environmental-drift rate.

The worse dropout/correction result is retained: a confirmation made without a fresh pressure reading cannot establish a pressure-to-floor anchor. The conservative baseline then reports unknown until a later usable confirmation; it does not assume that absent readings prove unchanged elevation. Recalibration policies need testing rather than assuming every additional correction helps.

**Plan-position x/y is unobservable at all 50 later real reference checks.** The archive's device AHRS orientation is not trusted as the person's walking heading or registration to the customer's plan. Step counts and an assumed 0.7 m step length can supply an approximate travelled-distance diagnostic; they do not resolve direction or produce a justified map trajectory. No x/y accuracy score is fabricated.

## Second long public recording: scoring04

The integrating agent also ran the complete suite against
`IPIN2025_T3_ScoringTrial04sorted.txt` and its separately held-out
`GT_IPIN2025_T3_ScoringTrial04.csv`, using the same 3.5 m assumption and no
parameter changes. Raw-log SHA-256:
`d4fbabefad9e693bffe95b88099554206decf7621d73764bf4772fc3049b3e28`.
It contains **546,212 observations over 1,753.183 seconds**. Starting-fix-only
and two-simulated-correction policies each matched 49/50 later sparse floor
labels, with one wrong and no unknown floors. All 50 later x/y positions
remained unknown. Pressure removal produced 50 unknown floors; injected drift
produced 50 wrong floors for the starting-fix-only policy. The outage policy
produced 33 correct and 17 unknown floors.

This is a second recording in the same competition environment, not validation
in a new building, on an iPhone, or against continuous position truth. It tests
the second parser/reference pairing and preserves the same important failure
modes. Reproduce with the README's `--scoring-trial 04` command.

## Short real route and supplied phone trace

The default public route, `IPIN2025_T3_TrainingTrial23_session01_SA52.txt`, spans 140.698 seconds and has seven reference labels alternating between two floors. After the first fix the original-recording pressure baseline matches six later floor labels; x/y remains unknown at all six. Pressure removal makes all six floors unknown, and injected drift makes all six wrong. The short run alone would hide important generalization and robustness questions, hence the longer scoring run above.

The provided iPhone JSON parses as **6,567 events across 80.310 seconds**: 1,613 each of acceleration, gyro, magnetic and compound motion observations; two uncalibrated magnetic; 74 pressure; 27 step-counter updates; ten free-text checkpoints, one app-state event and one stop. The raw acceleration unit is g and is converted to m/s². Compound motion angular rates are converted from deg/s to rad/s. Compound and raw streams are marked correlated, not counted as independent sensors.

Its checkpoint text is **not ground truth** and is excluded from the output. It has no confirmed physical starting fix or surveyed reference route, so the lab computes no iPhone location/floor accuracy. It does show that the data can be ingested by the same cloud test environment. The two uncalibrated-magnetic readings across this trace should not be treated as a continuous second magnetic stream.

## What the generated scenarios establish

With exact synthetic headings and step distances, trajectory bookkeeping reproduces the generated positions. Removing the heading makes the whole moving trajectory unknown. The causal pressure median misses one synthetic transition landmark because its smoothing introduces lag. These outcomes validate that the harness can expose unknowns and failures; they do not validate those synthetic sensors against a real building.

The observation stream does not contain future landmark labels or whole-building fingerprints. Only explicit scheduled `fix` events can alter the physical reference. Page links, document edits and asset nodes are separate information. A future page-link/map module may add constraints without treating the edited page as the device's physical floor. A future magnetic/radio matcher should propose links to earlier observations with uncertainty, not invent registered coordinates from an RSSI alone.

## Limits and next concrete integration

This is a functioning replay/test environment, not an app tracking engine. It does not yet implement gyro-based pedestrian heading estimation, magnetic/radio online place recognition, robust multi-cue fusion, outlier gating, map registration or floor-change activity classification. The interface preserves the inputs needed to compare those candidates. Plug them into chronological `accept(event)` / `estimate(t)` methods and evaluate against the same withheld labels, always distinguishing previously visited space from a first visit.

The public archive has **no architectural floorplan images**; its README says those are available on request. No request was sent. Consequently no customer-map alignment or hallway/wall assumption is validated here. Public radio IDs are anonymized. A no-pre-survey experiment must not secretly reuse all of this building's training fingerprints. Owner walks are useful later for target-device validity, but they do not block cloud development and public/synthetic falsification tests now.

Validation completed: 15 unittest cases pass; short public route plus owner ingestion executed; long scoring03 original/ablations with both correction policies executed; derived report and SVG outputs exported. No npm dependencies are installed in this worktree, and these isolated standard-library files do not affect the web/mobile runtime.

## Primary sources and provenance

- [Organizer dataset record and CC BY 4.0 license declaration](https://zenodo.org/records/17087349), DOI `10.5281/zenodo.17087349`; Joaquín Torres-Sospedra et al., *Datasets and Supporting Materials for the IPIN 2025 Competition Track 3 (Smartphone-based, off-site)*, 2025. Transformations here: parsing, unit normalization, causal replay, derived statistics, hypothetical scheduled corrections and explicitly labeled failure injections.
- [Actual ZIP](https://zenodo.org/api/records/17087349/files/2025_IPIN_Competition_Track03.zip/content), raw trial, separate reference CSV, included README and technical annex. The included annex explains sparse references, two clocks, calibration and Android device/carry conditions; the archive inspection report is in research branch `research/indoor-free-dataset`.
- Supplied owner JSON: read only from the attachment workspace; no raw content, coordinates, private checkpoint labels or device clock values reproduced in this report.
