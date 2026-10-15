# A downloaded free multi-sensor indoor dataset

Inspected October 15, 2026. This is an actual archive and recording diagnostic, not a positioning-accuracy experiment. No model was trained or run, no paid service was used, and no customer data was involved.

## Result

The organizer-published **IPIN 2025 Track 3** package gives us real, synchronized Android recordings of inertial, magnetic, pressure, Wi-Fi and Bluetooth observations, with reference landmarks and explicit floor transitions. We can start replay and sensor-fusion experiments here without requiring a new iPhone walk for every software change. The entire ZIP was downloaded, its published MD5 matched, and every member passed the ZIP CRC check. [1, 2]

It does **not** establish that an iPhone can collect the same inputs, that a tracker will work without a previous survey, or that a starting pin alone is sufficient. The dataset's existing training fingerprints are prior knowledge of this particular building. A first-visit experiment must withhold those fingerprints and distinguish previously visited portions from new portions. The floorplan images are **not in the public ZIP**: the included README says they are available only upon request. No request was sent. [2, 3]

## Download and rights audit

| Item | Verified value |
| --- | --- |
| First-party record | DOI `10.5281/zenodo.17087349` |
| File | `2025_IPIN_Competition_Track03.zip` |
| Downloaded size | 148,299,059 bytes |
| Published and observed MD5 | `e2d7c6101e9565d857abf228d52c93f4` |
| Observed SHA-256 | `120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77` |
| ZIP members | 173; all CRC checks passed |
| Record license | CC BY 4.0 |

The record's CC BY 4.0 license permits sharing and adaptation, including commercial purposes, with attribution and its other conditions. This makes the published data a candidate for attributed company R&D; it is not one of the research-only/noncommercial datasets rejected for that purpose. [1, 4]

There is **no separate LICENSE file in the ZIP**. I read the four included README copies, the technical annex, and searched the included MATLAB/README text for copyright/license/noncommercial/research-only restrictions. The README requests citation of the dataset DOI; no additional data-use prohibition was located. This statement reports the package inspection, rather than claiming a nonexistent included license document. Preserve the record metadata, attribution and download hashes. No separate permissive software license for the MATLAB tools was verified; do not transplant those tools into production code on the assumption that the dataset license is an open-source software license. [1–3]

Suggested attribution: Joaquín Torres-Sospedra et al., *Datasets and Supporting Materials for the IPIN 2025 Competition Track 3 (Smartphone-based, off-site)*, Zenodo, 2025, DOI 10.5281/zenodo.17087349, CC BY 4.0. Describe any transformations made. [1, 2]

## What is really in the archive

The package has 72 training logs, two testing logs, two scoring logs, a MATLAB parser, nine MATLAB files overall, 18 reference `.tra` files, five map-calibration `.cal` files, three CSV files and example evaluation output. Its PDF files are the technical annex and evaluation plots, not supplied architectural floorplan images. The two headerless scoring-reference CSVs contain 51 reference points each, covering floor IDs 2 through 6 and timestamps approximately 61.5 to 1746 seconds. [2]

The annex describes Samsung A5 2017/Android 8 and Samsung S24 Ultra/Android 15 devices, generally carried in front of the face or chest during training; testing/scoring allow less constrained handling. It describes arbitrary phone movement for about 20–40 seconds, then holding static for another 20–40 seconds before the first reference landmark. Training and testing contain landmark positions; scoring logs omit them and use separately published evaluation references. Prior building calibration and device-initialization time must not be hidden when comparing a result with the desired “enter, mark I’m here, walk” experience. [3, pp. 3–7]

Reference landmarks are **sparse**, not continuous surveyed position. The annex warns that lines joining testing landmarks show adjacency, not the exact walked path. Interpolating those lines and treating them as exact ground truth would mis-score deviations, stops and intermediate turns. [3, p. 3]

## One route actually parsed

Source member: `01 Logfiles/01 - Training/IPIN2025_T3_TrainingTrial23_session01_SA52.txt`.

The 2,907,956-byte text file identifies a Samsung SM-A520F running Android 8.0.0. Its SHA-256 is `9991fb27bf8bed97adfab25f72978c5b3e44843c5c0925d165e79d1de016122b`. I parsed all non-comment records with a small local Python diagnostic; this did not use MATLAB or any vendor service. App timestamps span **0.061–140.759 seconds**, an observed duration of **140.698 seconds**. Counts below come from the actual log, not the marketing description or expected schema. [2]

| Stream | Observed records | Observed timing or coverage |
| --- | ---: | --- |
| Accelerometer | 6,983 | Median sensor interval 20 ms; largest 23 ms |
| Gyroscope | 13,967 | Median sensor interval 10 ms; largest 12 ms |
| Calibrated magnetometer | 6,983 | Median sensor interval 20 ms; largest 22 ms |
| Uncalibrated magnetometer/bias | 6,983 | Median sensor interval 20 ms; largest 23 ms |
| AHRS orientation | 6,983 | Median sensor interval 20 ms; largest 23 ms |
| Pressure | 776 | Median sensor interval 181 ms; largest 187 ms |
| Ambient light | 776 | Median sensor interval 181 ms |
| Wi-Fi | 1,061 AP observations | 83 AP identifiers; 35 app-timestamp batches, median batch spacing 3.998 s |
| BLE | 1,694 advertisements | Eight BLE address identifiers, all labeled `CustomBLE` |
| Step events | 153 | Events, not a constant-rate signal |
| Sound level | 282 | Level summaries, not audio recordings |
| Reference positions | 7 | Floor IDs 2, 3, 2, 3, 2, 3, 2 |

The first landmark is at **62.348 s**; the final one is at **138.355 s**. These reference labels demonstrate repeated floor changes in the published route; I did not infer whether each transition was a stair or elevator ride from sensor values alone. The matching `.tra` file independently contains the same seven alternating floor labels. [2]

No non-comment line had a malformed app timestamp. Within every stream app timestamps were nondecreasing; the inertial/magnetic/pressure sensor timestamps were strictly increasing. All expected numeric fields in this route parsed to finite numbers, every observed stream had a consistent field count, and there were no empty fields. This is **not** proof of zero missing physical samples: the recorder's scheduling and unknown delivery losses still matter. GNSS, raw GNSS, humidity, temperature, proximity, classic Bluetooth and external IMU/RFID records were absent in this selected log despite some appearing in its generic format header. Missing streams must remain optional. [2]

The observed gyro cadence is roughly 100 Hz even though the annex discusses a 50 Hz setting. Use measured stream timestamps, not one assumed global sampling rate. The log header also distinguishes sensor capture time from common app read time. Wi-Fi rows repeat a scan's timestamp for multiple AP observations; row counts are **not** scan frequency, and repeated radio timestamps are not automatically corrupt samples. [2, 3, pp. 5–6]

## Useful experiments unlocked, and their limits

1. Build a local replay adapter that preserves each stream's timestamps, units and missingness. Check the raw log header/parser against the annex: actual `POSI` rows include a counter field before latitude, although the annex's abbreviated format omits it. [2, 3]
2. Run matched comparisons: inertial-only; plus pressure; plus magnetic revisits; plus available Wi-Fi/BLE revisits. Use the same held-out routes and distinguish adding a signal from adding a pre-survey map. Public data permits doing this without paid positioning APIs.
3. For the **no required pre-survey** condition, reveal only the starting landmark, later explicit correction landmarks when the experiment allows them, and observations accumulated up to the current replay time. Do not train a building fingerprint on all 72 logs and call the result first-visit positioning. Do not expose future landmark labels or future signal observations.
4. Use scoring-reference points only for independent evaluation. Keep the unmeasured spans unmeasured rather than declaring linear interpolation exact. Radio identities are anonymized, and the record is Android data from one building; it does not prove generalization, iPhone radio access, background reliability, annotation behavior or Surface support. [3]
5. Plan-aware tests remain a separate gap because the architectural images are not publicly included. A floorplan-free signal diagnostic is possible immediately; reliable registration onto a customer PDF has not been tested here.

No location estimate, floor classifier, model training, inference or accuracy score was produced in this inspection. Raw files and diagnostic scripts stay outside Git at `/workspace/scratch/ipin2025-track3/`; only this report is committed. This closes acquisition/format verification for one useful free dataset, not the overall tracking feasibility question.

## Primary sources

1. [Organizer Zenodo record](https://zenodo.org/records/17087349), [record API with size, checksum and license](https://zenodo.org/api/records/17087349).
2. [Actual organizer archive](https://zenodo.org/api/records/17087349/files/2025_IPIN_Competition_Track03.zip/content): ZIP manifest, `ZZ_README.txt` copies, selected raw log and matching `.tra`, parser, and scoring reference CSVs inspected as described above.
3. *IPIN2025 – track 3 technical annex v2*, included in the ZIP; also [organizer-hosted annex](https://competition.ipin-conference.org/fileadmin/assets/Previous_competition/2025/IPIN2025_-_track_3_technical_annex_v2.pdf). Section/page references use the document's printed page numbers.
4. [Creative Commons Attribution 4.0 license](https://creativecommons.org/licenses/by/4.0/), [legal code](https://creativecommons.org/licenses/by/4.0/legalcode.en).
