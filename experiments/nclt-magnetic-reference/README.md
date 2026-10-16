# NCLT magnetic / source-correlated reference stressor

Contains information from the [NCLT Dataset](https://robots.engin.umich.edu/nclt/),
available under [ODbL1.0](https://opendatacommons.org/licenses/odbl/1-0/index.html)
and [DbCL1.0](https://opendatacommons.org/licenses/dbcl/1-0/index.html).
Credit Carlevaris-Bianco, Ushani, Eustice,2016,DOI10.1177/0278364915614638.
Read [DATA-NOTICE.md](DATA-NOTICE.md) for derived-database obligations and the
complete alteration-method offer under ODbL4.6(b). Original code is MIT; raw
and derived coordinate/signal databases are not relicensed by the code license.

This is robot data with unknown magnetic calibration/acquisition timing and a
source-correlated SLAM/odometry reference. No physical phone/carry/floor/position
qualification or automatic correction API is provided. The frozen protocol
precedes acquisition of the fixed first session. Raw inputs stay outside Git.

```sh
python experiments/nclt-magnetic-reference/acquire.py --cache /tmp/walkthu-nclt-20120108
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 python -m unittest discover -s experiments/nclt-magnetic-reference -p 'test_*.py' -v
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 timeout --signal=TERM 300s python experiments/nclt-magnetic-reference/run_evaluation.py --cache /tmp/walkthu-nclt-20120108 --output /tmp/walkthu-nclt-reference-results.json
python experiments/nclt-magnetic-reference/audit_join_timing.py --cache /tmp/walkthu-nclt-20120108 --output /tmp/walkthu-nclt-join-timing.json
```

NumPy2.3.5 is the only external arithmetic dependency (free; existing cloud
package). All other code uses the standard library. Raw timestamps remain exact
text/integer microseconds; feature time differences never subtract float epochs.
Graph-node tier requires EXACT covariance/pose timestamp joins; no nearest-row
substitution. Dense odometry-interpolated tier is labelled separately. Results
and source/clock/support unknowns are documented in the research report.

Actual frozen verification40candidates all conflict with dense provided reference;
continual verification33conflicts/1unknown. Exact graph tier scores none (0exact
joins). These are conditional stressor failures, **not** a population FPR.
JSON `median` fields are upper order statistics; see summary-conventions.json.
No threshold, session or prefix was selected after observing those outcomes.
