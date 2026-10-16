# Explicit native capture output profiles

This plumbing preserves `diagnostic-160x120` as the default. An explicit
`IndoorCaptureSession outputProfile="tracking-320x240"` may request the larger
processing budget once a caller separately qualifies that input profile. The
name is a budget choice, not tracking availability or an accuracy statement.
BasaltIndoorSession, CaptureScreen, viewer selection and existing defaults are
unchanged. No candidate, physical calibration or hardware qualification is
established by this source change.

Both profiles use the original unrotated, cropped Y-plane center/floor sampler:
`scale=min(1,maxWidth/cropWidth,maxHeight/cropHeight)`, floored output dimensions,
then `sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth))` and the corresponding
Y expression. There is no upsample, rotation or invented square camera raster.
The bounds are 160×120 / 19,200 bytes / 25,600 base64 characters by default, or
320×240 / 76,800 bytes / 102,400 characters with the explicit profile. Original
raw camera dimensions, crop, strides, rotation metadata, clocks, native frame
and software epoch provenance retain their existing meanings.

The pinned Expo module API has `OnViewDidUpdateProps`, called after all props
are applied. The native view commits active/profile together there. Thus an
active-first initial batch cannot start the diagnostic profile before the
tracking profile arrives. Each acquired native Session stores its own immutable
profile. A profile change during an active acquisition retires that session,
blocks lifecycle auto restart and requires explicit inactive/active intent.
Invalid profiles fail closed. The normal React wrapper replaces its controller
on a profile change, stops/reset the old owner, removes the native view and
requires another Start. Pending old permission grants and callbacks cannot
start or update the replacement owner. No registration survives by this API.

Controller parsing requires the selected profile and its bounds. The shared
metadata normalizer independently admits only the two declared profiles, checks
the exact original isotropic/floored dimensions and native raster flags, and
retains all existing unknown hardware/geometry/clock authority. Legacy omission
retains the old diagnostic bounds; explicit null, accessors and mixed flags fail. Older native
envelopes without `outputProfile` are compatible only with the diagnostic
selection. An explicit tracking request cannot silently use such an old build.
Base64 decoding checks allocation bounds and canonical padding. The existing
Worker adapter/profile limit (512×480) and process request/encoded wire limits
(524,288 bytes) already cover the new 102,400-character pixel payload; they
remain finite and reject oversized complete packets rather than truncate them.
No Worker transport or algorithm is changed.

Authored controls cover original-default compatibility, the full larger frame,
exact source/receipt nanoseconds, selected-profile mismatches, dimension/byte
limits, invalid profiles, native prop order/lifetime, unchanged center sampling,
no upsample/rotation, active controller retirement and old permission grants.
They are not Android CameraX, native bridge, real-frame or tracking tests.

At source preparation all controls, type/lint checks and Kotlin compilation are
UNRUN pending root CPU coordination. Full root verify remains separately owned;
no production build, APK rebuild, public replay or profile promotion is claimed.
