# Camera metadata that stock Go can expose without a native build

The SDK57 source provides a **still-photo metadata route**, not a hidden video
calibration API. `takePictureAsync({exif:true, base64:false})` can return numerical
focal length, 35mm-equivalent focal length and still exposure duration where the
native photo supplies them. These are useful labelled priors/diagnostics. They do
not supply streaming K, distortion, video crop, camera–IMU extrinsics, native GL
frame identity or synchronized acquisition time. No capture or code execution
occurred in this investigation.

This adds a small original allowlist decoder and twelve authored but unexecuted
controls under [camera-metadata-priors](../../experiments/camera-metadata-priors/README.md).
Its video calibration eligibility is permanently false. Nothing is connected to
the phone lab, QR, viewer, publisher or actual estimator by this change.

## Exact package source and the usable still API

The existing separate native experiment's installed source is expo-camera57.0.6;
its NPM metadata names Expo gitHead `ad1efa3fa5802156660198ba5d787f91014d8df3`.
Installed Camera.types.ts, CameraView.swift and ExpoCameraView.kt hashes equal the
previously pinned source caches. The newly downloaded pinned
[CameraPhotoCapture.swift][photo] is **byte-identical** to the installed file,
SHA256 `5b504399d379ba7465a757f1af971408a1d27d54f60ba78300e98f292866f740`.
This is source/package identity, not a fingerprint of the owner's installed Go.
Actual Go native version, permission, emitted fields and camera behavior remain
unobserved.

`CameraCapturedPicture` exposes width/height/format/uri and optional exif/base64.
The default native promise or onPictureSaved's data is the relevant result.
`pictureRef:true` follows a different native-image-reference return path; fast
mode/onPictureSaved can resolve the promise before data. Do not decode an empty
immediate result as camera permission denial or fresh frame evidence. This lane
never invokes any of these capture APIs. An eventual optional metadata probe must
omit additionalExif, sanitize immediately, retain no image/URI/full EXIF and stay
independent of continuous tracking; no mandatory photo or survey is proposed.

Concrete source differences matter:

- **iOS crops the still.** `CameraPhotoCapture.processImageData` takes the native
  image, fits the preview aspect with AVMakeRect, crops it, then updates EXIF pixel
  dimensions and Orientation. Preview uses resizeAspectFill. The response does not
  export the source crop rectangle or original active sensor dimensions. Output
  size/EXIF dimensions therefore do not identify video sensor geometry.
- The TS `skipProcessing` option is documented, but this pinned iOS
  [TakePictureOptions record][options] has **no skipProcessing field**, and the
  inspected current photo implementation has no branch for it. Do not promise
  that the JS option bypasses iOS cropping. Android ResolveTakenPicture has an
  actual skipProcessing path; it still returns still metadata rather than a
  streaming frame calibration/clock contract.
- **Android scalar extraction is concrete.** [ExifTags][tags] includes double
  FocalLength/ExposureTime, int FocalLengthIn35mmFilm and pixel dimensions.
  [CameraViewHelper.getExifData][helper] calls getAttributeDouble/getAttributeInt
  and can also add GPS. The SDK method must never be journalled wholesale.
  AdditionalExif is applied before Android extraction and can overwrite fields;
  even apparently valid numbers are not authenticated camera measurements.
- iOS extracts the ImageIO EXIF dictionary using native metadata keys. The decoder
  recognizes the ImageIO-style `FocalLenIn35mmFilm` key separately from Android's
  `FocalLengthIn35mmFilm`. Apple's public symbol documents the equivalent35mm
  quantity; actual serialized key population in a given Go/device result has not
  been measured. Missing/wrong-platform aliases stay unknown rather than being
  guessed or merged.

The [AndroidX primary Javadoc][android-exif] defines FocalLength as actual lens
focal length in millimetres, distinct from equivalent35mm. Equivalent35mm is an
unsigned-short quantity and **zero means unknown**. ExposureTime is a duration in
seconds. Expo's numeric extractor already converts EXIF rationals; this decoder
rejects arbitrary string fractions or numeric strings rather than inventing a
second parser. The reviewed AndroidX doc/source pin
`76eae202ba1c69da5147dd2a9292cca9aa659241` is an observed upstream revision, not a
claim that it is the byte-exact AndroidX1.4.2 dependency declared by Expo57.
Exact dependency declaration and installed Expo adapter files are separately hashed.

## Why still optics do not close video calibration

Millimetres alone require the active sensor/pixel geometry to become pixel focal
length. Equivalent35mm is a film-equivalence prior, not fx/fy or a camera matrix;
converting it using guessed sensor size/aspect, centered principal point and no
crop would insert assumptions. The still is processed/cropped, and video may use
another lens, digital zoom, stabilization and sampling mode. Principal point,
distortion and camera–IMU transform are not supplied by these scalars.

The pinned CameraSessionManager computes iOS native videoZoomFactor from the
normalized JS zoom and activeFormat maximum; JS zoom is not itself that factor.
`getAvailableLensesAsync`/selectedLens expose/select localized lens names on iOS;
this can help identify context changes, not derive optical K. Do not retain the
names as device identifiers in a metadata trace. `videoStabilizationMode` is a
configuration request: the iOS [recording code][recording] applies it to the movie
file connection. Expo GL adds its own video output. That setting is not evidence
that GL output uses a known stabilization crop or that all stabilization is off.

The existing [GL callback][gl] reads the CMSampleBuffer image buffer/size only,
forces portrait/mirroring, maps a texture and discards late frames. It returns no
native camera PTS, intrinsic attachment, exposure duration, sensor crop or native
capture ID to JS. Readback dimensions and receipt time cannot recover them. The
existing capture contract correctly keeps these fields unknown.

Apple documents an actual native [intrinsic matrix delivery switch][intrinsic].
It defaults false; if supported, it must be enabled before session start and the
video output can then include a per-sample CameraIntrinsicMatrix attachment.
The pinned Expo GL source neither enables the switch nor exports that attachment.
Its existence is a precise **native API versus stock-Go JS bridge gap**, not a
claim that Apple lacks calibration metadata or that JS can enable an unexposed
native property without a binary change.

Apple's [AVCapturePhoto.timestamp][photo-time] is capture time synchronized to the
capture session's masterClock. CameraPhotoCapture does not export it. Android's
[ImageInfo][imageinfo] exposes a source-dependent timestamp, rotation degrees and
sensor-to-buffer transform, but Expo's onCaptureSuccess extracts image bytes and
closes the ImageProxy without returning ImageInfo. EXIF DateTimeOriginal is not
an acceptable substitute; the decoder does not read/copy any date fields. Even a
native still timestamp would not pair independent GL/IMU video frames by itself.

## Browser and optional existing-host fields

The pinned [web capture helper][web] returns `exif:settings`, where settings are
MediaTrackSettings, and reports track width/height while Canvas can apply picture
scale/mirroring. This is not an optical EXIF dictionary; it may contain deviceId
or groupId. The decoder rejects the web route instead of retaining it wholesale.
Reuse the existing go-vio-capture-contract/browser-camera-frames boundary for
allowlisted track settings, actual dimensions and raw clocks.

`getSettings()` and optional Image Capture exposure/zoom/focus fields can describe
reported track configuration. They do not supply K or time-aligned exposure for
each frame. rVFC mediaTime is a presentation timeline; optional captureTime is
source-reported DOM timing when implemented, not exposure convention/uncertainty
or native IMU mapping. These distinctions and primary snapshots are already in
[go-vio-capture-contract](go-vio-capture-contract.md); no duplicate timing adapter
or observed WKWebView/Go support is claimed here.

The previously pinned HelloXR/iQ3 native hosts already emit `projection_camera`
from ARKit projectionMatrix(for:orientation,viewportSize,zNear,zFar). This supplies
a same-host display/render frustum when that API path executes. It does not
calibrate a different stock-Go GL/getUserMedia stream, prove raw sensor crop or
supply camera–IMU extrinsics. The existing [host audit](ios-free-native-xr-hosts.md)
preserves the transform, loss/reset, overlay and installed-binary gaps. This lane
neither installs a host nor relabels those gaps as compatibility.

## New boundary and evidence limits

`decodeStillPhotoPriors` copies only five fixed EXIF numeric fields, two processed
still dimensions and an EXIF orientation. Missing, invalid, unknown-zero and
observed states are separate. Accessor/inherited/array/prototype inputs do not
become metadata; input getters are not invoked and inputs are not frozen. All
copies are owned, fixed-field scalars. It deliberately has no pixel focal-length
formula, frame matching, source timestamp, identifier, native build assertion,
K, distortion, extrinsic, metric pose or walking heading. AdditionalExif usage is
an explicit caller declaration; authenticity stays unattested regardless.

The protocol was committed at `a6cec28` before acquisition/implementation.
Eight bounded free primary responses totalled **898,698 body bytes**, below1MiB;
maximum one-response body was424,967 bytes, below512KiB. No failed/discarded body,
SDK archive, model, image, customer data or binary was acquired. Twenty-four
existing primary/cache/installed source files were reused. All URLs, byte counts,
SHA256 identities and license distinctions are in
[source-pins.json](../../experiments/camera-metadata-priors/source-pins.json).
Apple developer documentation and AndroidX/Expo/W3C/host code retain their own
terms; upstream full bodies stay external. The scoped MIT license applies only
to the original experiment code/tests/docs.

**No decoder import, syntax check, authored test, capture, browser, native run,
replay or build has executed in this slice.** Twelve meaningful authored controls
are prepared while the full V4 gate owns CPU. After a separate parent release,
run the Node controls and audit failures before wiring any optional sanitized
metadata observation. The concrete future integration can expose safe still
priors and context-change diagnostics; video qualification still needs a source
of frame-specific calibration, geometry and acquisition pairing. An unimplemented
or source-blocked field is not a reason to bill the owner or request another walk.

[photo]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/ios/Current/CameraPhotoCapture.swift
[options]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/ios/Common/PictureOptions.swift
[tags]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/android/src/main/java/expo/modules/camera/utils/ExifTags.kt
[helper]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/android/src/main/java/expo/modules/camera/utils/CameraViewHelper.kt
[recording]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/ios/Current/CameraVideoRecording.swift
[web]: https://github.com/expo/expo/blob/ad1efa3fa5802156660198ba5d787f91014d8df3/packages/expo-camera/src/web/WebCameraUtils.ts
[gl]: https://github.com/expo/expo/blob/b9503d06b8e130abfca1bc16f671dbefb41ad709/packages/expo-gl/ios/EXGLCameraObject.mm
[android-exif]: https://github.com/androidx/androidx/blob/76eae202ba1c69da5147dd2a9292cca9aa659241/exifinterface/exifinterface/src/main/java/androidx/exifinterface/media/ExifInterface.java
[imageinfo]: https://github.com/androidx/androidx/blob/76eae202ba1c69da5147dd2a9292cca9aa659241/camera/camera-core/src/main/java/androidx/camera/core/ImageInfo.java
[intrinsic]: https://developer.apple.com/documentation/avfoundation/avcaptureconnection/iscameraintrinsicmatrixdeliveryenabled
[photo-time]: https://developer.apple.com/documentation/avfoundation/avcapturephoto/timestamp

## Actual post-V4 decoder controls — 2026-10-16

After V4 completed and released CPU, the exact pinned decoder and test source
passed all twelve authored controls: exit0, 0.524 seconds under a10-second child
cap/15-second outer command. Root verified identical source hashes and the TAP
log hash. See `experiments/camera-metadata-priors/results/decoder-controls-summary.json`
and its exact receipt/log. This supersedes the source-only unexecuted status
above for those controls alone. No camera, native capture, actual device EXIF,
video calibration, acquisition time or physical pose was exercised or qualified.
