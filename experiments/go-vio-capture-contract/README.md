# Stock-Go capture admission and receipt-clock contract

Original helpers under [MIT](LICENSE), with [frozen protocol](protocol.md). The
actual source investigation and next integration task are in [the report](../../docs/research/go-vio-capture-contract.md).

```sh
node --test experiments/go-vio-capture-contract/contract.test.cjs
node --check experiments/go-vio-capture-contract/contract.cjs
```

`contract.cjs` exports:

- `summarizeBrowserFrame(frame)`: allowlisted, owned metadata from the existing
  browser camera-frame controller; no pixels/device IDs. Capture/presentation/
  prediction/media/receipt clocks remain distinct. Optional Image Capture track
  settings are hints, not per-frame exposure, K or a physical sensor transform.
- `summarizeNativeCamera(summary)`: existing Expo Camera→GL diagnostic summary;
  receipt/readback bounds retained, no invented native frame ID or capture clock.
  A throttled summary is explicitly insufficient for per-frame backend ingress.
- `summarizeIOSImu(kind,sample,receiptClock,sourceEpoch)`: raw standalone iOS
  acceleration in g including gravity or gyro in rad/s, source binary64 seconds
  and separate receipt. No automatic accel/gyro pairing or camera synchronization.
- `createCaptureEpochGuard({route,epoch})`: one context/seven clock watermarks,
  latched unknown on callback rollback, camera/geometry/optical-setting/clock
  context changes; `reset(newEpoch)` requires a fresh explicit epoch and caller
  backend reset. A metadata pass is not physical capture/provider qualification.
- `createReceiptRoundTrip(context)`: `begin(nativeSendMs)` payload goes through
  existing Expo DOM RPC; reply adds `domReceiveMs/domSendMs`; `finish` checks the
  actual RN receipt. A conditional interval requires explicit equal-rate clocks
  and exact-timestamp/nonnegative-delay assumptions. Bounds are rounded outward
  in subtraction/addition; impossible-delay/cap comparisons use exact rationals. It maps only RN JS receipts
  *inside that probe window*. No source sensor mapping, extrapolation, drift,
  timestamp precision, camera freshness or exposure bound is supplied. `invalidate`
  clears pending/bounds on suspension, WebView navigation/process loss or reload.
- `binary64SecondsToNanoseconds(seconds)`: exact binary64 rational conversion,
  nearest-even rounding and int64 overflow checks using BigInt. Raw seconds/bits
  remain available. The .5ns bound is numerical conversion rounding only;
  original native timestamp precision and acquisition uncertainty remain unknown.

The two controller integration tests execute the real existing capture source
under fake camera/GL environments in Node24. They are software conformance tests,
not browser/Go/WKWebView execution, camera freshness, calibration or phone accuracy.
All current source routes remain `metricProviderEligible:false`; qualifying
calibration/acquisition/extrinsics needs an additive separately reviewed adapter.
This directory changes no live application, bridge RPC, QR, recorder or deployment.
