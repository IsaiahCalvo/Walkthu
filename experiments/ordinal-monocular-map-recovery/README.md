# Old-map camera-gauge recovery

Opt in with `createStreamingCameraRecoveryOwner(options)` from the streaming
tracker module. `accept(ownedFrame, {width,height,data: Uint8Array})` consumes the
current grayscale software image alongside its exact existing feature packet.
Pixels and points are passed synchronously to the licensed checksummed ORB
extractor; this binding is caller-declared, not native acquisition attestation.
Null images allow ordinary tracking but cannot create descriptor archives.

The original tracker remains sticky lost. An independent frame owner continues
checking exact model/source/processing/clock/monotonic mint provenance. At most
two archived keyframes retain eighty descriptor/map associations each, hidden
behind unforgeable local tickets. Old map points were triangulated/independently
verified before the current request. Descriptor candidates are tested by the
unchanged fixed-map PnP solver, then only its supported fresh IDs are bound to
the old points for future frames. Birth/check points never authorize their own
pose. Different plausible keyframes must agree; unsupported candidates abstain.
No map coordinates, seed setter, old ID reuse or automatic original-owner reopen
is exposed. Close/reentry/source failures withdraw tickets and stop publication.

Results are conditional software camera gauge, with an explicit recovery epoch
and unfilled lost gap. Metres, physical up/floor, walking direction, native
capture identity, calibration and physical revisit fix remain unknown. This is
experimental pipeline code; no real phone recovery or product mount is claimed.

The limit is two keyframes of at most eighty descriptors each (160 archived
associations total), as required by the owner of this implementation lane. Each
current frame and PnP input remains capped at eighty. Genuine mapped IDs alone
enter checkpoints; omitted unmapped observations cannot influence recovery.
Authored raster patch fixtures exercise plumbing and analytic geometry, not
physical photometry, device calibration, or real image recovery accuracy.
