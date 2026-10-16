# Actual two-position-fix application replay

Committed method e33c857/freeze72d40006aedbbb9d1c6fd62cbb801f36910bb24d0ade450b81563a922709f928
completed in13.109463s post-write within120s; zero owned children remained.
Six authored controls passed before any real pose/reference read. Existing sealed
601-query original/JS rows passed source/input guards, as did the unchanged
actual shared engine/registration source. No estimator or image was rerun.

The engine received reference POSITIONS only as two explicit idealized user
confirmations at fixed indices33 and200 on a synthetic page. It received no
reference orientation, future reference positions or trajectory fit. These are
oracle manual-fix proxies, not measured owner taps or automatic initialization.
Receipt-clock replay is explicitly authored/unmapped; no source-to-phone clock
mapping or acquisition freshness was inferred. Configured gravity projection,
physical up, floor, carry and walking direction remain unqualified.

| Method / second-fix X offset | Estimated /601 | Post-second-fix scored | XY error RMSE | Unknown after second fix /400 |
|---|---:|---:|---:|---:|
| Original /0m |401|400|.029709m|0|
| Original /.25m |401|400|.124382m|0|
| Original /1m |0|0|unknown|400|
| JS /0m |0|0|unknown|400|
| JS /.25m |0|0|unknown|400|
| JS /1m |0|0|unknown|400|

The original starts map estimates at200 and continues through600. All earlier
200queries remain no-fix33 or awaiting-registration167; no route is repaired
retroactively. The zero-offset post-fix400-query maximum XY error is.060987m.
The1m case fails to register; it is not counted as accurate. The fixed page scale
and existing minimum separation gates were not retuned. JS is already lost at the
fixed second confirmation and stays awaiting-provider443/601; no confirmation
was moved to a more favorable time and no lost suffix was filled.

The .25m perturbation changes the inferred similarity scale from9.966433 to
8.327991px/provider-m. Two point fixes can confound map scale, yaw and tap error;
this is a concrete integration limitation, not a calibrated uncertainty interval.
Raw provider/image/source-clock rows, explicit fix coordinates, projections and
reference positions remain external. This public-rig development integration
neither establishes phone accuracy nor proves usable native240 tracking (which
has separate failed qualification). It exercises the actual application engine
rather than borrowing the earlier full-reference-orientation alignment.

Exact aggregate/receipt/terminal/control logs are in results/first. Tool identities
were inspected after this run and labeled as such; full installed dependency
closure and isolated product latency are not claimed. TUM VI: Schubert et al.,
IROS2018, CC BY4.0, https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset.
No raw data are redistributed. Next: independent audit, actual native metadata/
Worker integration and separated fix-quality/metric-scale evidence in the viewer.
