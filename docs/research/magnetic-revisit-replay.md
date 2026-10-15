# Online magnetic candidates, radio corroboration and clock qualification

October 15, 2026. This adds an actual causal candidate detector and executed
public-data comparison to the earlier source investigations. The result does
**not** qualify automatic recalibration or reliable indoor position.

## Implemented experiment

`experiments/magnetic-revisit/detector.py` learns informative magnitude windows
as observations arrive. Its input has source identity, calibration/frame/clock
provenance and original timestamps; it accepts no coordinates or floor labels.
Only eligible earlier windows can match. Weak variation, gaps, invalid samples,
changed provenance and multiple prior matching episodes remain explicit.
History is bounded to 1,024 informative windows, and eviction can miss returns.
Candidates reference earlier observations; there is no pose-correction API.

Parameters were fixed before the real scoring: 0.5 s downsampling, 16 samples,
four-sample stride, 1.5 s maximum gap, whole-window separation of 30 s, RMSE
at most 1.5 µT, standard deviation at least 1 µT and span at least 3 µT.
The score is a monotonic distance display, not a probability. Pure vector
rotation preserves magnitude; real calibration errors/height/handling need not.
There is no speed, reverse-approach or time-warp invariance.

The replay adapter independently adds optional Wi-Fi corroboration: strongest
12 observations at least -85 dBm during the preceding five receipt seconds,
with Jaccard overlap at least 0.5. It needs no AP position or survey, but shared
AP coverage does not prove a shared room/floor. Missing or evicted context is
not corroboration. This reads public Android observations; it does not add a
Wi-Fi API to Expo Go/iOS. Nothing is uploaded or connected to a building network.

## Real inputs and temporal isolation

The organizer IPIN 2025 Track 3 CC BY 4.0 archive was checksummed against
`e2d7c6101e9565d857abf228d52c93f4`. Trials03/04 contain 576,036/546,212 total
observations and 86,988/87,660 calibrated magnetic observations. Source raw-log
SHA-256 values are in the committed result files. Raw records and identifiers
stay outside Git. Attribution: Joaquín Torres-Sospedra et al.,
[organizer dataset](https://zenodo.org/records/17087349),
DOI `10.5281/zenodo.17087349`; transformations are causal windows, heuristic
candidate/radio gates and separately disclosed offline reference comparisons.

The detector processes observations in recorded app-receipt order. References
are used only after candidate generation. No training fingerprint map, future
landmark, floor label or reference coordinate enters the detector. Public logs
include their original preparation/calibration period; this experiment does
not qualify the product's minimum entrance setup or a new building.

The first experiment used receipt timestamps for features. Inspection found
271 pairs of increasing native magnetic timestamps sharing an app receipt
timestamp in trial04. Strict ordering broke windows at those ties. An explicit
**native-time ablation**, introduced after that diagnosis, keeps feature
windows on the magnetic acquisition clock. The same endpoint observation
identifies its receipt timestamp for radio context/scoring. No numeric epoch
equality, clock-offset fit, cross-sensor synchronization or latency is claimed.
Source calibration-epoch stability remains unverified because it is unreported.

## Executed online output

| Feature clock / recording | Emitted windows | Provisional candidates | Radio retained | Ambiguous windows | Invalid timestamp resets |
| --- | ---: | ---: | ---: | ---: | ---: |
| Receipt / 03 | 861 | 99 | 11 | 148 | 0 |
| Receipt / 04 | 341 | 15 | 0 | 4 | 271 |
| Native / 03 | 867 | 106 | 14 | 141 | 0 |
| Native / 04 | 873 | 85 | 3 | 95 | 0 |

The native ablation removes receipt-quantization resets and changes segmentation;
the larger candidate count is **not an accuracy gain**. Both modes had zero
causal overlap violations, missing endpoint metadata or radio-context evictions.
All radio observations were available before the corresponding receipt event.

**None of the emitted online candidate pairs has independent sparse labels
within one second of both endpoints.** All are unscorable under the declared
rule. A zero error rate, useful candidate recall or correct relocation cannot
be inferred. Radio rejected 103/114 receipt-mode candidates and 174/191
native-mode candidates, but rejection counts alone say nothing about benefit.

## Exploratory labelled-window feature audit

To inspect feature failures without inventing dense truth, a second, explicitly
offline diagnostic selects the nearest already-emitted window within one second
of each reference. It compares all eligible earlier selected windows with the
same frozen thresholds. Same-floor endpoint distance <=3 m is spatially
compatible; different floors or distance >=8 m conflict; remaining pairs are
indeterminate/unknown. Selection and outcomes never feed back to the detector.

| Native-clock diagnostic | Recording 03 | Recording 04 |
| --- | ---: | ---: |
| Reference endpoints with nearby emitted window | 51 | 51 |
| Eligible past window pairs | 1,231 | 1,231 |
| Spatially compatible pairs passing magnetics | 1 | 0 |
| Spatially compatible pairs rejected/abstained | 8 | 9 |
| Conflicting pairs passing magnetics | 1 | 2 |
| Compatible magnetic passes then rejected by radio | 1 | 0 |
| Conflicting magnetic passes then rejected by radio | 1 | 2 |

Wi-Fi rejects the three conflicting passes, but also the single compatible
pass. The current fixed feature/gate combination therefore provides no evidence
for safely applying these matches as corrections. A regression also preserves
two different informative places with identical magnetic and Wi-Fi signatures;
both gates pass while held-out positions conflict.

These pairs share windows and the recordings share a competition environment.
They are correlated feature diagnostics, not independent trials or reproduction
of the online index/enrollment/ambiguity decisions. Compatible endpoints do not
prove identical paths or uniquely identify a place. No detector accuracy,
continuous tracking accuracy or calibrated confidence is reported.

## Reproduction and verification

Executed source commit: `c8dc050` (later changes to this report/README/results
do not change the evaluated Python implementation). Python 3.12.14, standard
library only. No package installation, paid service or new phone walk.

```sh
python scripts/run-indoor-checks.py --ipin /absolute/path/to/verified.zip --output /tmp/walkthu-revisit-checks
```

This executed 165 focused checks, 12 carry and six axis fixtures, 500 existing
synthetic fusion runs, the public pressure baseline and both magnetic feature
clock variants. All suites passed. New magnetic/audit/scoring and carry code
contributes 87 checks. No app UI, native collector or deployment changed; full
app verification was not rerun in the isolated checkout without JS dependencies.
Previously documented unrelated PostgreSQL failures remain unresolved.

Derived artifacts in `experiments/magnetic-revisit`:

- `results-receipt.json`: actual receipt-mode output and exploratory audit.
- `results-native.json`: actual native-mode output and exploratory audit.
- `validation.json`: tested source, environment, suite status and evidence limits.

## Decision and next executable work

Keep magnetic/radio output provisional. The causal data path and failure checks
are useful; automatic location corrections are not justified by this run.
Evaluate a predeclared reversal/speed-tolerant sequence candidate with enrollment
and verification visits separated, preserving the false-match and sparse-label
limits. Add an explicit start-at-entrance ablation without the benchmark's
preparation interval before claiming minimal-setup behavior.

The parallel [carry qualification](carry-heading-qualification.md) adds a causal
PCA axis candidate with two antipodal hypotheses. Next qualify actual IPIN
attitude/acceleration gravity, axes and clocks, then replay **axis-only** output;
do not substitute raw device XYZ or use reference direction to resolve sign.
Native adapters, room-level position, multi-floor robustness, new-building
performance and production page-link integration remain separate work.
