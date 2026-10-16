# Saved diagnostics receiver

`receive_capture.py` is a concrete read-only receiver for the six saved GT-free
case summaries. It emits compact JSON suitable for a diagnostic display. It does
not enter the estimator, parse poses, read native logs/raw sensor/archive/GT/K
files, rerun SVD or produce current-location fixes. It leaves the frozen capture
method and every prior outcome unchanged.

Inputs are the exact capture receipt path/hash and its six pinned summary files
at their original case-specific paths. Failed/unexecuted cases remain present.
Missing, inconsistent or misdirected summaries stay unavailable; another case,
pose file or arbitrary path cannot replace a summary. Capture metadata must
retain601 queries,401 warmup,200 suffix, all six original priors and no provider
or seed selection. The output preserves native status/exit/cleanup independently
from diagnostic availability. Diagnostics never recover a failed native case.

For warmup and suffix separately, the receiver counts saved updates/cameras,
original accepted/rejected/invalid innovation totals, weighted saved NIS/dof
means, information statuses and saved conditional-rank frequencies. It copies
saved parameter units. It introduces no rank/innovation/accuracy thresholds,
seed ordering, best-seed selection or nominal false-positive claim. The suffix
can contain online adaptation. Correlated selected innovations and local rank
remain diagnostic only; host-session mapping and physical accuracy stay unknown.

Future invocation after an actual capture and a separate root lease:

```
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python \
experiments/openvins-innovation-diagnostics/output_receiver/receive_capture.py \
--receipt /workspace/scratch/openvins-innovation-external/hook-capture-attempts/ACTUAL/receipt.json \
--receipt-sha256 EXACT_ACTUAL_RECEIPT_HASH \
--output /workspace/scratch/openvins-innovation-external/hook-capture-display.json
```

The receiver's whole20s clock starts before its stdlib imports; each summary is
bounded16MiB and output1MiB. Output is fresh/exclusive, hashed, fsynced with its
directory, followed by an actual post-write stdout observation. A late output
returns failure and cannot qualify a provider. Hashes bind metadata identity,
not physical clocks/calibration or source acquisition accuracy.

Five authored synthetic metadata controls are UNRUN. Their declared separate
future command (no NumPy/native/data) is pinned Python `-m unittest discover -s
experiments/openvins-innovation-diagnostics/output_receiver -p
'test_receive_capture.py' -v` under a20s outer lease. Neither this command nor the
receiver has run. The preceding reviewed capture remains frozen at e6b9519d and
held until root releases its own CPU slot.
