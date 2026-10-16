# Free Go/browser runtime route for a compiled VIO backend

The free runtime candidate is a local Expo DOM/WKWebView component, reusing
Expo's existing JSON native-action/imperative bridge. Hermes need not execute
WASM itself. This change implements and tests the bounded IMU/provenance and
explicit-consumption envelope for that boundary; it does not install or execute
a VIO backend in Go, enable a camera, publish an update, or qualify a phone pose.

## Exact primary source versions

The phone lab's locked Expo package is **57.0.30**. Its NPM metadata resolves
`gitHead` **`396da4641605bb19c1e6b3efff1cafaab8890a29`**. The corresponding
[Go iOS Podfile.lock][go-pods] records **RN0.86.3**, **HermesV1
250829098.0.17**, and **ExpoDomWebView57.0.1**. The source-native podspec sets
iOS16.4 minimum; its [Swift implementation][dom-swift] constructs WKWebView,
uses `evaluateJavaScript`, registers a WKScriptMessageHandler, and exposes
`window.ReactNativeWebView.postMessage(String(data))`. This is native source
compatibility evidence, **not inspection or execution of the owner's installed
Go binary**.

The [bundled module compatibility list][bundle] also names
`react-native-webview13.16.1`. That is not proof that RNCWebView loads in stock
Go: the pinned Go iOS lock has no RNCWebView entry. Expo's [wrapper][wrapper]
defaults to `@expo/dom-webview` and its [marshal][marshal] already supports JSON
native actions and async results. The optional RNWebView13.16.1 source was also
inspected at commit `f087ea96e71f55c189b666713d9895936afe0948`; it is an alternate
transport implementation, not the default Go route established here. No second
transport or arbitrary native-module/eval proxy is needed for this experiment.
The existing lab does not declare the DOM WebView JS package; adding its matching
JS dependency and a capability-checked optional DOM component is future work,
not a completed import or a requirement to build a new native binary.

An earlier inspected Expo snapshot `b9503d06b8e130abfca1bc16f671dbefb41ad709`
had RN0.86.0/HermesV1 .14 in its Go lock. It must not be substituted for the
exact published Expo57.0.30 snapshot above. Both source pins/failures are retained
in the [source manifest][pins].

### Hermes and browser WASM are different capabilities

RN0.86.3 commit `95cffbff2e071e278987c7d7cd51fbc970dd5622`'s podspec defaults
to **HermesV1 250829098.0.17**, unless `RCT_HERMES_V1_ENABLED=0` selects legacy
0.17.0. The default release tag is `hermes-v250829098.0.17`, commit
`3477757eb2475555cf8d8df24bfb1deb0613880d`, declaring engine source revision
`7a9359527cb174f438395cb105c03473f1a6409c`.

Its [actual global initialization][hermes-global] and
[predefined strings][hermes-strings] implement ArrayBuffer/TypedArray machinery
but contain no `WebAssembly` builtin/registration. The pinned RN Libraries and
Hermes integration source inspected locally contain no WebAssembly polyfill.
This is evidence against assuming a browser WASM artifact runs in stock Hermes.
The current feature document does **not** explicitly say “WebAssembly excluded”;
absence from that document alone is not used as proof. No Hermes VM ran here,
no custom injection/engine change is assumed, and the actual phone's
`typeof WebAssembly` remains unmeasured.

WKWebView runs WebKit/JavaScriptCore separately. WebKit [implements WASM][webkit-blog];
the pinned current [Options.cpp][webkit-options] exposes `canUseWasm()` when
`ENABLE(WEBASSEMBLY)` and not watchOS, and [OptionsList.h][webkit-list] uses it
to expose the WASM global. This is a concrete source route for iOS WKWebView,
not a guarantee for every OS build, embedding policy, CSP or device. The runtime
probe distinguishes absent `WebAssembly` from compilation/execution failure.
The [WebKit WKWebView camera announcement][webkit-camera] additionally states
that getUserMedia exposure requires the embedding app to be able to capture
natively and remains permission gated; a working math probe proves none of that.

On Android the corresponding WebView/browser engine is a separate runtime
capability. On Windows Surface a browser WASM path does not imply there is an
Expo Go Windows app or that browser native IMU APIs are available. This lane
makes no “all devices supported” claim.

## Original executable boundary

[contract.cjs][contract] is an original MIT-licensed envelope/consumption gate.
It reuses the existing transport instead of duplicating Expo's RPC layer.
There are at most16 IMU records,32KiB text and one pending backend Promise;
there is no queue. Only acceleration/gyro vectors with explicit units and
bounded values, safe ordinals, source frame, separate raw source/receipt clocks,
null mapping/error bounds, gravity-known/unknown and unknown native build are
accepted. Nanoseconds remain canonical decimal strings, including values beyond
JS integer precision. No images, tracks, calibration or pose payload is accepted.

Two fixed source slots retain comparable source watermarks. Unknown clocks stay
null and cannot erase a prior watermark. Source clock rollback/duplicates or a
clock/frame-context change require an explicit new bridge epoch. Ingestion is
committed before calling a potentially side-effecting backend; a failed call
cannot be silently replayed. Backpressure is explicit and drops/unknown inputs
must be recorded by the caller, rather than queued until stale.

The callback must return the actual consumed input ordinals. There is no default
“everything consumed” result. Missing/foreign/duplicate/future attestations fail,
and unattested inputs remain `consumptionUnknownOrdinals`. Each consumed record
copies its original raw clock/frame. A separate browser receipt never becomes
acquisition time, a mapping or a latency bound. Close suppresses late completion;
it cannot cancel arbitrary JS/C++ work. Starting a new epoch must also reset or
replace the backend. This is a bounded caller-attestation interface, not proof
that an arbitrary backend honestly consumed inputs.

Basalt's queue insertion is **not** this consumption callback. Its real
consumption sites and delayed output target/revision need instrumentation, as
recorded by the existing Basalt lane. The callback is where that future actual
consumption evidence connects. This experiment emits no provider pose, signed
heading, floor, walking activity or metric correction.

The feature-identity lane owns persistent current-time FAST/LK observations.
They should remain in process with locally captured camera pixels inside the
DOM backend. The current bridge is intentionally IMU-only: connecting those
observations requires an additive, explicit adapter using that lane's IDs and
raw provenance, not reinterpreting pixel coordinates as IMU/metres or duplicating
identity logic. Unknown native camera acquisition, calibration and camera/IMU
clock/extrinsic alignment continue to block qualified metric provider output,
even if WASM and message transport work.

## Actual checks and evidence limits

- `node --test experiments/go-vio-runtime/contract.test.cjs`: **16 passed,
  0 failed**,282.852ms in the final recorded run. Cases cover exact19-digit ns
  roundtrip, null clocks/frame, source rollback/context reset, explicit partial
  consumption, invalid attestations, one-promise backpressure, backend failure,
  late close, mutation isolation, reusable receipt-provider ownership, unsafe
  inputs, sparse arrays and payload limits.
- One `timeout60` offline Chromium147.0.7727.15 parent/iframe string check
  completed in **833.542ms**. The **41-byte self-authored WASM i32.add** returned
  **42**. Exact raw source/frame provenance survived the message boundary;
  receipt stayed separate, mapping stayed null, and no pose or images crossed.
  `crossOriginIsolated` was false; `SharedArrayBuffer` was undefined.
- Independent review found that freezing the receipt in place could freeze a
  caller's reusable clock object. The first call then succeeded but its next
  strict update failed, leaving the second input rejected. The final code copies
  validated primitive receipt fields before freezing its owned object; both
  successive calls now succeed and prior acknowledgements stay unchanged.
  [Before/after evidence](../../experiments/go-vio-runtime/results/receipt-copy-regression.json)
  retains the failure. The browser executed the earlier contract hash
  `a05af4215772c1818ea33c0c8df09dcbe1409957c54c736621534ff3ff315507`,
  before this receipt ownership fix. The single-browser-run budget was preserved;
  final source has the16-test Node/syntax gate, not a second browser execution.
  The [exact delta](../../experiments/go-vio-runtime/results/receipt-copy-review-fix.diff)
  reconstructs that browser-tested version from final source, as verified in the
  validation manifest. WASM bytes and browser harness did not change.
- The consumer is an authored stand-in that acknowledges its exact inputs after
  the math probe. It is **not VIO**, does not synchronize sensors and does not
  prove compiled C++ consumes IMU samples. Chromium iframe delivery is not
  WKWebView, Expo DOM, native Hermes, iOS Safari or physical Go execution.
- No Emscripten toolchain is installed (`emcc` not found); no C++→WASM port or
  Go module import/export was attempted. No broad app verification is claimed:
  this isolated source-only experiment has no installed application dependencies,
  and changes no app/shared files. Syntax checks and `git diff --check` apply.

[Node log](../../experiments/go-vio-runtime/results/node-tests.log),
[browser aggregate](../../experiments/go-vio-runtime/results/browser.json) and
[validation manifest](../../experiments/go-vio-runtime/results/validation.json)
retain exact code/probe hashes. WASM bytes SHA256:
`f61fd62f57c41269c3c23f360eeaf1090b1db9c38651106674d48bc65dba88ba`.
The original code/harness is covered only by the experiment's [MIT notice][license].
Expo/RN/Hermes/RNWebView/WebKit/oneTBB/Basalt retain their own licenses; no
upstream engine source is relicensed or vendored by this change.

New source cache holds1,269,362 bytes, plus a discarded2,097,153-byte capped
Hermes tree response; total is below the20MiB source budget. Raw source requests
were capped at1MiB or512KiB. Failed guessed Hermes paths/tag names and the
truncated tree were not used to infer capability. No archive, sensor dataset,
private trace, customer document or image was fetched or uploaded. No dependency
install, live lab/QR/deployment change, native build, payment or new owner walk.

## Next backend-port task

Do not declare TBB impossible in WASM. The already pinned **oneTBB2022.0.0**
primary source has explicit Emscripten handling in `CMakeLists.txt:203` and
`cmake/compilers/Clang.cmake:15–25`, including `EMSCRIPTEN_WITHOUT_PTHREAD`.
That flag is not proof that Basalt's asynchronous queues/worker lifecycle will
operate correctly without pthreads. Basalt itself creates `std::thread` at
`sqrt_keypoint_vio.cpp:272` and has TBB concurrent vision/IMU queues.
The copied source hashes are in [the manifest][pins]; no second download was
needed to inspect them. Native compilation in the other lane does not establish
Emscripten, Safari memory/threading, performance or ABI compatibility.

The smallest next executable port is the already pinned unchanged Basalt
IMU-preintegration component/probe, without the estimator's worker/frontend
stack. In a separate bounded free Emscripten toolchain task, compile its actual
Eigen/Sophus computation to a single-thread WASM target, preserve int64 ns at the
ABI through decimal strings or split integers, and compare actual outputs/errors
with the same native authored fixtures. Export actual consumed raw IMU times;
retain unknown camera/calibration fields and make no position claim. This first
port would validate a real component, unlike this lane's intentionally tiny add.

Then attempt the actual estimator with the pinned oneTBB Emscripten option;
record real compiler/runtime failure instead of substituting fake TBB/thread
stubs. A pthread build additionally needs measured worker/SharedArrayBuffer and
appropriate browser isolation/origin support; this check qualified none. A
serial synchronous driver is another implementation lane, requiring algorithm
and numerical-equivalence checks rather than a claim that removing a thread call
preserves behavior. Feed the independent feature-ID adapter locally, instrument
actual consumed watermarks/revisions, and reuse the public replay and negative
controls before any qualified provider integration. Missing port implementation
is work remaining, not a categorical free-iPhone impossibility or a reason to
wait for another walk.

[go-pods]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/apps/expo-go/ios/Podfile.lock
[bundle]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo/bundledNativeModules.json
[dom-swift]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/@expo/dom-webview/ios/DomWebView.swift
[wrapper]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo/src/dom/webview-wrapper.tsx
[marshal]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo/src/dom/marshal.tsx
[hermes-global]: https://github.com/facebook/hermes/blob/3477757eb2475555cf8d8df24bfb1deb0613880d/lib/VM/JSLib/GlobalObject.cpp
[hermes-strings]: https://github.com/facebook/hermes/blob/3477757eb2475555cf8d8df24bfb1deb0613880d/include/hermes/VM/PredefinedStrings.def
[webkit-blog]: https://webkit.org/blog/7691/webassembly/
[webkit-options]: https://github.com/WebKit/WebKit/blob/ca41b9e76df6c5af2ee6624e786c1d852e889cda/Source/JavaScriptCore/runtime/Options.cpp
[webkit-list]: https://github.com/WebKit/WebKit/blob/ca41b9e76df6c5af2ee6624e786c1d852e889cda/Source/JavaScriptCore/runtime/OptionsList.h
[webkit-camera]: https://webkit.org/blog/11353/mediarecorder-api/
[pins]: ../../experiments/go-vio-runtime/source-pins.json
[contract]: ../../experiments/go-vio-runtime/contract.cjs
[license]: ../../experiments/go-vio-runtime/LICENSE
