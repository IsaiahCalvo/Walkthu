# Executed causal fusion checks and ablations

October 15, 2026. This is **executed synthetic falsification work**, plus aggregate quality measurements from one real phone recording. It is not a phone-localization accuracy benchmark and does not replace the independent public-dataset replay lane.

## What actually ran

Python 3.12 standard library. No package install, paid SDK, MATLAB, cloud inference, proprietary dataset or new phone walk. Code lives in `experiments/fusion-evaluation/`.

- **39 automated checks passed** with `python -m unittest discover -s experiments/fusion-evaluation -v`.
- **100 seeded simulations for each of five ablations** ran with `python experiments/fusion-evaluation/run_experiments.py`.
- The same generator ran with the optional private-phone input and emitted aggregate stream counts/rates/gaps only in `results.json`. No raw trace, private coordinates or attachment paths were committed.
- All variants reuse identical generated gyro, step and pressure noise per seed. A test verifies this, preventing a different random-number draw sequence from masquerading as an ablation improvement.

This implements a deliberately small causal estimator to exercise observation semantics and demonstrate failures. It is not a port of a published state-of-the-art method. Passing tests establish these specified cases, not general reliability.

## Specified behavior checked

| Scenario | Executed result |
| --- | --- |
| Known initial map heading and ten known 1m steps | Ends at the specified 10m point |
| Starting position supplied but no map heading | Records unprojected travel; invents no XY direction |
| Exact quarter-turn gyro increment with known travel/device alignment | Subsequent step follows the new direction |
| User edits an earlier-floor page | Editor page changes; physical XY/floor/heading/uncertainty do not |
| Asset pin placed across room/on another floor | No current-position or current-floor update |
| Directional page link | Stores relationship; changes no metric position or heading |
| Pause then steps | No positional propagation while paused |
| Resume after pause | Explicitly increases uncertainty and records need for confirmation |
| Future fix appended to input | Does not rewrite prefix outputs; no hindsight used as real-time success |
| Synthetic stair ascent with stable 3m elevation change | Estimates one relative floor after persistence, without promoting it to user-confirmed floor |
| Synthetic elevator ascent with no step events | Estimates three relative floors from pressure, using explicit initial floor and assumed 3m spacing |
| Pressure changes without a floor anchor | Reports relative height, no ordinal floor number |
| Short pressure spike/stale pressure | Spike persistence gate holds; stale observation excluded |
| New floor confirmation after 100s pressure dropout | Old pressure does not bind to the new floor; subsequent readings cannot manufacture a floor-six estimate |
| Missing pressure/acquisition age | Later reading never inherits an old floor fix; unknown acquisition freshness is not assumed zero |
| Recent receipt but stale acquisition at a floor fix | No pressure/floor binding; checks both clocks |
| New explicit fix with fresh pressure / exact 3s bound | Restores a valid pressure/floor reference under the explicit freshness policy |
| Capture dropout | Uncertainty grows; missing movement is not invented |
| Lone magnetic match, unknown/future anchor, wrong-floor match or spatially impossible match | Rejected in the respective specified cases |
| 999m synthetic radio outlier | Rejected by ordinary sensor-observation gate |
| Explicit current-location confirmation 999m away | Accepted as deliberate human relocation, with stated precision; no ordinary radio gate veto |
| Nonfinite/backward common-clock time and invalid measurements | Checked invalid cases fail visibly |

The proposed event interface is `Event(t, kind, values, source, native_time=None, received_time=None)`. Acquisition and receipt clock normalization belong in an adapter. Physical tracking state and document state are separate. Revisit events reference an existing past anchor ID; future anchors are unavailable. True synthetic route coordinates live in the evaluator, reaching the estimator only through deliberately generated, labeled user/radio observations. There is no route-error feedback to estimator tuning.

## Actual ablation output — synthetic only

Generated scenario: an **80m square**, 1m known/calibrated steps, known initial map heading, injected gyro bias 0.003 rad/s plus Gaussian noise, and small step/pressure noise. Optional user confirmations occur at 30s and 60s. Optional radio input is an already-registered noisy XY estimate every 10s, including one gross 999m outlier. Optional revisit supplies high magnetic and radio match scores at the final return, referencing the initial anchor. Those scores are **injected**, not recognized from magnetic/RSSI readings.

Numbers below are mean results over seeds 0–99; lower error is better **within this synthetic fixture only**.

| Inputs | Route RMSE, m | Endpoint error, m | Injected 999m radio outliers rejected | Plausible radio inputs also rejected |
| --- | ---: | ---: | ---: | ---: |
| Gyro + supplied steps | 1.864 | 3.310 | N/A | N/A |
| + two user position confirmations | 1.635 | 4.276 | N/A | N/A |
| + registered radio positions | 1.736 | 2.963 | 100/100 | 46 |
| + final candidate revisit | 1.856 | 2.940 | N/A | N/A |
| All injected cues | 1.588 | 3.881 | 100/100 | 72 |

**More cues did not improve every result.** The all-cue variant improves average route error but has worse endpoint error than the unaided fixture. A position confirmation does not estimate or remove gyro heading bias. When a square happens to partially cancel its heading error, resetting intermediate positions can remove that accidental cancellation. This is useful negative evidence against promising that periodic fixes alone solve heading drift.

**The outlier gate is imperfect.** It rejects all injected gross outliers here, but rejects plausible observations too. The scalar uncertainty model omits correlated heading/bias/position errors and is not statistically calibrated. A real implementation needs joint state/covariance consistency or multiple hypotheses; thresholds should not simply be copied from this toy model.

## Failure examples intentionally preserved

These tests pass because they reproduce an expected limitation, not because tracking succeeds:

1. **Phone rotation is not person rotation.** Treating a 90° device yaw as a walking-direction turn changes the endpoint by **7.071m for a 5m travel fixture**. Ordinary device rotation while annotating must be handled explicitly by a carry/walking-direction model. This engine assumes gyro yaw aligns to travel; the test exposes the assumption rather than claiming to solve it.
2. **Two wrong high match scores can pass simple fusion gates.** A nearby false magnetic/radio revisit moves the estimate incorrectly. Corroboration is not proof, and radio/magnetic sources may be correlated. A robust model needs competing match hypotheses, delayed validation and rollback/outlier handling. This implementation's covariance-intersection weighting only helps under consistent constituent uncertainty; its toy uncertainties do not establish consistency.
3. **Pressure-only vertical ambiguity remains.** Actual ascent and environmental pressure change can produce identical observations. A persistent pressure shift can therefore produce a wrong relative-floor estimate. The model keeps the separately confirmed floor unchanged; this does not solve weather/HVAC effects or unknown floor heights.

Other explicit limitations: step detection/length estimation is supplied rather than implemented; no magnetometer sequence recognizer or radio fingerprint mapper exists here; no wall extraction or metric page stitching; fixed 3m floor spacing; scalar variance; no repeated-factor provenance graph; no raw-gyro calibration; no mature background capture; no proof of tablet/Surface generalization. The optional radio XY signal assumes spatial registration not available from a bare Wi-Fi scan.

## Pressure anchor correction after review

The initial implementation could bind a new floor confirmation to arbitrarily old cached pressure. Reproduced failure: pressure at floor zero at t=0, no samples for 100s, confirmation on floor three at t=100, then pressure corresponding to 9m elevation at t=101/104. Reusing the old sample incorrectly treated that old elevation difference as three additional floors.

The corrected policy records receipt time and acquisition time `t-age_s`, and binds a floor confirmation only when **both** ages are within three seconds. Here `t` is explicitly the normalized causal receipt clock; adapters must calculate `age_s` from a verified clock relationship. A native timestamp alone is not assumed comparable. Missing/unknown acquisition age is excluded from floor fusion, and negative/nonfinite age is rejected. The fixtures explicitly declare synchronous `age_s=0` rather than relying on an implicit default.

Without a fresh sample at confirmation, pressure-derived ordinal floor remains unknown when new pressure arrives. The separately confirmed floor is preserved. A later first pressure sample may start a relative-height baseline but cannot silently attach itself to the old floor confirmation; another explicit confirmation with fresh pressure is required. New regressions cover stale cached samples, absent pressure, fresh re-confirmation, acquisition-stale/receipt-recent samples, the exact three-second boundary, missing age, and invalid ages. The five 100-seed ablations were rerun and their numerical output is unchanged.

## Real phone trace: stream quality only

The optional aggregate pass independently reproduced the first capture's **80.310s**, zero reported dropped events, four 1,613-sample streams at approximately **20.08Hz**, 74 pressure readings at **0.932Hz**, and two uncalibrated-magnetic readings about **50 seconds apart**. This is an instrumentation issue to investigate, not a magnetic-positioning outcome.

No surveyed route/room/floor reference is present. These data were not converted into invented location ground truth. No metric accuracy, floor accuracy, magnetic revisit success or background continuity is claimed. The private attachment remains outside version control; output contains counts/rates/gaps only.

## Next useful run

Use the independent public-data replay adapter with its withheld reference trajectory, exposing only available causal sensor events and documented initialization. Compare a camera-free motion baseline and uncertainty model before adding accepted magnetic/radio candidate factors. Specifically report heading/carry assumptions, gross outlier rejection **and false rejection**, inferred versus confirmed floor, live versus retrospectively smoothed path, and error/correction burden across no-loop and repeated routes. The real dataset lane owns ingestion, reference separation and metric evaluation; these tests provide semantic and failure-case checks for its future estimator plugins.

Primary inputs for this report are the executed source/tests and generated `results.json` in this branch. Related algorithm reading and licensing boundaries are in the separately published `indoor-online-magnetic-slam.md` research report; no published benchmark numbers were substituted for results of these runs.
