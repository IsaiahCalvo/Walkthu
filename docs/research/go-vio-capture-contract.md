# Stock-Go camera/IMU capture admission for the real browser backend

The free implementation route remains **Expo DOM/WKWebView for the compiled
backend, native motion through Expo's existing RPC, and camera pixels kept local**.
The parent has independently executed the real compiled Basalt backend in
Chromium. That removes a browser compiler/runtime dependency; it does not qualify
stock Go camera acquisition, calibration, timing or installed module identity.
This lane implements the capture admission boundary and exact timestamp conversion
rather than another runtime, camera UI or transport. No app, lab, QR, permission
configuration, recorder, inbox or deployment changed.

[The original helpers][contract] accept the existing browser camera-frame and
native GL summary shapes, retain separate raw clocks/geometry and emit specific
qualification blockers. Both remain `metricProviderEligible:false`. A metadata
pass does not manufacture a pose. [The frozen protocol][protocol] preceded new
source acquisition and implementation; [source identities][pins] retain exact
version/hash/byte evidence, including failed guesses and the discarded capped
source request. The experiment's [MIT notice][license] covers only its original
helpers/tests; third-party source and documentation retain their own notices.

## Concrete source paths and accessible metadata

| Route | Accessible information now | Fields still unknown in this route | Executable consequence |
| --- | --- | --- | --- |
| Existing browser controller inside an Expo DOM component | Owned local pixels, video/output dimensions and exact resize/padding, separate rVFC callback/media/presentation/prediction/optional capture/receipt clocks, composition counter, optional track settings | Camera K/distortion model, sensor-to-presented rotation/mirroring, camera–IMU extrinsics, per-frame exposure/uncertainty, native capture ID and installed WK/Go identity | Run the local visual frontend and metadata gate; keep images/current features in DOM. Do not submit receipt/media time as calibrated camera time. |
| Existing CameraView→GL readback | Local 160×120 pixels before summary; exact authored UV/row-flip transform, JS before/after readback receipts and software ordinals | Native texture timestamp/sequence/freshness, source pixel dimensions/aspect/lens calibration, physical rotation/mirroring, exposure, K/extrinsics and camera–IMU offset | The current once-per-second summary is not per-frame backend ingress. A local per-read callback could wire features, while acquisition remains unknown. |
| Native standalone iOS acceleration/gyro | CoreMotion source timestamp as binary64 seconds, device-axis vectors; acceleration in g including gravity, gyro in rad/s; separate JS receipt | Exact original native timestamp precision, automatic accel/gyro pairing, camera clock/axis/extrinsic alignment, installed source/build identity | Preserve streams separately. Exact mechanical ns conversion is available; pairing and clock calibration need a separately declared causal policy. |

The inspected GL native callback receives a CMSampleBuffer but accesses only its
pixel buffer/texture; it exports no native frame timestamp/ID to JS. It requests
portrait orientation and mirroring internally. Those source settings do not
establish the physical camera-to-output transform for every installed Go/lens.
The existing readback code's top-down 160×120 transform is known; the source texture
aspect and crop remain unknown. Preview geometry is not calibration. CameraView's
lens selection/available-lens API can help notice camera changes, but lens names
and photo EXIF are not streaming frame K/exposure or camera–IMU extrinsics.

For browser capture, reuse the existing `createBrowserCameraFrames` implementation;
it already requests video only, uses explicit permission/start, calls rVFC with an
honest rAF fallback, and stops tracks/callbacks on teardown. Its native video
pixel-to-output transform is preserved. It caps output at 640×480; a later visual
frontend resize is a separate transform, not an assumed 160×120 camera calibration.
The metadata gate also keeps rVFC media dimensions separate from video dimensions:
the [rVFC draft][rvfc] warns they can differ, including non-square media pixels.

`presentedFrames` counts frames submitted for composition, not native sensor
captures. `mediaTime` is a presentation timeline and may be zero for live sources.
The current draft says optional `captureTime` should be present for getUserMedia
and describes local-camera capture time in DOMHighResTimeStamp. The contract
retains it if supplied, labelled **source reported and unqualified**; no guaranteed
native exposure convention, age, uncertainty or CoreMotion mapping follows. The
draft is not a statement that an installed WKWebView implements that field.

The [Image Capture source][imagecapture] extends track settings with optional
`exposureTime`, `exposureMode`, focus distance and zoom. The helper retains an
allowlisted subset when actually present, without device IDs. Exposure time is
specified in **100 microsecond units**, not seconds or milliseconds. A track
setting is not a time-aligned exposure measurement for each delivered frame, so
`exposureDurationSeconds` remains null. Focus distance and zoom are raw settings;
the draft says they *usually* represent metres and a ratio. Neither creates K.
A changed reported zoom/focus/facing configuration requires an epoch/backend reset.
This source inspection did not request or prove those settings in WKWebView.

## Expo DOM capability and permission are runtime observations

The exact Expo57.0.30 source pin remains
`396da4641605bb19c1e6b3efff1cafaab8890a29`. Its Go lock records ExpoDomWebView57.0.1,
RN0.86.3 and HermesV1; it does not fingerprint the owner's installed binary.
The pinned [Expo DOM wrapper][wrapper] defaults to `@expo/dom-webview`, and its
[marshal][marshal] already supplies JSON native actions/results. Reuse that RPC;
this experiment adds no native module, eval proxy, RNCWebView assumption or image
serialization. Existing consumed-input ACKs stay distinct from bridge receipt.

The [Swift embedder][dom] creates WKWebView, permits inline playback and handles
both remote requests and bundled file URLs. Its inspected WKUIDelegate does not
implement an app-specific media-capture permission decision. That absence does
not prove getUserMedia unavailable: WebKit has permission-dependent WKWebView
capture support when the embedder can capture natively. The actual DOM origin,
`isSecureContext`, `navigator.mediaDevices.getUserMedia`, rVFC, permission result
and first updating pixels must be measured in that DOM runtime. A file/HTTPS URI,
Go native camera permission, successful WASM compilation or a browser math result
alone does not establish those capabilities. Retain unsupported, denied, failed,
unknown and pending separately; permission granted is not frame freshness.
No such physical/Go/WK probe was run or requested here.

Source acquisition reused ten existing cache files. Twelve new primary bodies
were saved (289,914 bytes). One guessed generated-spec URL was stopped after a
262,145-byte cap-detection prefix and discarded; total observed response body
bytes, including that failed prefix, were 552,059, below the frozen 1 MiB total.
Other guessed RN/spec paths returned 404 and were not used as capability evidence.
The saved W3C draft bodies are observed snapshots identified by SHA256, not an
installed OS implementation or an inferred frozen Safari version. No upstream
source/doc bodies were copied into Git.

AppState suspension, document hiding, camera track mute/end, dimensions/lens/
optical-setting changes, DOM navigation/reload or `onContentProcessDidTerminate`
require invalidating clock probes and a new capture/bridge/backend epoch. Do not
resume a prior estimator from fresh-looking receipt timestamps. The helper holds
one current capture context and seven optional clock watermarks, retains a prior
watermark when an optional field disappears, and latches invalid on rollback or
unannounced context change. Caller lifecycle handling must reset the real backend
too; these helpers cannot observe native process state on their own.

## RN/CoreMotion/DOM clocks: a useful source distinction

Apple's [CMLogItem timestamp documentation][cmtime] defines seconds since device
boot. The pinned iOS Expo modules forward `data.timestamp` directly. Separately,
RN0.86.3 [NativePerformance::now()][rnnow] explicitly documents system-boot duration.
Its [timing implementation][rntime] uses `mach_absolute_time()` on Apple, converts
Mach ticks to nanoseconds, and returns milliseconds through the performance API.
The [JS utility][rnutility] selects NativePerformance.now, then a legacy native
performance function, then Date.now as fallback. Thus merely calling
`performance.now()` does not fingerprint the actual installed native clock path.

These source facts identify a promising common-uptime calibration route, but do
not attest the installed Go version, CoreMotion/Mach rate and suspend conventions,
source precision, queue latency or a shared camera exposure clock. This adapter
therefore preserves **null CoreMotion↔RN/DOM source mapping**. Never subtract the
first source sensor timestamp from its receipt and call the offset calibrated;
unknown delivery latency makes that shortcut unjustified. Wall-clock Date.now or
performance.timeOrigin conversion likewise supplies no acquisition guarantee.

The helper implements a useful narrower four-timestamp receipt probe over the
existing RPC: RN send `a`, DOM receive `b`, DOM reply send `c`, RN receive `d`.
Under explicitly attested equal-rate clocks, exact probe timestamps and nonnegative
transport delay, DOM-minus-RN receipt offset lies in **[c−d, b−a]**. It does not
assume symmetric message delay. Subtraction and mapped-coordinate addition use
nextDown/nextUp to enclose the exact arithmetic on received binary64 values;
impossible negative-delay and roundtrip-cap checks use exact rational comparison.
Adversarial large/cancelled coordinates are checked against an independent exact
binary64 oracle, preserving the original inward-rounding examples as regressions.
The native GL receipt must also occur at/after readback completion within the
same source epoch. The result remains conditional: timestamp
precision error and drift bounds are null. Only RN receipt coordinates inside
the actual [a,d] probe window can be mapped; no extrapolation or sensor-source
mapping is exposed. A source-clock value, media timestamp or capture callback
cannot be passed through that receipt mapper. A single pending probe, finite
bounds/250ms default maximum roundtrip, sequence/generation/context matching and
reset invalidation reject late/replayed or rolled-back replies.

## Exact source-number conversion for the incremental ABI

The actual incremental Basalt lane accepts int64 nanoseconds. Native Expo sends
a binary64 number of seconds; that is not an original exact int64 ns string.
`binary64SecondsToNanoseconds` decodes the received float's sign/exponent/mantissa,
performs exact rational multiplication by 1,000,000,000 using BigInt, rounds ties
to even, and checks int64 overflow. It never makes a large JS nanosecond Number.
The original source seconds and exact binary64 bits remain in its result.

The helper's ≤0.5ns bound covers **only this arithmetic rounding**, not source
sensor quantization, camera time, transport or acquisition uncertainty. It cannot
recover precision absent from the native event. For example, 12,345,678.125 source
seconds converts to the exact string `12345678125000000`, beyond JS integer
precision, without a Number-to-ns precision step. The conversion does not supply
an origin, a combined accel/gyro sample, gravity/camera axes or a qualified pose.

## Executed controls and the next usable pipeline task

The bounded Node conformance harness exercises the original metadata/clock helpers
and invokes **both real existing capture controllers under authored fake hardware**:
browser getUserMedia/rVFC/canvas and native Camera→GL/pipeline. It verifies actual
producer shapes feed this boundary and that optional source capture time stays
unqualified. Fake GL uses an authored tracker for shape validation; no feature,
physical camera or actual browser accuracy is claimed. TypeScript controller
import uses Node24's built-in type stripping; the typeless-package warning is
retained in the test log, with no package configuration edit.

The initial **18 controls passed in 522.770271 ms** on Node24.19.0; that
source/log/validation snapshot is preserved at `1880af2`/`b27c253`. Parent review
then found inward binary64 rounding in interval arithmetic and missing native
receipt/readback-order validation. Both were corrected with authored regressions;
**20 controls passed after those fixes**. A final native-provenance check then
rejected relabelling a native receipt as the DOM performance domain; the real
native producer has no such domain claim. **21 final controls passed in
6,835.634308 ms**. That cloud duration is a conformance result, not phone
performance. Syntax and diff checks also passed. Independent parent review
reran all 21 tests (491.860714 ms) and checked 505 binary64 conversions plus
500 receipt probes against a separate Python Fraction/struct oracle; 357 probes
were admitted and **all 1,005 cases passed**, including exact source bits/ns,
overflow and outward arithmetic enclosure. The [oracle aggregate][parentoracle]
and [parent test log][parenttests] retain that software-only evidence. No sensor,
dataset, physical capture or actual browser/native execution occurred in these
independent checks. Controls cover mutation ownership, no image/device-ID copies, malformed/coerced
values, context/geometry/optical changes, optional-clock disappearance/rollback,
zero live media time, duplicate ordinals, stale/suspended probe replies, conditional
offset arithmetic, no CoreMotion/clock extrapolation, int64 overflow, binary64
subnormals and exact nearest-even ties. Exact commands/results/hashes are in
[validation][validation]. This standalone lane has no installed app dependencies;
no full app build/verify, browser/VIO numerical rerun, native build or physical
phone execution is claimed. The parent owns the independently tested real VIO
module and incremental wrapper.

The next concrete integration is an optional local Expo DOM source component:
reuse the existing browser camera controller and persistent feature-ID adapter,
keep pixels/features in DOM, send bounded native IMU envelopes via the existing
RPC, execute the real incremental backend only under an explicit diagnostic
contract, and surface these field-specific blockers. Reset all three layers on
lifecycle/source changes. Probe first updating frames/capabilities without
requiring a new walk. A calibrated public-source DOM fixture can validate that
integration independently of unknown phone calibration.

For a phone metric provider, first solve or explicitly estimate and validate camera
K/model and the physical camera–IMU clock/axis/extrinsic relation, including lens/
focus/zoom and orientation changes. The native GL API's absent capture metadata
is a genuine current interface gap; it does not prove every free iPhone path
impossible. Optional rVFC capture time and source-defined shared uptime are useful
candidates, with qualification still needed. Page links/user fixes can anchor a
qualified local trajectory but cannot manufacture missing acquisition metadata;
phone yaw never becomes pedestrian travel direction.

[contract]: ../../experiments/go-vio-capture-contract/contract.cjs
[protocol]: ../../experiments/go-vio-capture-contract/protocol.md
[pins]: ../../experiments/go-vio-capture-contract/source-pins.json
[license]: ../../experiments/go-vio-capture-contract/LICENSE
[validation]: ../../experiments/go-vio-capture-contract/results/validation.json
[rvfc]: https://wicg.github.io/video-rvfc/
[imagecapture]: https://github.com/w3c/mediacapture-image/blob/main/index.bs
[wrapper]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo/src/dom/webview-wrapper.tsx
[marshal]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo/src/dom/marshal.tsx
[dom]: https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/@expo/dom-webview/ios/DomWebView.swift
[cmtime]: https://developer.apple.com/documentation/coremotion/cmlogitem/timestamp
[rnnow]: https://github.com/facebook/react-native/blob/95cffbff2e071e278987c7d7cd51fbc970dd5622/packages/react-native/ReactCommon/react/nativemodule/webperformance/NativePerformance.cpp
[rntime]: https://github.com/facebook/react-native/blob/95cffbff2e071e278987c7d7cd51fbc970dd5622/packages/react-native/ReactCommon/react/timing/primitives.h
[rnutility]: https://github.com/facebook/react-native/blob/95cffbff2e071e278987c7d7cd51fbc970dd5622/packages/react-native/src/private/webapis/performance/internals/Utilities.js
[parentoracle]: ../../experiments/go-vio-capture-contract/results/independent-parent-oracle.json
[parenttests]: ../../experiments/go-vio-capture-contract/results/independent-parent-tests.txt
