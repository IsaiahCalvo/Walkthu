# Separate conditional BROAD provided-grid audit

Frozen before acquisition of any BROAD sensor/pose array, 2026-10-16.
Owner coordinator explicitly authorizes a separate unqualified author-grid audit
while retaining the original strict protocol's FAILED/UNKNOWN eligibility.
Original strict protocol SHA256 remains
`6d3c0bcd614e8e0e4a251dd991af7701c617cd011ba40b0068ac45b7717f4a31`.
No native timestamp, receipt clock, calibration state or physical qualification
is invented. No setting `Provenance.calibrated=True` for unknown source state.

## Fixed file and source rights

BROAD author repository `dlaidig/broad` commit
`7e2f8189bb4a3ac91eae32c69b6bc87f08a6e2ad` explicitly licenses DATA CC BY4.0;
root LICENSE SHA256 `9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411`.
Paper DOI10.3390/data6070072 documents magnetic uT, optical position metres,
Optitrack independent measurement and author-synchronized/resampled grid.
The example software's separate license does not clear every inherited algorithm;
no author algorithm will be adopted or executed.

No official test split is declared. Select the lexicographically first HDF5
recording as untouched PILOT, not independent benchmark:
`data_hdf5/01_undisturbed_slow_rotation_A.hdf5` (source-reported4,255,783bytes).
Fetch exact pinned author blob anonymously, max250,000,000new sensor bytes,
no extraction/archive needed, no other recording selected by outcomes.
Check exact bytes, Git blob hash against author tree, observed SHA256, HDF5
attributes/notices. Unknown/contradictory rights halt performance processing.
All raw signals, positions, motion paths and identifiers remain outside Git.

## Predeclared audit and optional diagnostic

First inspect only schema/attributes, dimensions, dtypes and finiteness/counts.
Preserve sampling rate as author nominal grid, sample index as synthetic nominal
clock; raw acquisition/receipt clock and synchronization error remain unknown.
Document author resampling and sensor/marker alignment, without reconstructing
raw OMC or pretending prepared data are raw physical observations.

If magnetic units and shared-grid optical position contract are confirmed,
implement a separate explicitly UNQUALIFIED comparison path, not a qualified
input to the existing detector. Reuse frozen absolute-uT DTW utility only;
keep window/variance/gap/separation/band/threshold unchanged. Input/output must
carry calibration_state=unknown, clock_semantics=author-resampled-nominal-index,
native_timestamp=null, receipt_timestamp=null, and qualified_relocation=false.
Never construct false calibrated Provenance. Magnitude-window extraction is
original research code with unknown-source flags, and cannot produce pose fixes.

Use row index divided by author sampling_rate, first sample origin0, preserve
row order, no native-gap inference from absent timestamps. First half by nominal
TIME enrolls; second half verifies against first-half windows only. Query is
before enrollment; no verification window enters history. Whole-window end
must be <= midpoint to enroll; a window spanning midpoint is excluded. History
cap1024, normal stride4/cadence0.5s/gap1.5s/30swhole-window separation. Retain
weak-signal abstentions and multiple-episode aliases, never retune a threshold.

Offline scoring uses nearest-past PROVIDED-GRID opt_pos row <=0.1nominalseconds
at both actual endpoints (reverse maps old START), no interpolation/future row
by our scorer. Optical positions were already resampled upstream; preserve that
qualification. <=3m compatible, >=8m conflicting, between indeterminate; missing
finite values/frame/clock contract unknown. No floor identity is inferred.
Report reference extent only as aggregate maximum pairwise-axis span/diameter
bound, never coordinates. If the room cannot supply >=8m negatives, explicit
absence of conflicting support means no false-positive qualification.

Do not suppress rest or use movement labels as detector inputs. Movement flags
may be counted only after candidate generation. Per replay120s cap; retained
failures stop rather than choose favorable prefixes. Authored controls verify
frozen enrollment, reverse anchor, same-signature spatial alias, unknown source
flags and no future reference selection. Output aggregates/checksums only.
This pilot qualifies neither phone carry, clock accuracy, calibration nor field
relocalization. No production/runtime/phone-lab/QR/deployment changes.
