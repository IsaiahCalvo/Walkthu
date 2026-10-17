# Stock Expo Go57 WebView source and exact reusable JS package

There is a source-supported free way to put geometry in another JS realm without
requiring a paid/custom native build: stock Expo Go57 includes React Native
WebView13.16.1. Actual native availability must still be checked at runtime.
This investigation downloaded only free public source/registry files, verified
their hashes, and extracted an independent package without install scripts or
modifying any original installed dependencies.

The immutable Expo `sdk-57` commit inspected is
`0fa33b8518e6f2992e3a83affecee6edfa249831`. Exact file URLs, body hashes and
retained unsuccessful404 probes are in `expo57-webview-source.json`.

- [Go package.json, line99](https://github.com/expo/expo/blob/0fa33b8518e6f2992e3a83affecee6edfa249831/apps/expo-go/package.json#L99)
  explicitly declares `react-native-webview:13.16.1`. SDK57's native BOM matches.
  The current unversioned Expo main branch has14.0.1 and is not this contract.
- [Go iOS Podfile.lock, line2765](https://github.com/expo/expo/blob/0fa33b8518e6f2992e3a83affecee6edfa249831/apps/expo-go/ios/Podfile.lock#L2765)
  explicitly locks native WebView13.16.1 from `../modules/react-native-webview`.
- [Go Android ExponentPackage.kt, line170](https://github.com/expo/expo/blob/0fa33b8518e6f2992e3a83affecee6edfa249831/apps/expo-go/android/expoview/src/main/java/versioned/host/exp/exponent/ExponentPackage.kt#L170)
  explicitly registers `RNCWebViewPackage()` view managers. Its line127 registers
  `RNCWebViewModule` inside **manifest.isVerified()**. This is stronger evidence
  than a dependency table and also an actual conditional availability limit.

The Expo Go local vendored package's package.json, MIT LICENSE, podspec,
react-native.config.js and `RNCWebViewNativeComponent.ts` are byte-equal to
the registry13.16.1 tarball. Android RNCWebViewPackage.java/RNCWebView.java also
match. iOS RNCWebViewImpl.m has one observed difference: its shared process pool
is scoped by Expo Go experience key. Native source as a whole was not exhaustively
diffed, and no compiled binary identity is inferred from these comparisons.

The verified JS/native package is retained read-only at:
`/tmp/walkthu-expo57-go-webview-source-evidence/unpacked/package`.
It contains121 regular files/655,084B. Its complete file inventory is external
and checksummed in the evidence JSON. Registry gitHead is
`f087ea96e71f55c189b666713d9895936afe0948`; tarball SHA-256 is
`a8704699207c6fba6dc3dd18f020f579e2653916fdb8aaba5f7979936a137d39`.
Both registry SHA-1 and SRI SHA-512 were actually checked:

```text
sha512-If0eHhoEdOYDcHsX+xBFwHMbWBGK1BvGDQDQdVkwtSIXiq1uiqjkpWVP2uQ1as94J0CzvFE9PUNDuhiX0Z6ubw==
```

The lab does not yet declare this JS dependency. Its existing mobile SDK55
WebView13.16.0 cache is not evidence for a matching Go57 JS/native combination.
Use this verified13.16.1 source in the new isolated integration; preserve the
original caches and declare the intended dependency explicitly before publishing.

The JS package eagerly imports `NativeRNCWebViewModule.ts`, which calls
`TurboModuleRegistry.getEnforcing('RNCWebViewModule')` at module evaluation.
An unconditional top-level import can therefore fail before a React error
boundary renders if the actual runtime lacks the native module. Lazy/guarded
resolution after opt-in and a real hello/owner handshake are required; unsupported
or timed-out hosts should leave motion recording available and publish no pose.
The actual Go binary, its SDK version and manifest verification state remain
unknown in this cloud investigation. No credentials or new owner walk are needed
to implement those rejection controls.

Shipped13.16.1 native transport supports inline HTML: iOS `loadHTMLString:baseURL`
defaults to about:blank, Android uses `loadDataWithBaseURL`. App-to-page
postMessage dispatches on **window on iOS** and **document on Android**. Android's
fallback MessageEvent can bubble: when listening on both, deduplicate the same
Event object before protocol processing. Distinct replayed sequence numbers
must retain strict rejection. Require owner/version/source-hash handshake,
bounded FIFO/credit and explicit overflow/withdrawal; reject remote navigation
and make the local document issue no network requests.

These source/registry checks justify implementing the isolated free path. They
do not prove native mounting, WebKit/Android scheduling or physical camera
accuracy. An actual free Chromium run can validate the same HTML/real consumer
and responsive parent event loop while native availability stays unknown.
