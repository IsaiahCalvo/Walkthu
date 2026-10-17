# V2: more conditional poses, insufficient map availability

The frozen post-only v2 comparison completed all610saved rows and4policies in a checked48.926758s, actual exit0, source held, OOM0, final owned processes empty. This is completed software-policy analysis, not a usable tracking qualification. No estimator, WASM, GT, app/default or input packet was changed.

| Nominal source | Original strict | Strict AND geometry | V1 | V2 | V2 waiting / lost | V2 interval | Max provider chord |
| --- | ---: | ---: | ---: | ---: | --- | --- | ---: |
| Author20Hz,201queries | 8 | 8 | 0 | 111 | 32 / 58 | 32–142 | 0.512819875m |
| Authored10Hz,201queries | 37 | 37 | 0 | 41 | 18 / 142 | 18–58 | 0.073275959m |

All four fixed tap schedules [0,50], [33,100], [33,150], [33,200] still yield zero map estimates for every policy. All old strict/strict-AND/v1 decision hashes match the previously sealed aggregate, including v1's zero candidates. Each source loss remains sticky; there is no automatic reentry or registration carry across a loss.

The unchanged causal readiness evaluator first taps at the first CURRENT eligible query, then at the first CURRENT eligible horizontal displacement of at least0.5m from that first pose. Under ideal authored similarity fixes,20Hz gets two taps at32and142 and exactly one estimated map query at142; eligibility is lost at143. The longest estimated run is one query. The10Hz interval has no second tap opportunity and no estimates. Prefixes have no estimates. This does not establish sustained usable tracking.

The wrong-second variant also produces that one estimate, preserving the known two-fix ambiguity. Missing-second, late-second and same-page-second variants all produce zero. These fixes are source-oracle authored software probes, never actual physical map fixes, GT-aligned accuracy, or a prediction of user timing. No map/pose/IMU vectors or trajectories are included in the evidence.

All2440policy decisions,808fresh-prefix policy comparisons,3232fixed-schedule engine prefix comparisons,24negative decisions,9664fixed-schedule engine queries and12080readiness engine queries completed. The five readiness variants across two rates and four policies produce40nominal/prefix pairs with4040exact prefix records and causal fix-prefix matches. All waiting/lost queries remain in these denominators.

Exact frozen plan8199fadd187d293d61666047f7df824ec4afd4d1a9fe3644697b6f3dae4942f0; source47b088b3. Aggregate SHA256 efd0af4b102c80cde81fc1446f93e39c9c166c326e37701fd9513cc9e4451392. Durable receipt, terminal, aggregate and executed plan are in experiments/basalt-accepted-budget-policy/v2/results/completed-replay. V1's two runtime failures, zero-candidate completed run and v2's initial reason-control failure remain retained. No app promotion follows this result.
