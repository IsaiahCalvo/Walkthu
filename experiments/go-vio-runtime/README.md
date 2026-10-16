# Free Go/browser VIO runtime compatibility experiment

Original bounded IMU/provenance envelope and consumption gate, with authored
WASM math and transport conformance. It reuses the existing Expo DOM native-action
or WebView string transport; it does not add a competing transport implementation.
No live app, dependency, QR, deployment, native binary or shared tracking core is
changed. This directory's original code/harness is MIT licensed by [LICENSE](LICENSE).
Pinned upstream Expo/RN/Hermes/WebKit sources retain their own licenses; source
URLs/hashes are evidence, not a relicensing or vendored engine.

```sh
node --test experiments/go-vio-runtime/contract.test.cjs
timeout 60 node experiments/go-vio-runtime/browser-check.cjs /external/browser.json
```

The browser harness uses an already installed Playwright through `PLAYWRIGHT_PATH`
(or this cloud's existing `/workspace/Survey/node_modules/playwright`). It loads no
remote assets, disables network, uses Chromium parent/iframe `postMessage`, and
must finish within60seconds. This is not Hermes, Expo DOM, native Go or WKWebView
execution. Its only WASM is the41-byte self-authored `i32.add` module documented
in `contract.cjs`, not a VIO algorithm or Emscripten build.

`encode`/`decode` accept only the fixed metadata/IMU schema: at most16 records and
32KiB text, bounded ASCII identity fields, finite budgeted vectors, safe ordinals,
raw source and distinct receipt clock identities, source frame, units and unknown
native build. Nanosecond source clocks stay exact decimal strings. Mapping stays
null; no clock origin, calibration, camera acquisition or physical-up relationship
is inferred. Neither images, pixel arrays, tracks, customer documents nor pose
fields are allowed. Values over the envelope budget are rejected rather than
clipped or normalized into sensor truth.

`createConsumptionGate` accepts at most one backend promise, queues nothing, and
rejects duplicate input sequence/ordinals, comparable source rollback, or a source
context/frame change without a fresh bridge epoch. Two fixed source slots cover
acceleration and gyro; null timestamps never erase a previous watermark. Failed
backend calls may have partial side effects, so their ingestion is recorded and
cannot be silently replayed. Close suppresses late acknowledgements, but cannot
cancel an arbitrary JS/C++ computation. A new epoch must also reset/replace the
backend; callers cannot use a new gate to pretend old work was cancelled.

The backend must explicitly return the actual consumed ordinal list. Undefined,
duplicate, future or foreign ordinals fail. Unattested inputs remain in
`consumptionUnknownOrdinals`; receipt/queue insertion never implies consumption.
Acknowledgements copy each attested raw source clock/frame and retain a separate
bridge receipt. This is a caller attestation boundary, not proof that an arbitrary
backend tells the truth. In particular, Basalt queue insertion/`push` is not the
required callback: original estimator consumption and output revision must first
be instrumented. The gate emits no position or signed walking direction.

Connect only to a trusted local bundle and validate the containing WebView's
navigation/message source. Session/epoch checks are provenance guards, not origin
authentication. The cloud iframe uses wildcard delivery solely because its local
`about:blank` origin is opaque; that is not a native app origin policy template.
Keep Expo's experimental arbitrary-native-module/eval proxy disabled; the narrow
native action/imperative interface is sufficient for this envelope.

Actual source pins, tests, limits and the next backend-port task are in
[the report](../../docs/research/go-vio-runtime-results.md).
