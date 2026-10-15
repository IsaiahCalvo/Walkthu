# Start tracking at the first disclosed fix

Removing the public recordings' first 61.5 seconds does not prevent the magnetic
candidate detector from running with fresh state. It still produces provisional
matches after learning during the retained walk. **The matches remain unscorable
with the available sparse endpoint labels; this establishes no positioning or
revisit accuracy.** The separate offline feature diagnostic continues to show
missed spatially compatible pairs and potentially misleading signatures.

## Reproduction and input identity

Base revision: `6e1229a8d1aa5b5a3ef9d6cc1169dbc43e45f921`.
No dependency installs, external services, phone walks or changes to detector,
public runner, scoring thresholds, native adapters or phone publication.

```sh
python -m unittest discover -s experiments/magnetic-revisit -p test_start_at_fix.py -v
python experiments/magnetic-revisit/start_at_fix.py \
  --ipin /workspace/scratch/ipin2025-track3/verified-full.zip \
  --output /tmp/walkthu-entrance-native.json
```

The original public IPIN 2025 Track 3 archive remains outside Git. Its organizer
MD5 is verified before replay: `e2d7c6101e9565d857abf228d52c93f4`.
The two sensor members are `IPIN2025_T3_ScoringTrial03.txt` and
`IPIN2025_T3_ScoringTrial04sorted.txt`; their separate held-out labels are
`GT_IPIN2025_T3_ScoringTrial03.csv` and `GT_IPIN2025_T3_ScoringTrial04.csv`.
Individual sensor/reference SHA256 values and the exact source-file fingerprints
are stored with the derived counts in
`experiments/magnetic-revisit/results-entrance-native.json`.
That result file SHA256 is
`a0b35d782933e72af0a52aee38747fa14c4e24e6ec96aaede898341b7a77d745`.
It contains no raw magnetic vectors, radio identifiers, coordinates or traces.

Both full-log baselines and both cutoffs were actually replayed. The independently
rerun full-log diagnostics, emitted-pair endpoint scores and exploratory pair
audits exactly reproduced the existing native results at
`/tmp/walkthu-revisit-final-integrated/magnetic-native-revisit.json`.
The 10 new tests pass; all 65 magnetic experiment tests also pass.
This worktree has no application dependencies installed; the Python experiment
checks are not a claim of full `npm run verify` success.

## Disclosure boundary

The first reference's **time only** stands in for the user pressing “I am here”.
Its position/floor and all later reference labels never enter candidate
generation. `run_native` accepts observations, a device identifier and this
optional time; the scorer is invoked only after generation completes.

Every observation received before that time is withheld, including Wi-Fi and
other unused sensor types. Each run constructs a new detector, enrollment
history and trailing-radio state. No baseline state is reused. Samples at the
exact cutoff are included. Observation receipt order and original native
magnetic epochs are preserved; no clock fitting, native-time sorting or epoch
equality assumption is introduced. Native timestamps drive features; emitted
window endpoint receipt times remain joined by event identity for radio/scoring.

The source OS/hardware may already have calibrated the magnetometer. This
ablation cannot recreate cold sensor startup or remove hidden source-device
calibration. Receipt-after-fix observations may have been measured before the
fix if buffered; the two clock domains do not establish otherwise. Also, the
first reference is not proven to be a literal entrance or actual start of
walking. These are start-at-disclosed-fix tests on existing logs.

## Online results with unchanged native-clock parameters

| Trial/mode | Observations withheld | Magnetic withheld | Wi-Fi withheld | First window after start | Candidates | Radio pass | Ambiguous windows |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 03 full log | 0 | 0 | 0 | 7.467 s | 106 | 14 | 141 |
| 03 first fix | 20,143 | 3,068 | 363 | 7.532 s | 97 | 9 | 147 |
| 04 full log | 0 | 0 | 0 | 7.496 s | 85 | 3 | 95 |
| 04 first fix | 21,978 | 3,076 | 1,265 | 7.513 s | 70 | 2 | 73 |

Both cutoffs remove 61.5 seconds. Their retained observation counts are 555,893
and 524,234. Both use 16 new samples for the initial window; no pre-fix sample
fills warmup. There are no invalid native-time resets, missing endpoint metadata,
radio-context evictions or causal window-overlap violations in these runs.
Trial 04 still has 265 retained duplicate receipt stamps with advancing native
magnetic time; these are not treated as native-time duplicates.

All 106/97/85/70 online candidate pairs have at least one endpoint without an
independent reference within ±1 second. Thus **zero are scored** in every mode.
Unknown outcomes remain unknown, including the radio-passing subset.
Fewer candidates or more abstentions do not establish fewer errors.

Restarting at the first fix resets both history **and sampling/window phase**.
Consequently, the modes compare different feature windows. A change in candidate
counts cannot be attributed solely to removing enrollment from the preparation
interval. No detector threshold was tuned after examining either mode.

## Separate exploratory sparse-reference pair audit

This audit runs after features are fixed. It selects emitted endpoints within
±1 second of labels, then examines eligible prior pairs with at least 30-second
whole-window separation. It does not reproduce online ambiguity/index decisions,
and its correlated truth-selected pairs are not online candidate recall.

| Trial/mode | Selected endpoints | Eligible pairs | Compatible magnetic pass / reject | Conflicting magnetic pass | Indeterminate magnetic pass |
| --- | ---: | ---: | ---: | ---: | ---: |
| 03 full log | 51 | 1,231 | 1 / 8 | 1 | 1 |
| 03 first fix | 49 | 1,134 | 0 / 7 | 1 | 1 |
| 04 full log | 51 | 1,231 | 0 / 9 | 2 | 0 |
| 04 first fix | 50 | 1,181 | 0 / 9 | 0 | 0 |

For trial 03 cutoff, radio rejects both the conflicting and indeterminate
magnetic-passing pairs. Trial 04 cutoff has no magnetic-passing audited pair.
The full-log trial 03 radio gate also rejects its one compatible magnetic pass;
radio agreement/rejection is not a guarantee of place identity. Low-information
abstentions and complete outcome denominators remain in the result JSON.
Different window phases change selection and pair counts; these numbers do not
measure an accuracy improvement from removing preparation.

## Next executable step

Keep this no-prehistory mode as a separate baseline when evaluating a
predeclared speed/reversal-tolerant sequence candidate. Preserve its warmup,
unscorable online pairs, phase differences and same-building limitations.
Use permitted denser independent revisit truth to qualify actual candidate
false matches before any pose correction; do not tune on this exploratory
reference-selected pair audit and call it independent validation.
