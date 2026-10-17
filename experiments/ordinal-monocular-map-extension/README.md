# Pending landmark geometry

Fourteen authored controls passed on the exact source, Node22, Bash3.32s;
the narrower prelaunch-through-wait/cleanup interval is1.439188s. Source/tool
hashes held, sampled OOM counters remained0 and the owned group was absent.
See results/authored14-v1. This is pure geometry qualification only.

This pure utility triangulates at most80 candidate
landmarks between two already known camera poses in one existing map gauge. It
does not accept a caller's verified flag, issue poses, create a map, reset a lost
tracker, identify a physical floor or infer metres, up or walking direction.

Both pose rotations must be proper orthonormal matrices. Candidate rays need
baseline/parallax, positive depth and reprojection support in both views. Every
input is counted, including rejected candidates. Malformed input fails the
whole call; there is no partial result. Memory and work are bounded by80 pairs.
Distinct IDs cannot duplicate either view's pixel as independent evidence.
Nonfinite bearing arithmetic fails without a physical behind-camera verdict.

A future internal tracker must join exact owned source/frame/feature IDs and
independently accepted past/current poses before calling this utility. Returned
points are **pending**. A later independently accepted pose must verify a third
observation before any point can enter the map, and that point must not help
authorize either its birth pose or its verification pose. Map insertion,
pruning, feature-lineage admission, map budget, third-view verification and
tracking integration are not implemented by this utility. The old fixed-map
tracker and original chronological public replay stay unchanged.

Original MIT code; the strict plain-data helpers are imported from the existing
MIT ordinal contract. No vendor SDK or external service is used.

Controls cover analytic depth, both cameras rotated by an out-of-plane gauge
change, translation/scale, no baseline, near-parallel rays, cheirality,
reprojection outliers, complete mixed denominators, malformed/accessor data,
proper rotations, owned/frozen output, empty/exact80 cohorts, overflow and
duplicate pixels. Independent source review checked the frame algebra before
the added controls. No dataset, image, third-view or tracking execution occurred.
