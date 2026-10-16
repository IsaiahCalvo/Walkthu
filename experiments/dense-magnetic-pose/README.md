# Dense magnetic / optical reference eligibility and unqualified pilot

Read both frozen protocols and the source-backed report before reuse. Strict
native-clock/calibration eligibility remains failed/unknown. This separate
provided-grid path preserves unknown flags and never constructs false calibrated
provenance or produces a pose/floor/location correction.

Only one predeclared CC BY4 BROAD pilot is acquired. Raw data stay outside Git.
Free Python audit dependencies may be installed in an external venv:

```sh
python -m venv --system-site-packages /tmp/walkthu-dense-magnetic-python
/tmp/walkthu-dense-magnetic-python/bin/python -m pip install --only-binary=:all: --no-deps -r experiments/dense-magnetic-pose/requirements.txt
python -m unittest discover -s experiments/dense-magnetic-pose -p 'test_*.py' -v
python experiments/dense-magnetic-pose/acquire.py --cache /tmp/walkthu-broad-pilot
timeout --signal=TERM 120s /tmp/walkthu-dense-magnetic-python/bin/python experiments/dense-magnetic-pose/run_audit.py --cache /tmp/walkthu-broad-pilot --output /tmp/walkthu-broad-provided-grid-results.json
```

`results.json` contains aggregate schema/quality/source facts and causal
first-half-enrollment/second-half-verification decisions. Optical references
enter only after generation. Reverse queries use old START, missing references
stay unknown, and no verification observations enter frozen history. The
separate continuously learning mode is explicitly labelled.

Actual pilot: 96 windows, 85 weak windows, seven enrollments, four ambiguous
verification queries, zero proposed/scored pairs, zero distant-place negatives.
This is no false-positive-rate or localization qualification. No new recording
is selected from these outcomes. Original new code is MIT; BROAD data remain
CC BY4 (Laidig et al., DOI10.3390/data6070072). Dependencies/upstream utilities
retain their licenses. NCLT is a metadata-only next lead whose distinct
ODbL/DbCL data/derived-artifact obligations require evaluation before acquisition
and publication; the MIT code license does not relicense those data.
