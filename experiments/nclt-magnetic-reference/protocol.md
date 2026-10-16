# Frozen NCLT magnetic-reference stressor

2026-10-16; before acquisition or inspection of any new NCLT sensor/reference
rows. This is a robot/vehicle magnetic alias stressor, never pedestrian/carry,
floor, native-device or positioning qualification.

## Source, rights and fixed inputs

Author page https://robots.engin.umich.edu/nclt/ explicitly grants dataset ODbL1.0
and individual contents DbCL1.0. Inspected license texts explicitly include
commercial use; dataset rights remain separate from MIT original code.
Before publishing results, include ODbL4.3 source/license notice, keep derived
databases under ODbL1.0, and make all alteration methods freely machine-readable
under4.6(b). Publish aggregate counts only, no raw/subset/derived coordinate or
signal database. Original acquisition/adaptation/scoring scripts constitute the
complete alteration method; source download URLs and measured hashes identify
the input. No author parser code executed/adopted; read its contract only.

Exactly first session2012-01-08; no alternate session selected from outcomes.
Anonymous author S3 artifacts, measured HEAD lengths before acquisition:
- sensor_data/2012-01-08_sen.tar.gz:119,476,983 bytes
- ground_truth/groundtruth_2012-01-08.csv:115,860,468 bytes
- covariance/cov_2012-01-08.csv:457,841 bytes
Base https://s3.us-east-2.amazonaws.com/nclt.perl.engin.umich.edu/
Combined235,795,292 bytes; cap250,000,000 sensor/reference bytes total.
Extract ONLY regular ms25.csv, no links, traversal or other sensor files;
actual extraction cap1,000,000,000bytes. Inventory other member names/notices
without extracting signals. Internal conflicting notices halt scoring.
Record HTTP lengths/ETag/observed SHA256; multipart ETag is NOT raw-file MD5.
No images/radio/private/customer data or new phone recording.

## Signal/clock/reference contract

Author paper DOI10.1177/0278364915614638 and read_ms25.py identify magnetic
columns1..3 Gauss, Unix-microsecond utime first column. Convert Gauss*100 to uT.
Preserve exact raw timestamp text/integer, original row order, raw clock domain,
source frame/internal-filter/calibration metadata. Work in relative integer
microsecond differences; no float Unix-epoch subtraction/native-clock fiction.
All logged data use one Segway computer with source time synchronization;
native acquisition/receipt semantics and measured error remain unknown.
Magnetic calibration state remains unknown unless the actual artifact explicitly
establishes it. No Provenance.calibrated=True override. Unqualified path reuses
frozen DTW utility/constants, carrying source/calibration unknown flags.

Paper: reference SLAM fuses wheel/FOG/IMU odometry, lidar scan matching and RTK
GPS; it is source-correlated, not assumed independent absolute truth. Author
read_ground_truth.py warns graph nodes occur about every8m and dense roughly
100Hz poses are odometry-interpolated. Covariance timestamps identify graph nodes.
Extract exact-timestamp graph-node joins separately; do not call nearest dense
rows exact graph nodes. Pose frame NED/metres; no yaw/floor truth consumed.
Source sensor-to-body lever arm remains a reference-location limitation.

## Causal unchanged candidate

16 samples, cadence0.5s, stride4, maxgap1.5s, whole-window separation30s,
minstd1uT, minspan3uT, rawabsoluteRMS<=1.5uT, forward/reverse band4 DTW,
minimum-sum path normalized by selected path length, prior history1024.
Invalid/nonincreasing/gapped timestamps or invalid fields break warmup; unknown
calibration/source state remains explicit. Query before enrollment. Temporal
aliases across non-overlapping old episodes abstain. Reverse current END anchors
old START. No mean/scale normalization, reference fitting or parameter retuning.

Two separately labelled modes on the same full sensor rows: (1) frozen first
TIME-half enrolls, second half verifies only against earlier first-half windows,
excluding midpoint-spanning windows; (2) continuously learns, query-before-enroll.
No position/reference/covariance data into generation. The frozen midpoint is
from sensor first/last TIME only. No pre-walk enrollment or initial pose.

May use conservative band-envelope LB_Keogh pruning for CPU only: the summed
squared distance outside each old window's radius4 envelope lower-bounds DTW
sum. Reject only when >1.5^2*31 (maximum monotone path length). Prove with authored
controls against frozen utility; no threshold change or approximate matching.
Single-threaded replay, no subprocess parallelism/BLAS threads; hard wall cap
300s per complete replay. If exceeded, retain failure and stop, no favorable
prefix/session. No extra signals/radio gate invented from absent channels.

## Separate held-out scoring and publication

After all candidates generated, read references. Primary conditional graph-node
tier uses ONLY exact covariance-to-dense timestamp joins; nearest-past node at
both matched anchors within1s; no future/interpolation by our scorer. Report
endpoint-age distribution and missing-node abstentions; 1s age is not exact
position truth. If exact joins absent, graph tier is unknown—do not substitute
future/nearest row. Secondary dense PROVIDED-reference tier uses nearest-past
row within0.1s and explicitly retains odometry/source correlation.

For each tier, same metric frame: <=3m compatible, >=8m conflicting, between
indeterminate; invalid/missing/clock-contract unknown stays unknown. Floor is
unknown; all results conditional/unqualified, no automatic correction API.
Report candidate, abstention, reference-age and spatial-negative support counts,
including eligible first-half/verification reference pairs separated>=8m, no
coordinates or time series. A conflicting fraction among emitted/scored
correlated pairs is not a population FPR, independent-trial estimate or recall.

Authored controls: raw-clock/frame/unknown state preservation, source gap/invalid
abstention, reverse START anchor, frozen verification non-enrollment, causal
prefix, safe-pruning parity, identical-signature distant-place false match,
reference graph exact-join vs interpolated split, past-only/tolerance/missing
score boundaries and numerical overflow. Independent read-only reviewer before
final commit. Save sources, checksums, failures, actual results and next task.
