# Native camera in the actual plan viewer

The existing `IndoorTrackingPanel` accepts the native host alongside WebXR. The
real PDF renderer still supplies source-page geometry; only its explicit current
location tap can create a fix. Native events cannot select a physical floor,
change a page/asset, or submit a fix. Existing two-fix similarity registration,
physical-floor continuity, source eligibility and asset revision gates remain
unchanged.

The mobile entry imports `NativeViewerHost` from
`apps/mobile/src/features/capture/NativeViewerHost.tsx` with `viewerUrl`, `ownerId`
and `walkthroughId` from trusted app configuration/current data. `readOnly`
disables native transport. The URL must be HTTPS and point to the exact
`/walkthroughs/[id]` path. Root owns the CaptureScreen entry and WebView13.16.0
dependency; this leaf does not edit either.

The default provider offers one source choice per current web request:
`BasaltIndoorSession` (open-source camera motion) or the existing
`ArcoreIndoorSession` in `locationAuthority="external-viewer"` mode. Neither
camera mounts before that choice. Closing the request unmounts its source;
the native broker remains responsible for proving actual camera release before
another source starts. The native pane reports source readiness only. It receives no
plan dimensions or map-fix callback and constructs no duplicate location engine.
Starting camera permissions/service still requires its explicit native controls
and consent. No caller-supplied lease string bypasses the broker. An optional
render port supports authored seams; explicit null leaves the source unsupported.

Mobile Supabase authentication does not create a web cookie. The WebView permits
normal sign-in at the configured HTTPS origin's auth/home pages. It injects no
mobile token or cookie. Those pages get no provider descriptor. “Open walkthrough”
returns to the configured target with a fresh native host/navigation nonce;
the actual web viewer's current owner/walkthrough/editability must also match.
Other origins, schemes, public shares and other walkthroughs are blocked.
History API navigation is observed as well as document loads. Page/query/hash
changes within this walkthrough preserve the native request and registration;
auth/home or another walkthrough context retires it. A foreign document URL on
a bridge message also retires it before a navigation callback arrives.
All schemes reach the explicit navigation policy, preventing WebView's automatic
external-Linking fallback. File access, mixed content, popups and web media capture
are disabled. Rendering native ARCore is independent of browser camera capture.

Wire format is `walkthu-native-viewer/v1`, max32KiB per whole addressed packet.
Every message binds owner, walkthrough, navigation nonce, web engine session and
current start request. Each web pull has its own increasing ordinal/random ID;
the host forwards only the next current native callback, with no cached pose or
unbounded queue. Native raw clocks/envelope/diagnostics remain nested unchanged.
The engine receives a separate web receipt-only clock with mapping/error null.
There is no JS subtraction/offset conversion to native acquisition time.
The1000ms pull expiry is an explicit transport engineering limit at the existing
default receipt-age scale, not an owner performance requirement or physical
source-age bound. Timer/callback expiry does not establish source acquisition age.

Native session changes, nonincreasing raw source stamps/ordinals, stale grants,
old request callbacks, navigation, inactive/readonly viewers, backgrounding and
stop/loss retire continuity. New requests key a new native component mount; its
broker remains responsible for actual camera close before a later start. Stop or
resume does not silently restore an old registration. Unknown transport delivery
is not a successful pose; full-packet cap and injection failures retain loss.

The bridge admits the existing conditional ARCore SDK-plane source and the
owned observer-backed Basalt conditional output, with no reported accuracy or
native-build qualification. The Basalt producer performs the actual shared
solver/graph-lineage admission. Browser checks validate its bounded output
contract and current native input ownership; feature counts or convergence
alone do not supply a browser pose. Basalt's configured gravity model is an
explicit unmeasured assumption. Its source `frameEpoch` is retained, and a
backend world/profile/reactor or native source-scope change stops the request
and invalidates registration. It cannot disappear into a WebView request ID.
Native camera frame/clock/metadata scope and consumed derived-grid dependencies
remain in `diagnostic.sourceInput`, distinct from backend world identity.
An absent receipt timestamp-source stays absent/unknown; no native IMU clock ID
is fabricated. `actualBackendConsumedNs` describes consumed derived-grid
provenance, not proof of raw ABI-pop equivalence or physical time mapping.

The ARCore source's existing assumptions remain unchanged. Its physical up/clock accuracy
remain unknown; native SDK plane evidence and any bounded hold stay in the raw
diagnostics. Web receipt age is not acquisition age. All camera/IMU correlation
groups remain intact. No pixels, customer plans or files are requested from the
native source or uploaded by this bridge.

Checks use authored transport/Expo/WebView seams and the actual shared engine/PDF
tap path: first fix, separated fix, later marker, raw-clock retention, loss,
navigation, readonly and native component ownership. They do not qualify a real
WebView injection, phone camera, broker hardware close, native SDK accuracy or
physical clocks. Real APK/device and cloud viewer integration remain separate
delivery checks. The preexisting full application CI is not a pass for this new
source; root runs the combined gate after integration.

Initial bridge verification, before the Basalt extension: 19 provider controls, 4 actual viewer-panel controls,
13 existing panel controls, 13 host/transport controls and 8 host component
controls pass (57 distinct tests). The final SPA amendment reran all 21 mobile
host controls and all 17 panel controls. Full web/mobile TypeScript checks and
scoped web ESLint pass. Earlier setup failures (wrong Vitest cwd, missing local
dependency links), authored assertion/type errors and their corrected runs are
retained in the accompanying check evidence. No engine equations were changed.

The Basalt extension adds current input/context rejection, exact native provenance
retention and an actual-panel two-fix/worker-reset path. Its focused results are
recorded separately in `native-provider-basalt-checks/evidence.json`. These
transport/rendering controls do not execute the native estimator on a device.
