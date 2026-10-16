# Stock-Go clock audit and lag hypotheses

Original MIT helper; source/license investigation in
`../../docs/research/go-camera-clock-contract.md`. No app/native/QR change.

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s experiments/go-camera-clock-contract -p 'test_*.py' -v
```

`lag_hypothesis.score_offsets` accepts bounded visual/gyro rotational **speed
norms** with raw time coordinates/units, distinct source clock/frame epochs, and
one explicitly common host receipt clock. Rows preserve `time`, `speedRadS`,
`epoch`, `frameEpoch`, `receivedMs`, `receiptEpoch`. Callers retain raw original
source values/frames. `visual_dependency='camera-only'` declares an independent
visual model; gyro-fused VIO outputs are rejected as circular input.

At `query_receipt_ms`, later arrivals are excluded before reading their source
values. Interpolation uses only already-delivered gyro endpoints, with bounded
bracket gap. Every offset uses the same visual rows. Scores and ties are
hypotheses; no minimum confidence or fitted-source-age bound is invented.
Periodic/constant/stationary data, gaps, rollback and malformed states remain
explicit. The caller must invalidate epochs on lifecycle/model changes and may
reuse the existing `go-vio-capture-contract` guard rather than inventing timestamps.

`captureToImuMapping` and `acquisitionErrorBoundS` are always null, even for a
perfect fit. Native qualification is always false. This tool does not produce
position, walking heading, floor, physical up, or per-frame native identity.
Neither this API nor Expo source identity attests the installed Go binary.
