# Dense optical reference acquired; magnetic relocation remains unqualified

One small, explicitly CC BY 4.0 BROAD recording now supplies real magnetic
measurements and dense optical position reference for the replay harness.
The causal provided-grid experiment executed with unchanged DTW thresholds:
**four informative verification queries all abstained as ambiguous; zero pairs
were proposed or scored.** This rotation pilot spans less than a metre and
supplies no distant-place negatives. Neither a false-positive rate nor useful
relocalization accuracy can be inferred.

## Two separate evidence tiers, frozen before acquisition

The original [strict eligibility protocol](../../experiments/dense-magnetic-pose/protocol.md)
SHA256 is `6d3c0bcd614e8e0e4a251dd991af7701c617cd011ba40b0068ac45b7717f4a31`.
BROAD does **not** pass its native-clock/calibration requirements: the released
file has nominal sampling rate and a resampled reference grid, with acquisition,
receipt, synchronization error and magnetic calibration state unreported.
These facts remain unknown; no existing detector `calibrated=True` provenance
was fabricated.

A separately authorized, pre-acquisition [provided-grid protocol](../../experiments/dense-magnetic-pose/provided-grid-protocol.md)
SHA256 `22b270b2182f06e9aab23465eac42cc3b233c3905a2afdcbbaa92eadf603c8b2`
permits an **unqualified research comparison** on the author grid. Its source
state explicitly carries unknown calibration, null native/receipt timestamps,
nominal/resampled time and `qualified_relocation=false`. The state constructor
rejects attempts to promote those fields. The code reuses only the frozen DTW
utility and constants, through a separate original window/enrollment path.
It does not send positions or calibrated events to the tracking engine.

## Rights and exact selected input

The [BROAD author README](https://github.com/dlaidig/broad/blob/7e2f8189bb4a3ac91eae32c69b6bc87f08a6e2ad/README.md)
explicitly states: “The BROAD dataset is available under the terms of the
Creative Commons BY 4.0 license.” The [root data LICENSE](https://github.com/dlaidig/broad/blob/7e2f8189bb4a3ac91eae32c69b6bc87f08a6e2ad/LICENSE)
is CC BY 4.0, SHA256 `9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411`.
This is an affirmative **dataset** grant. Separately licensed example code and
its inherited algorithms are not assumed cleared or executed.

No official test partition is declared, so the protocol chose the
lexicographically first HDF5 recording as an untouched **pilot**:

| Input identity | Verified value |
| --- | --- |
| Author repository commit | `7e2f8189bb4a3ac91eae32c69b6bc87f08a6e2ad` |
| Member | `data_hdf5/01_undisturbed_slow_rotation_A.hdf5` |
| Actual downloaded sensor bytes | 4,255,783; one recording only |
| Publisher Git blob SHA1, independently checked | `88733d048421c890d799c711f320e56c2677d71c` |
| Observed file SHA256 | `46b3e75599d9783077d64245ddd1e898e8b3e813443aff13dc50698bc9f89ad0` |
| Declared acquisition/extraction limits | 250,000,000 new sensor bytes / 1,000,000,000 extracted bytes; no archive extraction needed |

The acquisition script checks frozen protocols, exact pinned notices, file size,
HDF5 signature and author Git blob. It rejects a cache within the Git worktree.
The SHA256 is an observed file identity, not a claimed published SHA256.
The file's internal information attribute identifies units/hardware/authors and
contains no additional data-use restriction; its hash is retained in the result.
Raw arrays, coordinates, paths and sample/radio identifiers stay outside Git.
No other candidate dataset's sensor records were acquired.

Attribution: Daniel Laidig, Marco Caruso, Andrea Cereatti and Thomas Seel,
*BROAD—A Benchmark for Robust Inertial Orientation Estimation*, Data, 2021,
[DOI 10.3390/data6070072](https://doi.org/10.3390/data6070072), CC BY 4.0.
Changes are original parsing, magnetic magnitudes/windows, causal enrollment
split, unqualified matching and separate aggregate reference checks. The new
code in this experiment is MIT; data and dependency licenses remain separate.

## Actual arrays, clocks and reference limits

The author HDF5 file contains 56,940 rows. `imu_mag`, `imu_acc`, `imu_gyr` and
`opt_pos` have three columns; `opt_quat` has four; `movement` is boolean.
The internal notice identifies magnetic units as microtesla and optical position
as metres. All magnetic rows are finite. **162 optical position rows and the
same number of optical quaternion rows are nonfinite**; these remain unknown,
without interpolation, nearest-finite backfill or use of future reference rows.

The source sampling rate is 2000/7 Hz (about 285.714 Hz), giving nominal duration
199.2865 seconds. Time is explicitly index divided by source rate, not a native
sensor acquisition or callback clock. The [source paper](https://www.mdpi.com/2306-5729/6/7/72)
describes Optitrack measurements at 120 Hz and synchronization/resampling to the
IMU grid using optical/gyroscope alignment. Author orientation alignment also
uses magnetic heading. We consume no author attitude; Euclidean position-pair
distance is invariant to a constant rotation. This does not remove timing
correlation, unknown synchronization error or unknown IMU-to-marker lever arm.
The marker-cluster reference and the magnetic sensor location are not assumed
identical. No floor identity, pedestrian heading or arbitrary phone carry is
provided by this slow-rotation laboratory trial.

## Executed causal comparison and denominators

Only magnetic observations and nominal grid metadata enter generation. The
first nominal-time half enrolls; second-half queries use **first-half history
only**. Windows crossing the midpoint are excluded. A separate continuously
learning diagnostic queries before enrolling each second-half window; its
results are labelled separately. Positions and movement flags enter only after
both generation passes. Thresholds, information gates and alias abstention are
unchanged; no subsequent recording was selected to manufacture negative support.

| Window phase | Low information | Informative first-half enrollment | Ambiguous verification | Proposed/scored pairs |
| --- | ---: | ---: | ---: | ---: |
| First half | 40 | 7 | 0 | 0 / 0 |
| Crosses midpoint | 3 | 0 | 0 | 0 / 0 |
| Verification half | 42 | 0 | 4 | 0 / 0 |

Both modes emit 96 windows and have those same decisions. Frozen history stays
at seven windows and enrolls zero verification windows. The separately labelled
continual mode enrolls four verification windows, retaining eleven total.
The four ambiguous queries are abstentions; they are not correct/candidate
returns. Empty scoring denominators stay empty/null, never “0% errors.”

Among **finite observed optical rows**, maximum displacement from the first
finite reference is 0.512022 m and the axis-aligned diameter upper bound is
0.571780 m. Therefore no pair of finite reference positions can be separated
by the frozen >=8 m conflict threshold: distant-place negative support is zero.
The missing rows make no spatial claim. These facts prevent a false-positive
qualification even if a proposed pair had been emitted. The actual audit ran
within the 120-second cap; exact wall time and source hashes are in results.json.

Nineteen focused controls pass, covering rights separation/conflicts, causal
prefixes, no verification enrollment, reverse START anchor, alias episodes,
unknown calibration/clock state, invalid gaps, missing/future optical references
and numeric overflow. An authored distinct-place identical magnetic signature
still produces a conflicting candidate in the separate scorer; this preserved
failure does not become a measured real-world false-positive rate.
An independent reviewer reproduced array/window/support arithmetic, query-before-
enrollment and result/source hashes, with no concrete defect. Hash agreement
is not an independent witness of pre-acquisition wall-clock chronology.

## Primary-source eligibility decisions and next executable task

Exact metadata URLs, byte counts, hashes, summaries and failed requests are in
[source-evidence.json](../../experiments/dense-magnetic-pose/source-evidence.json).
Only anonymous primary pages and author artifacts were read; no billed search,
customer upload, account token, AI model or outreach was used.

| Source | Decision from inspected primary evidence |
| --- | --- |
| RoNIN | Current FRDR deposit explicitly restricts data/models to non-commercial/scientific research. Do not acquire. GPL code does not override data terms. |
| RIDI | Author code is MIT; inspected page/README do not establish a separate commercial grant for the hosted dataset. Original Box link returns 404. Do not acquire based on software license. |
| OxIOD | Author page links a Google Form for a 1.01 GB dataset; explicit data grant/bounded anonymous recording not established. No form submitted or sensor data acquired. |
| ADVIO | Author README explicitly licenses data CC BY-NC 4.0; reference trajectory is IMU/fix-point derived. Reject for this lane. |
| Michigan UAV magnetic/mocap | Zenodo explicitly CC BY 4.0. A 3.114 GB ZIP supports verified HTTP206 metadata ranges; no sensor entry fetched. Its stated 4x3x2.25 m Optitrack volume also cannot supply >=8 m negatives. Defer. |
| PennCOSYVIO | Optical reference over a longer route is documented, but inspected formats list accelerometer/gyro only; magnetic stream and commercial data grant not established. No acquisition. |
| Michigan NCLT | Promising next **robot/vehicle** stressor, not pedestrian carry evidence. Explicit ODbL 1.0 + Database Contents License grant; author reader identifies microsecond time and magnetic Gauss columns. No sensor data acquired. |

The next distinct experiment should first freeze NCLT eligibility and reference
handling, then inspect its first lexicographic session (`2012-01-08`) under a
new bounded acquisition plan. The first-party page reports a 114 MB sensor
archive and 111 MB reference file, which might fit a 250 MB cap; these are not
measured download sizes. Check anonymous response sizes, archive notices,
calibration, magnetic Gauss-to-uT contract, source timestamps and actual
independent spatial negative coverage before scoring. The source explicitly
warns that reference poses come from SLAM graph nodes with odometry-based
interpolation to roughly 100 Hz: inspect graph-node versus interpolated labels
and common IMU/odometry inputs, not assumed independent absolute truth. Evaluate
ODbL/DbCL attribution/share-alike obligations for acquired data and any published
derived aggregate separately from our MIT code **before publishing that artifact**.
No native calibration or pedestrian carry qualification follows from this lead.

This slice changes no app/shared code, phone lab, QR, backend or deployment.
Application verification was not run in this checkout without installed application dependencies; focused
Python checks and actual permitted public-file audit are the evidence here.
