# Source-only still-camera metadata priors

Frozen before new source acquisition or decoder execution. Scope is the already
installed expo-camera57.0.6 / expo-gl57.0.2 source, matching published pins, and
free Apple/Android/W3C primary API documentation. Installed JS/package source is
not an attestation of the owner's Go binary or a hardware observation.

Reuse existing public caches first. Any new public response body is bounded to
512KiB per request and 1MiB total (including discarded prefixes); at most eight
requests, <=10s per request, no SDK/archive/model download. Record every URL,
bytes/hash and failure without putting upstream full bodies into Git. Do not
read, capture or upload any customer image/photo/EXIF. Source/document bodies
stay in a separate /tmp cache. No billed search or service.

If useful, implement a dependency-free original constant-field decoder for
native CameraCapturedPicture metadata only. Never retain URI/base64/GPS/device
make/model/IDs/serials/dates/full EXIF. Accept finite numerical scalar metadata
through a fixed allowlist; missing, invalid, zero-unknown and observed remain
separate. Still focal length/equivalent35mm/exposure duration/orientation are
prior-only observations. Still crop/processing, video lens/zoom/stabilization,
source acquisition, native frame ID, video K/distortion, camera-IMU extrinsics
and clock mapping remain unknown; no provider pose or calibrated video output.
Web CameraCapturedPicture.exif is a track-settings dictionary, not native EXIF.
Reuse existing browser capture metadata contracts rather than duplicating them.

Prepare authored controls for platform aliases, zero-unknown35mm, malformed and
coercible values, hostile/accessor/prototype inputs, no sensitive copies, no input
freezing/mutation, still/video dimension distinction and persistent unknown K /
exposure pairing. No code import, test, native, browser, camera, replay, build or
app/lab/QR/publisher change while root's V4 verification holds CPU. Execution
requires a separate parent release; source-only findings are not device proof.
