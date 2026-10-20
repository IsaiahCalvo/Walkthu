# Mobile estimator path and shared event boundary

This audit found real estimator integration in source, but no working stock
Expo Go camera/IMU-to-Basalt route. Passing mobile tests are software-contract
checks, not a phone capture, native runtime witness or tracking-availability
claim. The continuation checkpoint still leaves usable walking tracking unfinished.

Source references below describe the unchanged baseline app at
`55a64cdba108a82329210678fcf68b2b99fdc31a`; the audit read the current continuation
and the same mobile runtime bodies in results checkout `84c29c3e`.
The subsequent mapping extraction is `7ce031bf`.

## What is implemented

- Real source: `apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture/IndoorCaptureView.kt:244`
  configures CameraX YUV analysis; lines436–508 copy grayscale and original
  ImageInfo time; lines567–648 retain independent accelerometer/gyroscope
  events, registration and original sensor times. This is native code, not an
  Expo camera preview substituted for an acquisition envelope.
- Real mobile wiring: `apps/mobile/src/features/capture/BasaltIndoorSession.tsx:126`
  checks each conditional candidate against the pending actual frame, capture ID,
  raw clocks, profile and consumed IMU. Lines171–183 connect the real processor
  to `IndoorCaptureSession`. The latter mounts the optional custom native view
  (`IndoorCaptureSession.tsx:45`, `:100`). Startup input is explicitly unadmitted
  while real module initialization completes (`experiments/native-worker-vio/processor.mjs:25`).
- Real numerical path: `experiments/native-worker-vio/worker.mjs:18` verifies
  config/artifact, loads the WASM in a dedicated Worker and constructs the
  pipeline with the shared provider gate. `pipeline.mjs:13`, `:36` own the real
  reactor and provider admission. `artifact.mjs:2` pins the 4,657,484-byte module
  SHA256 `922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f`.
  `build-assets.cjs:12` checks consumed bundle inputs; lines17–19 assemble selected
  license texts/notices. Source/package presence does not prove those assets are
  installed in a particular client.

## What blocks stock Expo Go and native-provider claims

`apps/mobile/modules/walkthu-indoor-capture/index.ts:42` requires Android and
custom `WalkthuIndoorCapture`; `walkthu-vio-assets/index.ts:10` similarly requires
custom `WalkthuVioAssets`. `NativeTrackingProvider.tsx:27` requires that actual
capture module for all Basalt/flow choices. Standard Expo Go does not acquire
these modules through a JavaScript update. The iOS getter also returns null.
`OfflineNativeWorkerHost.tsx:20` refuses a missing module and lines23–31 require a
verified native loopback asset lease; HTTPS support in the lower-level
`NativeWorkerHost.tsx:20` does not supply the missing capture source.
The external assets must also be packaged with the build-pinned manifest
(`walkthu-vio-assets/android/build.gradle:7`, `:49`, `:52`).

Both native admission getters currently return null:
`walkthu-native-basalt/ui/packaged-native-build.ts:11` and
`walkthu-native-basalt/witness-v2/build.ts:7`. ABI1 additionally provides only
diagnostics, with no viewer event (`NativeTrackingProvider.tsx:60`). An NDK/GNU
artifact is not an Android process/service witness. `IndoorCloudWorkerFixture.tsx:13`
is explicitly authored input, still requires the custom assets module, and
cannot establish real camera behavior. The external viewer WebView denies
media capture (`NativeViewerHost.tsx:55`); it is not an implicit camera fallback.

The current model is also explicitly Android-specific:
`experiments/native-worker-vio/developer-profile.ts:9` requires current Camera2
metadata and API-reported REALTIME; `profile.mjs:18` requires the declared Android
camera/IMU timebase. A public dataset must not be wrapped in invented Camera2
metadata to enter that path.

## Executable free-cloud work and the implemented next task

The existing `experiments/public-worker-vio/pipeline.mjs:5` already handles genuine
room1 pixels and paired IMU under dataset-only authority. Its preserved
`results/full-6583da22/report.md:5` records 63 transactions/61 emissions and exact
20-pair comparison; the whole attempt still failed its responsiveness criterion.
It used the older 4,388,298-byte artifact, not the current mobile module. Further
public flow/provider leaves exist. Another dataset runner would duplicate work.

Root independently verified the existing room1 camera/IMU index hashes recorded
in `experiments/jsfeat-replenishment-quota/long-plan.json`: camera 124,149 bytes,
SHA256 `95420d52db3c4f392d7df8a4b562abb353b7b8db0d4f73fb76a3031330bd5ddb`;
IMU 2,831,804 bytes, SHA256 `8cd471ca2c1425260534228fbe0f3e27bd6711199dfce7c971447cdf184569e2`.
Root reported the module/calibration/config/Python/OpenCV cache exists. This audit
makes no fresh binary-loader or numerical execution claim from cache existence.

The one bounded production patch extracts the existing candidate-to-event mapping
into adjacent pure `basalt-session-event.ts` and makes `BasaltIndoorSession`
actually call it. Admission, actual-frame provenance, model, deadlines, lifecycle,
receipt ordering and UI stay in the component. The original diagnostic type
remains exported through the old component surface. The pure boundary lets an
already admitted public provider candidate retain its original dataset clock and
profile with `sourceInput:null`; it never creates Android source evidence.
This enables focused qualification of a real production seam without a new
runner, capture, estimator, platform extension or paid build.

`validation.json` records the focused result and source guards. Optional mapping
of existing real provider output remains **UNAVAILABLE**: the exact sealed
601-row journal inspected here contains monocular input/output and a feature-only
`localPort`, with no current-artifact Basalt conditional-candidate witness. It was
not reinterpreted as one. No WASM rerun, native camera, physical qualification,
Expo Go solution or improved tracking availability is claimed by this extraction.
