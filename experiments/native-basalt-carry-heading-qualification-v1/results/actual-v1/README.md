Actual frozen abe6 experiment passed, Bash20.94s/180, actual tool0, publisher0, final owned[] and source held/OOM delta0. No estimator was rerun. All601 sealed raw/AND source queries were admitted; causal fixes33/173 were selected and sealed before accessing exactly two XY reference positions. Predictions were sealed before future XY reference scoring; zero reference orientation fields, no future path fitting/reseed. The configured Basalt-world XY plane remains an explicit experiment assumption, physical-up/floor/phone/human heading unknown.

Both paths use the shipped two-position engine's SAME causal scale and actual VIO-map XY step distances; the shortcut instead integrates each step along current declared camera-optical heading with its offset fixed at the second fix. Both have428/601 estimates including the second anchor,173 unavailable pre-activation queries and427 future estimates. All427 future queries have provided XY brackets, and both forced anchors are excluded from error scoring. Five fixed prefix limits1/8/32/128/300 match for both maps (469 pure prefix outputs per path); no extra estimator queries.

| Future427-query XY error | Shipped VIO map | Camera-heading shortcut |
|---|---:|---:|
| RMSE, m |0.033620499|8.206342464|
| Median, m |0.024271641|7.699843193|
| p95, m |0.055564693|12.089872596|
| Maximum, m |0.067370994|12.515564407|

The raw declared camera-axis versus net rig-source-XY bearing discrepancy is known for567/601 queries and unknown for34; median1.452440rad/p95 2.969319rad. This is a source-axis diagnostic, not a human walking-heading measurement or calibrated phone accuracy. The shortcut result is an observed-cohort counterexample to treating orientation as travel direction, not population validation or a new app/default policy.

The provided reference reader has20ms maximum bracket; actual largest bracket8.333ms, no extrapolation/clock offset fit. The source-selection and prediction-completion hashes are retained in worker.json; raw bodies remain outside Git at external-inventory.json paths. Original position-only results, strict unknown-plane refusal, all old failures and existing production gates are unchanged. Authored18-control proof is separate in ../controls-v1.
