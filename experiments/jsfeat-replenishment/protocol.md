# Frozen single causal replenishment candidate, before any new outputs

Room1 is a known regression, not held out. Preserve exact completed320×240
source-cadence baseline from jsfeat-device-profiles run
 d657dcb9edf04755a6c0dadb1ca093f7/source checkpoint9eeab75/resultsf8d4ad2.
Do not rerun or replace it. Fixed new cases:320×240 nominal first1,201 camera0
samples at original ~20Hz, plus empty/frozen first121. No additional profiles,
policy alternatives, data acquisition, parameter search or result-tuned retry.

Candidate subclasses the actual unchanged canonical VisualFeatureTracker.
Call original accept first, preserving all source/frame/clock/pixel validation,
original FAST seeding and original forward/backward LK validation. ONLY after a
tracked result passes original min8 tracks, min.5 retained ratio, FB<=1px and
border12: keep every exact retained current point in original order; detect
current-image FAST using original threshold20/cache discipline/ranking
(score descending,y ascending,x ascending); append detections at Euclidean
distance>=8px from every retained/new point, until original max80 total.
Detect each successful tracked frame with spare capacity. No removal/movement
of survivors, ID recycling, lower quality thresholds, new observation synthesis
or claim that new corners are validated correspondences.

Detections are future flow inputs only: current output/quality/tracks stay
unchanged. Only the next original validated flow may emit a new point through
the unchanged FeatureObservationAdapter; exact-coordinate lineage keeps existing
IDs and allocates monotone new IDs. Unknown/seeded, empty, repeated, rollback,
receiptgap or source/frame reset outputs do not replenish. Original unknown
retirement/reseeding remains; recovery/loss latches are never cleared.

Reuse the reviewed one-decoded-frame Python→framed private pipe→real frontend→
persist→ACK transport and unchanged preprocessing. Sourceuint16 512×512→float64
INTER_AREA320×240→floor(/256) gray8; exact pixel-center anisotropic K, original
DS tail/extrinsics and calibrated-export IMU affine identity. Exact rawsource-ns
text/BigInt/native int64 stays separate from derived synthetic receipt/
presentation elapsed-ms. No native capture/media provenance or phone calibration.

Reuse exact existing compiled profile wrapper, no C++ compile/backend rebuild.
Preserve30 current/shared,.05bbox,source/clock/order/gap/raw-popped watermark,
revision, finite and original loss gates. All three candidates must exit before
original independent scorer loads truth: first emitted valid origin only,
nearest-past<=20ms, no fit/reanchor/interpolation/future reference. Every failed,
missing, source-invalid, unsupported denominator stays visible; native0 always.

No new public rows/pixels/output until source freeze, authored controls and
independent pre-data review. Existing wrapper hash verified before/after. No
compile slot requested. Streaming frontends share120s; native selftest and three
candidates share120s;4s ownedgroup cleanup reserved INSIDE remaining inclusive
command budget; no spawn if<=4s left. New external disk<=128MiB, childfile<=32MiB,
no raster staging. Run only after parent CPU handoff, not during OpenVINS/
incremental/root reactor. Fresh UUID/pending-false/history/all-three denominator
receipts; all failures retained, nonzero integrity failure, no tuning retry.
Only sources, hashes and derived aggregates enter Git; all images, coordinates,
feature/pose/reference rows, native binaries and raw logs stay external.
