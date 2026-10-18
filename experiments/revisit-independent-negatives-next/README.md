# Independent magnetic-revisit negative universe: executable source admission

This new MIT parser/checker advances label/provenance admission. It does **not**
change or run the existing learned magnetic matcher, its18 historical tests,
thresholds, app/defaults or automatic correction. No model, paid service, survey,
customer input or new phone walk is used.

New free primary source: [UJIIndoorLoc-Mag](https://archive.ics.uci.edu/dataset/343/ujiindoorloc+mag),
DOI10.24432/C5D311, explicit dataset CC BY4.0. It has magnetics, acceleration,
orientation and Unix-ms sensor timestamps. Crucially, author labels are corridor
endpoints and sample-index ranges; “continuous samples” does not mean continuously
measured position. Dataset license/attribution is in [DATA-NOTICE.md](DATA-NOTICE.md).

ONE bounded author GET acquired1,455,359B SHA256
`f739144b10f5820d4623c3594030144a6189c7c1243606dcd42311f92b276cc4`.
ZIP directory302 entries/4,493,282 declared expanded bytes was checked, and only
three lexicographically selected text members were opened/CRC-checked. Other member
bodies were not opened: this is not whole-archive CRC validation. Author pages/API
hashes and acquisition limits are retained; SHA is observed, not publisher-provided.

Actual new18 tests +three-source audit PASS/tool0/full Bash1.01s.785 sensor rows
produce30 feature-blind16-sample/.5s/stride4 windows, with all inventories durably
sealed before numeric segment values are parsed.28 have only provided segment
membership;2 remain unknown. The selected curve has109 sensor rows but labels0..109
(max zero-based row108); line/test files use0..135 for136 and0..539 for540. The
checker preserves that discrepancy; it does not clamp, fabricate a row or select
a different interval convention to make the annotation fit.

The24 test-window queries all fail the incomplete official-training-universe gate:
only2/270 training and1/11 test recordings were selected. Continuous pose, physical
reference uncertainty and independent participant/episode grouping are separately
unavailable. **Negative denominator0, fraction/FPR null, no invented position rows.**
Counters record the first failing prerequisite; zero in a later failure bucket is
not evidence that its prerequisite passed. No prediction/classifier was run.

`negative_universe.py` checks every registered training window, not only a proposed
winner. It preserves candidate/no-match/low-information/ambiguous/unknown prediction
statuses, missing old labels, uncertain reference/error/frame/clock joins and shared
episode groups. Spatial lower bounds subtract both declared uncertainty bounds.
Temporal uncertainty requires labels cover **window±mapping error**, not just its
nominal timestamps. Root's independent review found the original temporal omission;
nonzero/narrow, expanded and inclusive/one-ns-short controls now cover it. Metadata
declarations remain declarations, never physical attestation; population FPR and
automaticFixAuthorized remain null/false even on authored positive admission cases.

Preserved failures: first14 tests passed but actual `<m>` marker failed; next18
passed but inconsistent curve range failed. Exact source snapshots, plans and logs
are in `results/history`. Final unknown handling completes the source audit while
refusing unsupported labels. No retry download or threshold adjustment occurred.

Exact successful checks:

```
time -p timeout -k 3s 42s python -B experiments/revisit-independent-negatives-next/run_checks.py experiments/revisit-independent-negatives-next/checks-plan-v3.json 0d06b25557b5f0cf6f9c6195cf3543e28e7bde0ab4b7e019d336fcde180575bf /tmp/revisit-independent-negatives-checks-20261017-v3
```

All15 source/tool/input guards hold pre/post/final, child groups absent/OOM3=0;
sampled owner+child peak26,812,416B. Acquisition peak self45,088,768B. Resource
accounting explicitly uses anon+shmem+kernel with5GiB future growth/1GiB margin
under15GiB; the earlier filecache-counting held plan is preserved separately.
Forecasts/samples are not OS quotas, physical timing or full OS/DSO attestation.

Next: use this checker to admit an actual independently measured full-window
reference and complete predeclared episode universe before magnetic matching.
UCI's endpoint labels do not fill that gap. Do not interpolate corridor centerlines
or label partial source coverage as measured false-positive performance.

Added executable empirical tier: `empirical_reference.py` reports supplied-reference
source-point separation without claiming physical error bounds or FPR. It retains
every query status and declared training window, fails internal tracking/gaps and
frame/clock mismatches, and consumes a closed feature-only inventory. `uav_source.py`
preserves raw RM3100 integer ns/uT and **calibrated=False**; no estimated pose,
optical-attitude rotation or raw-scale/calibration equivalence enters features.
Eight new authored controls PASS/tool0/Bash0.95s, combined peak23,252,992B under
64MiB, five pins held and groups absent/OOM0. Initial whole-read tool-hash memory
failure and unchanged-limit streaming fix are preserved in `results/empirical-*`.
No actual UAV source matcher or row evaluation was run by these controls. A separate
two-header source attempt failed the textual validator; its exact failure is retained.
The separately authorized ONE-BBG diagnostic passes/Bash2.45s and establishes17
header fields including `time_Since_Epoch_us`, `trackingValid`, bracketed weights and
terminal empty padding. Only one16KiB compressed prefix/64KiB expansion was read;
partial source hash/receipt are preserved, whole-member CRC/hash remains unknown.
New exact BBG source adapter preserves epoch-us receipt time, wrapped-clock text,
NTP-offset text, tracking failures and exposure/unit/error unknowns; ten final
authored controls PASS/Bash0.62s (`results/empirical-controls-v4`). No actual rows,
Maggie member or calibration values were analyzed by those earlier controls.
The later separate Maggie-header/tiny-calibration task now PASS/tool0/Bash4.62s,
three schema controls PASS/Bash0.70s, all guards/epochs/groups/OOM clean. Actual
Maggie124 fields include raw/logged-calibrated RM3100 and source ns. Only one16KiB
partial prefix/64KiB expansion was read; complete109B calibration passes CRC/finite
schema but applicability remains unknown/applied=False. No actual sensor row,
calibration transform or source matcher was run. Safe proof
`results/maggie-calibration-source-v1/proof.json`; next independently admitted
task was the retained-prefix first32-body-position compatibility audit. That single
separately admitted audit now PASS/tool0/Bash0.75s after four authored controls:
32 fixed positions available/compared, all96 scalar axes within the predeclared
serialization envelopes, unavailable0. Nine pins held, groups/epochs absent/OOM0;
safe result `609d654381d8cc5fb0a5acc8e802c73c48ccbb5f440dc98ad4befa1d595b3909`.
This establishes only necessary first32-position logger compatibility, not whole
recording/physical accuracy/parameter independence/historical floating-build truth.
No network, extra body acquisition, pose, matcher or calibration promotion ran.
The next empirical replay requires a new separately frozen protocol/source plan.
