# Stock Expo Go camera pixels and native motion: next executable path

A free, non-AI camera experiment is supported by the SDK 57 public source:
**Expo CameraView → Expo GL camera texture → small framebuffer → readPixels →
pure JavaScript feature tracking**, alongside the already available native IMU.
This does not require adding a new native module to Expo Go. It is a concrete
candidate to implement, not proof that a complete visual odometry estimator runs
reliably on the owner's installed iPhone binary.

The important missing contract is camera acquisition timing. The inspected
texture API exports neither the native camera frame timestamp nor a native frame
sequence. It can support an optical-flow diagnostic now; it does not yet qualify
synchronized visual-inertial odometry or metric position. Absence of WebXR is not
a reason to rule out this path or the separate browser camera path.

## Exact source and installed-workspace distinction

The actual lab manifest requests Expo `~57.0.30`, React Native `0.86.3` and
`expo-sensors ~57.0.3`; it currently has no camera or GL dependency. Its own
`node_modules` is absent in this worktree. The other installed workspace has
`expo-camera 55.0.20`; that is **not** SDK 57 native proof and was not substituted
for the required SDK 57 inspection.

The [SDK 57 bundled-module list][bundle] at Expo commit
`ad1efa3fa5802156660198ba5d787f91014d8df3` explicitly lists:

| Module | Published bundled range | Relevant capability |
| --- | --- | --- |
| expo-camera | `~57.0.6` | Native camera preview, photos and recordings |
| expo-gl | `~57.0.2` | GL context, camera texture and typed-array pixel readback |
| expo-sensors | `~57.0.3` | Native accelerometer, gyro and other supported sensor streams |
| react-native-webview | `13.16.1` | Optional embedded web runtime |

The NPM metadata for `expo-camera 57.0.6` points to that commit; the metadata for
`expo-gl 57.0.2` points to `b9503d06b8e130abfca1bc16f671dbefb41ad709`.
These are published source/package identities, **not** a fingerprint of installed
Expo Go. Source availability and a bundled-module declaration support runtime
probing; they do not establish the owner's actual module versions, camera cadence,
latency, battery cost or physical accuracy. No native iPhone execution occurred.

The pinned [Camera][camera-doc] and [GLView][gl-doc] documentation identify
`expo-go` as supported. Adding the matching JS packages to the lab and shipping
through its existing compatible JS publisher is the implementation route; this
investigation did not modify or publish that app, its stable QR, or its host.
A native permission/config-plugin change cannot be installed by a JS update;
request camera permission using the existing Go capability and report denial.

## Why the camera-texture path is more than an old tutorial

The current pinned native interfaces connect end to end:

1. [GLView.tsx lines 155–168][gl-js] implements
   `await glViewRef.createCameraTextureAsync(cameraViewRef)`. It requires an
   already-created GL surface, resolves the camera view handle and returns a
   `WebGLTexture`. Missing native support throws `UnavailabilityError`.
2. [ExpoGLModule.swift lines 65–77][gl-module] resolves that handle as
   `EXCameraInterface` and calls the object manager. The SDK 57
   [CameraView.swift lines 5–10][camera-view] actually implements that interface
   and exposes its session and session queue. This is not a legacy-camera-only
   assumption.
3. [EXGLCameraObject.mm lines 32–42, 55–100][gl-camera] attaches an
   `AVCaptureVideoDataOutput`, requests BGRA pixel buffers and maps their texture
   into the GL object. It sets `alwaysDiscardsLateVideoFrames=YES`.
4. [EXWebGLMethods.cpp lines 413–429][gl-pixels] implements `readPixels`: a
   blocking GL read copies the framebuffer into the caller's typed-array buffer.
   A shader can first sample the camera texture into a deliberately small RGBA
   framebuffer, so no photo JPEG decoder or server upload is required.
5. Android also has an actual SDK 57 connection: [ExpoCameraView.kt][android-camera]
   implements `CameraViewInterface` and `setPreviewTexture`; the [GL module][android-gl]
   requires that interface and the [GLCameraObject][android-texture] handles the
   external surface texture. This remains source evidence, not Android testing.

Camera-texture creation resolves after scheduling setup, not after proving a new
image arrived. In the iOS source, inability to add the output does not reject that
original promise. A successful call therefore cannot be used as proof of frame
availability. The implementation must retain failed/unknown states for empty,
unchanged or unusable images, and must not equate unchanged pixels with an actual
fresh frame from a stationary phone.

### Contracts the public API does not supply

- The native iOS method receives a `CMSampleBuffer`, but it reads the image buffer
  only. No presentation/exposure timestamp or native sequence is returned to JS.
  The Android bridge likewise does not export `SurfaceTexture.getTimestamp()`.
  A JS read-attempt ordinal is not a native camera frame number.
- JS `performance.now()` before and after drawing/readback records JS processing
  and receipt bounds, not camera acquisition or a measured camera-to-IMU offset.
  A stale texture has no guaranteed capture-age bound from those receipts alone.
- The camera GL path explicitly sets portrait orientation and mirroring on iOS.
  Image axes, lens choice, distortion/intrinsics, crop, device orientation and
  camera-to-IMU extrinsics require qualification; do not infer them from screen
  aspect ratio or the nominal camera facing. Preserve the chosen shader/image
  transform separately.
- `readPixels` blocks and copies data. Small images are an engineering starting
  point, not a measured phone frame-rate or latency guarantee. Do not request
  full-resolution readbacks on every display frame as an assumed viable design.
- Monocular feature displacement/homography is not metric translation. Rotation,
  parallax, depth, moving objects, motion blur and camera motion while the user
  stands still all need explicit failure controls. Two-dimensional page adjacency
  supplies no scale or camera calibration. Phone orientation is not walking direction.

Native IMU remains useful. The [existing source contract](device-api-contract.md)
checks native sensor timestamps and units; standalone acceleration in g includes
gravity and gyro is rad/s. Keep their source clock/frame alongside separate JS
receipts. Native sensor time cannot be silently equated with a GL read timestamp.
The existing private trace contains no camera frames or dense camera pose; it
cannot close these camera qualification gaps.

## Pure JavaScript avoids making native WASM a prerequisite

Expo's pinned [Hermes guide][hermes-expo] makes Hermes the default engine and
warns that changing engines/native runtime is a binary change. Stock Go must not
be assumed to gain a new native WASM engine through a JS update.

Current upstream Hermes commit `e75c84cf24bd8cbf8947a47ad96c8a68e66f1d2c`
[documents TypedArrays][hermes-features]. Its inspected
[global initialization source][hermes-global] constructs ArrayBuffer/TypedArray
support but does not register `WebAssembly` there. In the upstream
[WASM discussion][hermes-wasm], contributor tmikov recommends `wasm2js` and
notes glue-code compatibility constraints. This is evidence against assuming
browser WASM artifacts run unchanged in Hermes, not proof that every possible
native/translated WASM integration is impossible. Probe `typeof WebAssembly`
and record the actual runtime result when a Go experiment exists. No such probe
ran here, and no Node/V8 WASM support was passed off as Hermes support.

A smaller immediate option is [JSfeat][jsfeat] at commit
`4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3` (2018). Its root [LICENSE][jsfeat-license]
explicitly grants MIT rights, including commercial use with notice retention.
The 229,358-byte unminified build supplies typed-array matrices, image pyramids,
FAST corners, Lucas–Kanade flow and affine/homography RANSAC. It needs no model,
training dataset, AI service, DOM canvas or WASM for those selected algorithms
when used as a CommonJS module. Its browser export fallback references `window`;
use the CommonJS/module wrapper rather than evaluating it as an unwrapped native
browser script.

This is a candidate component, not a complete maintained VIO engine: the pinned
README/build advertise affine/homography motion kernels, not calibrated
essential-matrix camera pose, metric scale recovery, IMU preintegration or a
camera/IMU synchronization implementation. The age of the source is explicit.

Retain the root MIT grant and embedded notices. The full build also credits BSD
qsort, EPFL YAPE and OpenCV-derived components; do not strip those notices or
claim all upstream code was newly authored here. The selected LK header says it
is a rewrite of OpenCV LK. Before redistribution, package the needed source
subset and its corresponding historical upstream notices; this source review
is not an audit of unrelated face-detector models or every third-party asset.
No training models or upstream recordings were acquired or evaluated.

The separately assigned browser/VIO investigation owns OpenCV.js and browser
pose candidates; this report does not repeat that survey. A bundled WebView is
another free runtime candidate, not an automatic synchronized native-IMU bridge.
Its browser camera permissions, frame timing, JS/WASM availability and any
string/message transfer overhead must be tested on their own contract. Do not
route native pixels through a WebView merely to assume better timing or avoid
measuring serialization cost.

## Actual executed source check

A Node `v24.19.0` VM with CommonJS `module.exports` and no `window`/`document`
loaded the pinned JSfeat build and tracked six authored points in a 160×120
analytic texture translated by exactly (3,2) pixels. All six LK status flags were
one. The maximum absolute coordinate-component error was
`0.00148773193359375` pixels. This checks API wiring on a synthetic image; it is
**not** a camera accuracy, walking, position, throughput or Hermes benchmark.

The first invocation incorrectly used `pyramid.build(image)` after allocating
empty pyramids. That API defaults `skip_first_level=true`; its untouched level
zero caused the fixture to fail. Inspecting the source and calling
`pyramid.build(image, false)` fixed that invocation. No real-data thresholds or
held-out results were tuned.

Exact successful command and scratch-only artifacts:

```sh
node /tmp/walkthu-camera-motion-source/jsfeat-node-fixture.cjs
sha256sum /tmp/walkthu-camera-motion-source/jsfeat-node-fixture.cjs /tmp/walkthu-camera-motion-source/jsfeat-node-fixture.json
```

The fixture uses three pyramid levels; points `(50,40),(80,40),(110,40),
(50,70),(80,70),(110,70)`; LK window 15, iterations 30, epsilon .01 and
minimum eigen threshold .0001. Pixel values are
`round(128+45*sin(.15*x)+45*cos(.17*y)+25*sin(.11*(x+y)))`; the second image
copies the first at `(x-3,y-2)` and fills the uncovered border with zero.
Passing means at least four successful tracks and every successful dx/dy within
.1 pixels of the authored translation. These details make the check reproducible
without real images or private trace coordinates.

## Next executable implementation

Implement a separate optional, foreground camera diagnostic in the existing
SDK 57 lab, preserving its QR/publisher and ordinary sensor-only test. No new
walkthrough survey, paid build or native AR module is required for this bounded
step. Add matching JS packages, request camera access only when the optional
mode is selected, mount `CameraView` and `GLView`, and capability-check texture
creation plus a bounded 160×120 readback. Use `msaaSamples=0` or a tested
non-multisampled framebuffer for controlled readback rather than assuming the
visible multisampled preview is the sample surface.

Before any physical run, build a reusable pure-JS image-input/feature-track
module and cloud tests for translation, rotation, blur, textureless/repeated
scenes, moving foreground objects, dropped/duplicate read attempts, malformed
arrays and reset epochs. Begin with feature tracks, inlier counts and declared
unknowns; **do not emit an IndoorPose in metres**. Store read-attempt receipts,
frame dimensions/transform and native IMU clocks without fabricated mapping.
Camera images stay local by default; no customer scene/document upload is needed.

The decisive phone check is whether this installed Go binary actually supplies
readable, updating pixels and tolerable foreground processing cost. It can be
delivered through the existing compatible update path when implemented; no
manual source installation, Mac switch or payment is a prerequisite. Cloud
algorithm/contract tests can proceed before that check. A complete metric VIO
provider still needs independently justified camera calibration, clock/extrinsic
contracts and causal pose validation; the missing texture timestamp is a real
requirement to solve or explicitly avoid with a visual-only candidate tier.

## Source bytes and evidence limits

All primary-source HTTP requests were free and anonymous. Individual source
fetches were capped at 1–2 MB. The GL source archive was capped at 4 MB and
verified against the NPM SHA-512 integrity value. A camera tarball attempt stopped
at an 8 MB cap; it was not extracted or used. Only small pinned camera source
files were then fetched. No file over 32 MB, paid API, native build, credential,
customer document or camera recording was requested. No app or production source
was changed in this investigation.

| Inspected artifact | Bytes | Observed SHA-256 |
| --- | ---: | --- |
| SDK 57 bundled module list | 4,268 | `22e076735cacee96eea28d0bd793cf4cf998c69f354f66fde7e7648c72b54fa2` |
| expo-camera57.0.6 NPM metadata | 3,154 | `e981c0737e6d5c2d1cb810c2eeaf35d6f4fd1c51d01453fa1ccaa22a58f9dde7` |
| GL57.0.2 archive, NPM integrity checked | 1,146,715 | `e435a26d890bd9b665c4de6d3a88b28439755084c6ad88393a97c4bb77e27932` |
| CameraView.swift | 12,811 | `7d80d1025c2815643623e74befe945af67ff321d995747e187f2ffa8ac8cb403` |
| EXGLCameraObject.mm | 3,587 | `effe22243db67ef8d5a7fd05199a0f1beac3ee9ead9bf0f43985f7392780eac0` |
| EXWebGLMethods.cpp | 17,016 | `8455568588444b678daeddc77b6171f723bb0046fb8901bd4099422dd31cfa4a` |
| JSfeat build/jsfeat.js | 229,358 | `2c5a39cb5eb3baea9052dc17d1dfb377ae38008707a90ffcf9c9e376154d138b` |
| JSfeat LICENSE | 1,077 | `20c20cb25e05181e3b6c7d68814a3484858422d6fb3745a3a75787256d30cc72` |
| Authored Node fixture script | 2,170 | `5d2d009822e61f6adee914a0894f05fb79213bfa60482c006bb8d745a01a2eb8` |
| Derived synthetic fixture result | 902 | `a6569fa3b0242ee0595b33b7ae6ebe9abe0c19011274788c17dc7aeca452f077` |

Lengths/hashes identify inspected bytes, not the installed phone binary. Expo
source/package MIT terms and the image library license concern software; they
do not license customer camera imagery or qualify any source dataset.

[bundle]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo/bundledNativeModules.json
[camera-doc]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/docs/pages/versions/unversioned/sdk/camera.mdx
[gl-doc]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/docs/pages/versions/unversioned/sdk/gl-view.mdx
[gl-js]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/src/GLView.tsx#L155-L168
[gl-module]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/ios/ExpoGLModule.swift#L65-L77
[camera-view]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/ios/Current/CameraView.swift#L5-L10
[gl-camera]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/ios/EXGLCameraObject.mm#L32-L100
[gl-pixels]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/common/EXWebGLMethods.cpp#L413-L429
[android-camera]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/android/src/main/java/expo/modules/camera/ExpoCameraView.kt#L99-L101
[android-gl]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/android/src/main/java/expo/modules/gl/GLModule.kt#L48-L59
[android-texture]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/android/src/main/java/expo/modules/gl/GLCameraObject.java
[hermes-expo]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/docs/pages/guides/using-hermes.mdx
[hermes-features]: https://github.com/facebook/hermes/blob/e75c84cf24bd8cbf8947a47ad96c8a68e66f1d2c/doc/Features.md
[hermes-global]: https://github.com/facebook/hermes/blob/e75c84cf24bd8cbf8947a47ad96c8a68e66f1d2c/lib/VM/JSLib/GlobalObject.cpp#L624-L642
[hermes-wasm]: https://github.com/facebook/hermes/issues/429#issuecomment-2356481723
[jsfeat]: https://github.com/inspirit/jsfeat/tree/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3
[jsfeat-license]: https://github.com/inspirit/jsfeat/blob/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3/LICENSE
