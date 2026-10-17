# Exact frontend loss at first old-map pose

Actual FIRST201 frontend-only replay starts at the same source image0 and ends
at200. All201 local feature DTOs exactly equal the sealed601 nominal prefix;
all201 pixel headers equal it except the explicit count-derived producer hash.
No geometry, PnP, GT, favourable offset or threshold changes ran. The old canonical
tracker, observation adapter and local port are unchanged.

Read199 fails `insufficient-consistent-tracks`: all39 previous points pass the
forward LK status, but only18 survive the existing complete consistency gate
(forward/backward status, border, finite point and error<=1px). The retained ratio
18/39=.461538 is below the unchanged.5 minimum. At198 the frontend retained39/40;
at199 the adapter retires39 identities and emits zero observations. At200 a fresh
71-point pool is seeded, with zero observations until later valid correspondence.
This explains the sealed tracker’s first independent old-map PnP rejection with
zero current matches after the38-landmark seed at198. It is not a map-pruning bug.
The tap does not separate backward-status, image-border and round-trip-error
subcounts, so attributing those21 rejections to any one check remains UNKNOWN.

Across201 reads the actual raw frontend emits192 tracked,5 seeded and4 unknown
results. All4 unknown results report this consistency gate. Their ordinals and
bounded quality/reset/lineage counts are saved with the safe selected-read proof.
The decorator observes the genuine `FeatureObservationAdapter.accept` result,
returns that identical object, and exposes no coordinates or new tracking authority.
Its snapshots are detached, frozen primitive/count records. Unreadable diagnostic
fields remain unknown; original adapter throws retain exact error identity; sink
failure cannot change the adapter return. Eight authored controls actually pass.

The producer’s only difference from the original601 source is its fixed case
count: nominal201. A full inverse check is in `freeze.py`. Original905 sources,
raw journals and proofs remain untouched. The201 image/calibration/CSV/tool/
Python extension and module metadata/source closure has554 pinned paths; all
pre/post/final guards hold. OS/stdlib/DSO transitive closure is not claimed complete.

Actual tool0, full reserved Bash11.56s, Python entry-to-final observation11.477845s.
Sampled supervisor+child group RSS peaks at240,357,376B within512MiB; sample gap
max.220512s. This is best-effort observation, not a continuous peak bound during
source hashing. Known Node/Python group epochs and the supervisor epoch are
absent after execution; all three OOM counter deltas are zero. Original outer
shell PID/start identity was not captured and remains UNKNOWN. All external
outputs are preserved under the path in the committed proof inventory.

This is a diagnosis, not a qualified tracking recovery or phone result. The next
implementation experiment should run the separately versioned continuous feature
pool on these same images and compare identity/quality counts, followed by causal
old-map PnP qualification. Replenishing newly validated tracks may reduce pool
attrition but does not itself prove persistence through the39→18 consistency loss.
Do not lower the ratio gate, carry identities through unknown input, or silently
reuse/reseed the lost map to manufacture continuity. Keep the original905 negative
result and this exact canonical prefix available as comparison baselines.
