# Causal JSfeat replenishment candidate

Source preparation only; public replay and scoring are pending. The candidate
is isolated under experiments/jsfeat-replenishment and leaves canonical/app
tracking and the completed device-profile baseline unchanged.

Canonical tracking seeds at most80 FAST points, then retains only successful
forward/backward-flow points while tracked; it does not fill vacancies until a
failure triggers reseeding. This candidate calls the original tracker first.
After a successful tracked result only, it preserves every retained point in
original order and appends current FAST20 detections separated by at least8px
from survivors/new additions until80 future points. Original source/clock/gap,
minimum8, ratio.5, border12 and FB<=1px checks remain unchanged.

New detections are not current observations. Only later actual canonical flow
can expose them through the unchanged identity adapter, which preserves exact
pixel lineage and allocates new monotone IDs. Unknown/seeded, repeated, empty,
clock rollback, source-context change and receipt gaps retain original failure
and retirement semantics. The original native support and sticky loss gates
remain unchanged; no candidate-specific recovery or metric promotion exists.

The fixed known regression is320×240 first1,201 original source-cadence camera
samples, plus empty/frozen controls of121 samples. The exact completed baseline
is device-profile run d657dcb9edf04755a6c0dadb1ca093f7 at f8d4ad2:
156/1,201 diagnostic support over7.750s then loss, not sustained tracking.
No baseline rerun or result-tuned alternatives are planned. Reuse the identical
actual compiled Basalt wrapper; there is no compilation/backend modification.

The reviewed streaming producer sends one decoded/transformed gray8 frame and
waits for software ingestion/persistence ACK before decoding the next frame.
Raw source-ns remains exact independently of synthetic replay-ms and actual
backend consumed-IMU watermark. Known dataset K/extrinsics/author-corrected IMU
remain dataset calibration, with no native phone/acquisition qualification.

Authored controls cover preserved seeding/survivors, spacing/cap, delayed new
observations, continued IDs/no recycling, empty/repeated abstention, source and
clock resets/gaps, actual121-frame ACK transport and fail-closed lifecycle/
resource receipts. The sparse authored fixture manually restricts its first
seed to16 points to exercise vacancies; later LK and identity assignment are
actual source algorithms. It does not stand in for public-data performance.

Before public processing, freeze the one policy and exact sources/tools/binary,
obtain independent pre-data review and parent CPU handoff. All three candidate
processes must exit before the unchanged independent scorer opens truth. Use
first-emitted valid origin, past-only<=20ms association, no trajectory/scale/
endpoint fit or reanchor. Preserve every failed/missing/invalid/unsupported
output, with native-qualified positions always0. Frontends share120s; native
selftest plus all candidates share120s;4s cleanup is reserved inside command
budgets; new disk<=128MiB/file<=32MiB. Raw images/coordinates/features/poses/
reference rows/binaries/logs stay external. No application or phone release.
