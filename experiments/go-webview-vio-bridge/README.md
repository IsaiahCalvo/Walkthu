# SDK57 Go WebView bridge source slice

Read [source finding](../../docs/research/go-webview-vio-bridge.md) and [frozen scope](protocol.md). Native Go source includes the actual react-native-webview pod; installed phone binary and specific WASM behavior are unknown. No lab/app/QR/package files changed.

The default-off pure UMD bridge wraps unchanged `../go-vio-runtime/contract.cjs`. Load canonical GoVioContract then bridge.cjs in the trusted WebView; native caller uses `ref.postMessage(text)`, WebView returns receipt/completion strings through `window.ReactNativeWebView.postMessage(text)`. Do not interpolate packet text into JavaScript. Native onMessage must enforce exact expected main-frame document URL and fresh session/epoch; pin navigation, disallow popup/arbitrary URL, and close on navigation/process termination/background/reset. A future local static delivery needs explicit Metro/asset/WASM handling and notices; no such delivery was installed here.

One frame+IMU packet outstanding. Transport ACK means receipt only; frontend-completion is separate, then actual consumed-ordinal subset vs unknown. Unknown K/frame transform and source clocks remain untouched. The sender needs an external periodic watchdog calling checkTimeout; its time provider must be monotone. Deadline or ambiguous delivery requires a new bridge epoch/worker. This slice cannot preempt stalled WASM; terminate the worker/native view on timeout. It does not infer clock mappings or camera freshness and never returns a metric pose.

Authored controls and browser harness are UNRUN. After independent source ACK and explicit parent CPU lease, proposed commands (each supervisor creates fresh UUID receipts and preserves stdout):

```
python3 experiments/go-webview-vio-bridge/supervise.py controls REVIEWED_FREEZE_SHA256
python3 experiments/go-webview-vio-bridge/supervise.py browser REVIEWED_FREEZE_SHA256
```

Controls inclusive10s; browser inclusive60s with4s cleanup reserve, no compiler/install. Fixed12 pure controls, then3 authored browser scenarios/six320x240frames total; actual canonical JSfeat and FeatureObservationAdapter, existing pinned Basalt reactor module/host in a Worker. The browser mock uses actual string MessageEvents across parent/iframe, not physical ReactNativeWebView/WKWebView. Synthetic source ns/calibration are confined to that explicit authored probe, never native camera input. Backend consumption derives from real reactor raw-pop watermark, independently from accepted-IMU ingestion. No public dataset, truth, score, fit or pose retention. All failures and all case denominators are retained. Per-file16MiB hard child limit;128MiB aggregate new output/temp monitored before/during/after child (no filesystem quota: transient aggregate overshoot can be detected/rejected, not prevented). Browser profile/temp is confined under that UUID folder. Six frame payloads exist in memory only; no packet/pixel journal or upload.

The executable next slice is this reviewed Chromium check. After actual success, the separate next ownership-reviewed task is a compatible optional SDK57 JS WebView import/export and trusted local worker/WASM asset delivery, default off, before any authorized physical Go probe. Actual lab dependency changes, installed-module lookup, native WKWebView capability, Camera/GL readback correctness and frame/IMU qualification remain separate gates. No ARKit is added.

The supervisor and browser runner reject execution outside this reviewed isolated worktree; cherry-picking source does not transfer runtime admission. Primary receipt wall_s is a lower bound through final guards/hashes; a post-write observation gates success and appears in terminal stdout. External process wall time must accompany reports because final stdout/return occurs after that observation. Any present/unknown owned process group fails, including zombie-only residue.
