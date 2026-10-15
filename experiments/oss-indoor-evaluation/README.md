# Run actual licensed indoor-positioning components

This standalone cloud evaluation compiles upstream **x-io Fusion** and imports
upstream **IndoorFusionNav** without modifying their estimator source. Inputs
are deliberately synthetic. It proves execution and exposes concrete failure
modes; it does not measure walking accuracy or qualify an iPhone.

Requirements: Python 3.12, a C99 compiler (`cc` or `CC`), network access on the
first run. No account, paid service, learned weights or customer data is used.

```sh
python -m venv /tmp/walkthu-oss-eval-venv
/tmp/walkthu-oss-eval-venv/bin/pip install -r experiments/oss-indoor-evaluation/requirements.txt
MPLBACKEND=Agg /tmp/walkthu-oss-eval-venv/bin/python experiments/oss-indoor-evaluation/run.py \
  --cache /tmp/walkthu-oss-upstream --output /tmp/walkthu-oss-result.json
```

`sources.json` pins every downloaded file by full commit and SHA-256. Cached
files are checked again before execution. The default cache is outside the
repository; upstream source and full MIT notices remain together there. No
upstream datasets or executables are downloaded. `results.json` is the actual
checked-in result from this execution environment.

The runner's assertions check observable algorithm contracts and failure cases:

1. Fusion remains level/stationary, integrates a controlled 90-degree yaw, and
   identifies a 90-degree magnetic disturbance as rejected after startup.
2. IndoorFusionNav PDR detects seven controlled acceleration pulses; changing
   the phone's yaw rotates the resulting path even though stipulated person
   movement is unchanged. The app needs a body-direction solution rather than
   interpreting this PDR as arbitrary-carry positioning.
3. IndoorFusionNav EKF reduces a synthetic drift with good observations, but a
   bogus observation causes a large jump. This is why observation gating must
   be tested rather than assuming fusion automatically helps.
4. IndoorFusionNav's actual weighted KNN recognizes a stored fingerprint, but
   duplicated distant signatures produce an intermediate coordinate. Empty
   fingerprint history and missing-channel NaNs produce explicit failures.

The upstream WiFi API takes `online_location` solely for its reported error;
this runner calls it with declared synthetic labels. Those labels are not used
to fit or predict. For deployment, separate prediction from evaluation and do
not supply hidden ground truth to the estimator. All code here runs headlessly.

## Upstream attribution and rights

- [x-io Fusion](https://github.com/xioTechnologies/Fusion/tree/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8),
  copyright (c) 2021 x-io Technologies, MIT. Full notice:
  `Fusion/LICENSE.md` in the download cache. The C harness uses its original
  orientation algorithm; it does not implement position tracking.
- [IndoorFusionNav](https://github.com/salmoshu/IndoorFusionNav/tree/ce44dade702cca816edae921295e363e8bbacb6a),
  copyright (c) 2025 Winchell Hu, MIT. Full notice:
  `IndoorFusionNav/LICENSE` in the cache. Imported files are
  `location/pdr.py`, `location/fusion.py`, and `location/wifi.py`.

Downloaded source is not redistributed in this repository. If vendoring or
shipping it later, retain its full license/copyright notice. Scientific Python
dependencies have their own licenses (NumPy, SciPy, Pandas, scikit-learn BSD;
Matplotlib its project license). No academic-only Wi-Fi dataset, MATLAB runtime
or separately restricted neural weights are part of this run.
