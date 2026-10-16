# Still-camera metadata priors (source checkpoint, unexecuted)

`decodeStillPhotoPriors(picture, {platform:'ios'|'android', additionalExifUsed:false})`
is an original dependency-free constant-field boundary for an already obtained
Expo CameraCapturedPicture result or onPictureSaved data. This module never
captures a photo or reads a URI. It copies only numerical still metadata and its
field states, never the supplied object, EXIF dictionary, image, GPS, device IDs,
serials or dates. `additionalExifUsed` is caller declaration, not authentication.

Outputs always retain unknown video K/model/distortion, same-lens/crop transform,
exposure pairing, capture clock/frame ID and camera–IMU extrinsics. Backend
calibration eligibility is always false. There is no focal35mm→pixel-K formula.
Browser CameraCapturedPicture.exif is deliberately rejected as native EXIF;
reuse the existing browser capture contract for track settings and frame clocks.

Bounds: two processed dimensions (safe integers1..65535), five fixed EXIF scalar
fields, one orientation1..8. Positive focal length<=100000mm, equivalent35mm
unsigned-short1..65535 with0 explicitly unknown, still exposure duration<=86400s.
These are decoder/resource policy, not evidence of phone limits or camera truth.
No coercion of strings/rationals/boxed numbers, no getter execution, unknown input
enumeration, arbitrary nested copies or input freezing. All source fields remain
unattested and no photo-derived value becomes a video-frame measurement.

Twelve authored Node controls are prepared but **not run/imported/syntax-checked**
while the parent V4 verification holds CPU. After an explicit parent lease:

```sh
node --test experiments/camera-metadata-priors/priors.test.cjs
```

This would test only original software policy using authored objects, not native
Go, camera availability, actual EXIF key population, sensor optics or calibration.
Source pins and bounded acquisition accounting are in source-pins.json; the
separate report is docs/research/camera-metadata-priors.md. Nothing is wired to
an app, archive, provider, QR, publisher or deployment in this checkpoint.
