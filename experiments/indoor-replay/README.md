# Indoor replay lab

A Python 3.10+ standard-library lab that runs on this cloud machine. It needs no phone, API account, paid SDK, model weights or Python packages. A real phone recording is optional input, not a prerequisite for running the public-data experiments.

From the repository root, run:

```sh
python experiments/indoor-replay/replay.py --download-ipin
```

This downloads the organizer's free 148 MB IPIN 2025 Track 3 ZIP to the local user cache, verifies its published checksum, and runs the short public route plus deterministic synthetic failure scenarios. Subsequent runs reuse the verified cache. The initial network download can take several minutes. Downloading the public dataset is the only network operation; nothing is uploaded.

Already downloaded ZIP/raw log:

```sh
python experiments/indoor-replay/replay.py --ipin /path/to/2025_IPIN_Competition_Track03.zip
```

Long public scoring route with separately held-out reference labels:

```sh
python experiments/indoor-replay/replay.py --ipin /path/to/2025_IPIN_Competition_Track03.zip --scoring-trial 03
```

Optional existing iPhone trace, read only from the local filesystem:

```sh
python experiments/indoor-replay/replay.py --ipin /path/to/2025_IPIN_Competition_Track03.zip --iphone /path/to/walkthu-motion.json
```

No network or dataset is required for the generated fixture:

```sh
python experiments/indoor-replay/replay.py --synthetic-only
python -m unittest discover -s experiments/indoor-replay -v
```

`--output /tmp/my-replay` selects an output directory (default `/tmp/walkthu-indoor-replay`). Outputs are `results.json`, `results.md`, `synthetic-floors.svg` and, when public data is included, `ipin-floors.svg`. These contain derived summaries/evaluation, not copied sensor records. The iPhone section excludes raw readings, checkpoint labels, exact device clock values, radio identifiers and coordinates. Keep recordings/results outside Git. There is no deployment step.

## What the baseline does

It reads the actual IPIN semicolon format, including the `POSI` counter omitted from the annex's abbreviated format, and the Walkthu iPhone JSON format. It normalizes acceleration into m/s², angular rates into rad/s, magnetic fields into µT and pressure into hPa. Raw sample payloads and both native capture timestamps and app receipt timestamps are retained internally. The common replay axis is app receipt time; independent native clock epochs are not silently equated. Compound iPhone motion sources are flagged as correlated with the raw streams.

The baseline estimates relative height from pressure, then rounds against an explicitly assumed 3.5 m storey height. The first reference provides the simulated starting confirmation. A second policy simulates two later explicit confirmations at one-third/two-thirds of the route's reference points. The evaluator scores the estimate **before** applying a confirmation at that timestamp. These simulated human corrections are assumptions, not automatically recognized positions. `--floor-height-m` changes the nominal height; this does not calibrate itself from held-out truth.

A simple step-distance baseline can propagate synthetic world-frame walk headings. On the real logs the walk heading/registration is unknown, so x/y becomes **unobservable** after moving away from a fix. Device AHRS yaw, the way a phone is held, page edits, asset nodes and a bare RSSI are not accepted as world-frame position/heading measurements. Missing step/direction history also invalidates trajectory propagation. Pressure older than three seconds is unknown; a fix made without fresh pressure does not invent a pressure anchor.

The experiment has seeded random sample loss, an interval with no observations, a pressure-drift injection and a missing-pressure ablation. Synthetic examples have explicit known headings and generated ground truth so invariant tests are possible; they are not indoor accuracy evidence. The median-pressure filter intentionally exposes some transition lag. Corrections can also fail to help under drift or stale pressure: results report that rather than assuming more cues guarantee improvement.

## Separation and plugin contract

`model.Event` has `t`, `kind`, `values`, `source`, `native_time`, `received_time`, `event_id` and internal-only `raw`. `Recording.references` is separate from `Recording.events`. The baseline receives observations and explicit scheduled `fix` events; the scorer alone receives held-out references. A future estimator should implement equivalent `accept(event)` and `estimate(t)` methods without receiving the reference list. Do not put future fingerprints or landmark labels into the observation stream.

`orientation` events carry device-yaw provenance and unregistered frame; a trusted `heading` requires provenance `explicit_walk_heading_world_frame`. Pressure values carry `reference=ambient_absolute_not_floor`. A `fix` is a confirmed physical location, independent of the edited document page. Radio `id` fields are internal observations only. Future magnetic/radio place-recognition should emit candidate links to past event IDs and uncertainty, not silently turn a repeated signature into surveyed x/y. This baseline does not implement that recognition or reuse company SDK code.

## Data and limits

The IPIN dataset is [organizer-published](https://zenodo.org/records/17087349), DOI `10.5281/zenodo.17087349`, CC BY 4.0, credited to Joaquín Torres-Sospedra et al. The whole ZIP MD5 is `e2d7c6101e9565d857abf228d52c93f4`; size 148,299,059 bytes. The first inspection report is on branch `research/indoor-free-dataset` in `docs/research/indoor-free-multisensor-data.md`. No dataset/owner raw files are committed here.

The ZIP has no architectural floorplan images; plan registration has not been tested. Ground truth is sparse landmark positions, not a continuous exact path. No iPhone accuracy can be calculated from the owner's free-text checkpoints. A short two-floor success does not establish robustness to storey-height differences, weather/HVAC pressure, elevators, arbitrary carry, background execution, map noise or previously unseen buildings. The reports deliberately count correct, wrong and unknown states separately. See `docs/research/indoor-replay-results.md` for actual run evidence.
