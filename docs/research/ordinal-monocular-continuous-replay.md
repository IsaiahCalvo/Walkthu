# Same-start continuous frontend and geometry qualification

The subsequent actual geometry replay now creates a real internal seed at198
from anchor193, with38 landmarks. It emits **zero poses**: read199 has zero
published frontend features, so the first actual PnP call fails with zero old-map
matches and tracking becomes sticky lost. More pixel support enabled a seed but
has not delivered a usable trajectory. Details and remaining work follow the
separately qualified frontend result below.

The optional local continuous frontend has now processed the original public
FIRST201 camera0 images, a fresh FIRST101 prefix, empty1 and frozen2 controls:
**305 inputs consumed**, all pixels and source-header fields exactly match the
sealed original905 except the independently declared processing identity.
This experiment changes future feature replenishment only. No image offset,
threshold, calibration, coordinate convention, source clock, initial80-point
seed, canonical adapter or numerical estimator was changed.

The candidate emits more current features but **does not repair consistency
loss**. Nominal states are192 tracked,5 seeded,4 unknown, the same counts as the
canonical FIRST201 run. First consistency loss remains158. At199,60 previous
points yield58 forward-accepted but only27 bidirectionally consistent tracks:
27/60=.45 fails the unchanged.5 gate. The adapter emits no observations and
retires56 current IDs. At200 it reseeds71 points, emitting no current features.
The original199 result was18/39=.461538; the candidate's larger retained count
is not qualified continuity or a recovered position.

The first actual feature-output divergence is read2. Across nominal201,
118 detections were added only for future flow; actual later flow produced
294 newly minted and11,106 continued pixel observations. All192 tracked frames
have at least24 pixel features. These are pixel-support counts, not independent
landmark rank, parallax, correct associations, map maturity or pose availability.
A fresh101-run reproduces the nominal prefix's full DTO, diagnostic and future
pool records after only the independently held owner labels are normalized.
Empty and frozen inputs produce zero current observations or minted IDs.

## Evidence and limits

Source chain49ec82b7/beba5690/784ceb80/6c4d3209 prepared the new isolated
namespace. All554 original canonical201 dependency/tool/input pins were checked
against their original bytes, realpaths and SHA256, then included in a new574-pin
plan. Its actual runtime SHA256 is
`16a6adde191ba165bcf40cf9acb4a3bca267f44184b7cde08750d8b0acefc6e1`.
Software processing identity SHA256 is
`c4a81ba582a3647cf30818729bb0eb3cbdb088ce4607724d8a6eb2f5a9d043aa`.
Superseded preparation plans remain immutable and explicitly UNRUN.

Eight pure source/comparison controls actually passed before image execution,
including rejection of foreign owner and processing labels, preservation of
pixel/ID/clock/K differences and exact producer inverse. Full external Bash
elapsed.97s/tool0. These complement the previously executed seven authored
FAST/LK/adapter controls for the continuous class.

The actual image replay exited0; full Bash `time -p` elapsed20.46s at.01s display
precision, outer observer20.505395481s. Whole/work limits90/75s, CPU3,
combined512MiB owned-RSS allowance,4GiB other-work growth reservation,
strict15GiB shared ceiling plus1GiB floor,512MiB temporary and128MiB workspace
floors, and16MiB total output remained in force. Observed combined peak
260,042,752B includes the observer, Bash, timeout, Python controller, Node and
producer; sampled maximum gap.348959s means this is not continuous monitoring.
Source pre/post/final checks held. All9 known PID epochs, including captured
Bash8227/start116393, were absent at the postcheck; owned process group absent.
OOM/oom_kill/oom_group_kill deltas all0.

Safe summary, actual receipt, outer timing, postcheck and external-artifact
inventory are committed in `experiments/ordinal-monocular-continuous-replay/results/actual305-v1`.
Receipt SHA256:
`3e1bde6e923cfc2c25d82fb917f1993087d7bc4b2380072353baef68a418a5f7`.
Summary SHA256:
`1be17773da4a572d78c673b4863a997c27e4ae06f627683141744612bcdb56eb`.
Raw feature coordinates, source headers and journals remain external, unchanged
and checksummed. Nothing from the prior905/diagnostic201 result was overwritten
or deleted. No customer data, new owner walk, paid service or AI was used.

This executed PNG decode/remap, actual FAST/LK, continuous frontend, unchanged
adapter/local port and observational diagnostic decorator. **Geometry, bootstrap,
PnP, metric position, walking direction, phone performance and accuracy were not
executed or established.** App defaults, stable lab/QR and production remain
unchanged; app integration and its full gate belong to their owning lanes.

## Actual geometry replay

The unchanged actual streaming bootstrap/PnP/map owner consumed the sealed
frontend journals. No PNG was decoded again and no solver/model/gate changed.
The new binding has an exact inverse to the original long601 binding except
its module location, exported name and explicit owner label. Nine authored
binding/clock/model/ID-resurrection controls actually passed, tool0/full Bash.73s.
All14 local numerical source bodies exactly match the original actual905 backend.

Runtime geometry plan SHA256:
`aafed2df593eaa99b102b40103d844dbe2533a60226b0c51a2ff60223ca0b187`;
604 pins held pre/post/final. Actual tool exited0, Bash `time -p`7.15s at.01s
precision, outer observer7.190226597s. CPU3,120s whole/100s work,
768MiB combined owned-RSS allowance,4GiB other-work growth reservation,
strict15GiB shared ceiling plus1GiB floor,512MiB temporary/128MiB workspace
floors and24MiB output cap were retained. Sampled combined peak119,812,096B,
maximum gap.226025s; no continuous-memory attestation. OOM3 deltas0; all5 known
PID epochs, Bash11190/start141008 and owned process group were absent.

Nominal201 results:198 waiting,1 provisional seed at198(anchor193),2 sticky
lost outputs at199–200. The seed holds38 landmarks. At199 the frontend's
unknown result publishes0 features, so the single PnP call fails
`pnp-insufficient-map-matches` with0 mapped matches; successfulPnP=0 and poses=0.
The fresh101 prefix reproduces the full normalized causal input/output exactly,
all101 waiting. Empty/frozen produce0 seeds/PnP/poses.

Every305 journal row is delivered to the binding and tracker. The binding accepts
all305 and the tracker receives305 calls, but accepts304 current requests:
nominal read200 occurs after sticky loss and is refused as a new current request,
while the other cases accept all their requests. The driver does not abort or
skip that final row. This distinction is retained in the derived counts.

Safe results, postcheck and external inventory are committed under
`results/geometry305-v1`; raw geometry/pose/feature matrices remain external.
Receipt SHA256:
`6f53f774c388e7cea7e1bd941866654f6c4f2c6c8c2a5199814a92f335fbc914`.
Summary SHA256:
`1b14b720d884be4d5fc0733095aaac4ff5fe795b9785d5798fe6549e4b37053e`.
No metric scale, up direction, walking heading, phone runtime or accuracy is
established. App defaults/lab/QR remain unchanged. This qualification is still
short of product delivery.

## Next executable task

The concrete next comparison is independent old-map image recovery at199,
using the real internal198 seed from anchor193 and original199 pixels, with
unchanged geometric PnP gates and private provenance. Keep original loss and
all raw journal seals. A separately declared partial-flow investigation may
study the27 per-track-consistent correspondences that the frontend's.5 ratio
withheld, but this result does not authorize promoting them or loosening a gate.
Require successful future PnP, causality, empty/frozen refusal and exact prefix
checks before claiming recovered tracking. Do not choose a favourable image
start or request another owner walk.
