# Free iPhone native WebXR hosts: source and distribution audit

Checked 2026-10-16 against Walkthu `907f8eab602c102c35747206ad0a9a1d78c3b4bb`.
This is public source inspection plus execution of original JavaScript methods
with authored inputs. No iPhone, App Store installation, native build, browser
integration, physical measurement, paid service or deployment was used.

## Decision

**A current, free-download, open-source native iPhone host route exists in the
US Apple catalog. It is not yet a compatible or qualified Walkthu provider.**
HelloXR and iQ3Connect XR Viewer accept arbitrary web URLs and bridge real
ARKit world tracking into `navigator.xr`. Server-hosted Walkthu JavaScript can
therefore change without producing our own signed native binary. This is an
alternative distribution investigation, not an Expo Go module or an update to
the stable phone lab/QR.

However, the exact current public bridges have reproducible transform and DOM
overlay problems, an emulated floor offset, and missing standard tracking-loss,
visibility and origin-reset information. The existing provider cannot safely be
called compatible unchanged. Free distribution is no longer the demonstrated
blocker; bridge correctness, lifecycle provenance and actual device execution
remain unresolved. None of this establishes a reliable arbitrary-carry walk.

## Current catalog and pinned source

Apple's US lookup returned Mozilla's known app ID and its software search
returned the other rows. Store evidence is positive, not an absence-of-results
inference. Advertised price zero establishes free download in that storefront,
not global availability, successful installation, or a guarantee about future
prices. No store binary was acquired and no source-to-store attestation exists.

| Host | Apple US listing | Listed version / release / minimum iOS | Source state and license |
| --- | --- | --- | --- |
| [HelloXR](https://apps.apple.com/us/app/helloxr/id6757726359) | William McFadden; USD 0 | 1.4 / 2026-06-14 / 16.0 | [wem-technology/ios-webxr `f97636f`](https://github.com/wem-technology/ios-webxr/tree/f97636fee3698e5ed2958866e9e65a904ac41b07), unarchived, last push 2026-06-13; root Apache-2.0; bundled bridge retains MPL-2.0 / Apache / MIT notices |
| [iQ3Connect XR Viewer](https://apps.apple.com/us/app/iq3connect-xr-viewer/id6742233107) | iQ3Connect Inc.; USD 0 | 3.0 / 2026-07-09 / 17.6 | [iQ3ConnectXRViewer `aa7421d`](https://github.com/iq3connectdev/iQ3ConnectXRViewer/tree/aa7421d9a13d8620afb7861c1365f45bbae534dc), unarchived; MPL-2.0; bundled third-party notices retained |
| [Mozilla WebXR Viewer](https://apps.apple.com/us/app/webxr-viewer/id1295998056) | Mozilla Corporation; USD 0 | 2.0 / 2020-05-29 / 12.0 | Native `mozilla-mobile/webxr-ios` is archived and explicitly **deprecated/version 1**, not the shipped v2 source. V2 was based on Firefox iOS's `webxr` branch. JS `MozillaReality/webxr-ios-js` archived/inactive, MPL-2.0 |
| [XR Browser](https://apps.apple.com/us/app/xr-browser/id1588029989) | Anthony Rowe; USD 0 | 1.0 / 2021-12-11 / 12.1 | `conix-center/XRBrowser` redirects to [arenaxr/XRBrowser `8159a23`](https://github.com/arenaxr/XRBrowser/tree/8159a23e5d3a2dd0bc3fbda1738297180146d435), MPL-2.0, unarchived but last push 2021-12-10; legacy toolchain README |

The iQ3 repository metadata's `pushed_at=2026-10-13` is **not** evidence of an
October code release: its resolved tip commit has committer date
2026-07-09T17:50:09Z, preceding the listed v3 store release. HelloXR's tip
commit message is only a funding-link change. A recent metadata field alone
cannot qualify maintenance or identify the delivered native binary.

[Brrrowser](https://apps.apple.com/us/app/brrrowser/id6747417026) is another
positive free listing (2.2 / 2026-01-28 / iOS 16.6). HelloXR's README lists it
under “Used By”; that does not prove which source/revision its binary contains,
so it was not promoted to another independently audited host. Needle Go and
other vendor-specific listings were not treated as proof of an unrestricted,
open-source, free arbitrary-URL runtime.

License links: [HelloXR LICENSE](https://github.com/wem-technology/ios-webxr/blob/f97636fee3698e5ed2958866e9e65a904ac41b07/LICENSE),
[NOTICE](https://github.com/wem-technology/ios-webxr/blob/f97636fee3698e5ed2958866e9e65a904ac41b07/NOTICE),
[iQ3 LICENSE](https://github.com/iq3connectdev/iQ3ConnectXRViewer/blob/aa7421d9a13d8620afb7861c1365f45bbae534dc/LICENSE).
Do not relabel the HelloXR polyfill as wholly Apache: its header explicitly
retains Mozilla MPL coverage. This audit stores no upstream source in Git;
the harness reads checksummed external text files with their notices intact.

## Arbitrary hosting, QR, permissions, privacy, offline limits

HelloXR's [README](https://github.com/wem-technology/ios-webxr/blob/f97636fee3698e5ed2958866e9e65a904ac41b07/README.md#usage)
says to enter a compatible page URL. `ContentView.navigate()` accepts URLs and
`ARWebView.updateUIView()` calls `webView.load(URLRequest(url: url))` without a
vendor-domain allowlist, account, purchase or license check in that path.
Its full-app browser is the source-backed route. The App Clip's
`handleUserActivity` extracts a `to` query parameter; universal-link/App Clip
association, geographic access and invocation were not verified. Do not claim
an arbitrary existing Safari QR automatically opens this host.

The iQ3 [privacy statement](https://github.com/iq3connectdev/iQ3ConnectXRViewer/blob/aa7421d9a13d8620afb7861c1365f45bbae534dc/PRIVACY_POLICY.md)
explicitly says no account login is required. `WebController.loadURL` accepts
arbitrary HTTP(S); the built-in QR scanner returns decoded strings to that
loader. Its App Store release notes positively advertise QR scanning and tabs.
`wxrv` is registered in Info.plist; the open-URL handler reconstructs an HTTPS
URL. That handler uses a fixed suffix index and shares a scheme with older
viewers, so a new deep-link/QR is not a verified launch contract. Its internal
QR/URL entry provides the narrower source-backed path. Ordinary Safari does
not gain WebXR from any of these apps being installed.

Both require camera/ARKit permission and a page-initiated XR session. HTTPS and
a direct user gesture remain required by Walkthu. Neither native host installs
custom modules into stock Expo Go. Do not request raw camera/computerVision,
world meshes, geolocation or microphone merely to receive pose. iQ3's bridge
has distinct world/camera authorization modes; runtime denial and reduced
permission must remain explicit. Native permission acceptance does not prove
tracking quality. HelloXR's request handler reports world/webXR access true
without forwarding camera tracking quality; OS camera failure handling is not
proved by that response.

HelloXR's public policy says it collects no user data. Its inspected shell,
coordinator and polyfill have no paid-service gate or observed upload path;
README mentions Eruda injection, but the inspected WebView source does **not**
implement that advertised injection. This is not a binary privacy audit.
iQ3's `AnalyticsManager` has telemetry calls commented out although AppDelegate
sets its usage-data preference true. More concretely, its current
`ViewController.fetchFavicon` makes a Google favicon request containing the
visited **hostname** by default. That is an external metadata disclosure, not
a customer-plan/image upload. Its privacy statement also describes optional
geolocation-service use. No customer content was opened in either host here.

Server-hosted JS updates load by navigation/reload using the same hosted URL;
cache freshness must be checked. This does not promise full offline operation:
iQ3 loads URLs with `reloadIgnoringCacheData`; its policy permits caching but
makes no offline asset guarantee. HelloXR uses a default URLRequest, also not
an offline guarantee. Neither inspected shell implements a complete offline
Walkthu asset package. App/browser caches, expired signed URLs, authentication,
WebKit storage retention and cold restart remain to verify. Installed native
ARKit itself needs no paid cloud solver, but that does not make remote pages
available without network.

## Exact API compatibility with the actual viewer

Walkthu's actual panel passes its nested `walkthrough-viewer` element as
`overlayRoot`. `webxr-provider.ts` requests `immersive-ar`, required
`local-floor`, optional `dom-overlay`, then rejects a missing overlay, requires
XR-compatible WebGL, reads `frame.getViewerPose`, and invalidates on standard
reference reset, hidden visibility, session end and GL context loss.

Both pinned public polyfills support the method names and feature strings,
patch `WebGLRenderingContext.makeXRCompatible`, install `XRWebGLLayer`, and set
`session.domOverlayState={type:'screen'}`. The problem is not merely missing
`navigator.xr`. The following inspection applies to both unless stated.

| Contract | Exact bridge behavior | Implication |
| --- | --- | --- |
| Native pose | Hello `ARWebCoordinator` starts `ARWorldTrackingConfiguration`; iQ3 uses ARKit world tracking. Native code emits `camera_transform=viewMatrix.inverse`; no arbitrary scale estimator is inserted | Actual native metric 6DoF source architecture, not gyro-only yaw. Hardware and drift remain unqualified |
| Transform | `ARWatcher.handleARKitUpdate` sends `_cameraTransform` into `setBaseViewMatrix`, which copies it into `_headModelMatrixInverse` then inverts into `_headModelMatrix`; `XRFrame.getViewerPose` consumes that through `XRSpace` | Reproducible full-path inversion: pure authored yaw at fixed native world position changes reported position. Not correctable by one fixed two-point registration |
| `local-floor` | `_stageMatrix` is identity with element 13 hardcoded to 1.3; reference transform returns it, without a sensed floor | Relative vertical changes remain distinct from physical floor elevation/identity. This is not floor detection |
| Overlay | `onBaseLayerSet` hides each body child unless `_domOverlayRoot.contains(child)` | A nested viewer root cannot contain its ancestor body child. The app can disappear despite `domOverlayState` claiming screen support |
| Pose quality | `getViewerPose` constructs `XRViewerPose(...,false)` unconditionally | `emulatedPosition=false` does not establish normal native tracking. Reusing a matrix still yields nonemulated pose |
| Native tracking | Hello coordinator does not emit `ARCamera.trackingState` or interruption/reset events. iQ3 native tracking handler updates native UI; `didChangeARTrackingState` exists on WebController but is not called by that handler; `ARWatcher` does not override its inherited empty tracking callback | The current standard adapter cannot detect these native quality transitions; subscribing to an unused JS callback cannot recover missing native evidence |
| Origin | No standard reference-space `reset` dispatch in either bundle; iQ3 can explicitly reset ARKit tracking and anchors | A new local origin can look like displacement. Must invalidate registration and require a new epoch; no preserved physical pose implied |
| Visibility | No `XRSession.visibilityState` implementation; legacy blur/focus exist for other XR presentations | Current standard visibility listener is insufficient for host background/interruption behavior |
| Timing | Neither bundle implements `XRFrame.predictedDisplayTime`; rAF uses JS `now()`; `_adjustARKitTime` may fall back to receipt `performance.now()` | Preserve receipt-only/source-time-unknown. Do not promote callback time into capture or prediction time |
| Stop | Hello `stopSession` pauses native AR and **reloads the web page**, including page-initiated stop | Bounded in-memory journal can be lost before export. Stop/pause behavior and local state flush need explicit host handling |

The inversion is a source execution result, not just matching method names.
The harness runs the entire original bundle in a Node VM with an appended
export hook, then uses its actual ARWatcher, ARKitDevice, XRFrame, XRSpace,
XRReferenceSpace, rigid transforms and matrix math. Only DOM primitives and
native matrices are authored. The nested-overlay failure executes the original
`onBaseLayerSet`; a body-overlay containment control remains visible.
Thirty assertions pass, zero hardware qualifications. The desktop user agent
intentionally prevents native startup; this is **not** a requestSession/GL or
phone test. Neither source method was rewritten to produce the finding. The original
returned `local` pose's full rigid inverse restores both authored native
matrices, providing a concrete correction control without qualifying hardware.

Apple's primary [world-tracking explanation](https://developer.apple.com/documentation/arkit/understanding-world-tracking),
[camera transform](https://developer.apple.com/documentation/arkit/arcamera/transform),
[gravity alignment](https://developer.apple.com/documentation/arkit/arconfiguration/worldalignment-swift.enum/gravity),
and [tracking-quality lifecycle](https://developer.apple.com/documentation/arkit/managing-session-life-cycle-and-tracking-quality)
explain native right-handed gravity/world frames and why low visual quality,
excessive motion, relocalization and interruption matter. Phone orientation
still is not walking direction. No browsed sheet, annotation or equipment node
becomes a physical location/floor from these signals.

## Next executable task and honest blocker

The next cloud task can implement and execute a **default-off host contract
adapter in an isolated experiment**, using both pinned original bundles and
the actual Walkthu provider lifecycle. No new native build or owner walk is a
dependency for these authored source checks:

1. Add an explicit host profile, not a generic relaxation of the provider.
   Retain current standard WebXR behavior and overlay guard. Record native app
   version as unknown unless observed; `_mozillaXRViewer` is shared by forks
   and is not an attested build fingerprint.
2. For this exact broken transform path, request **`local`**, not the emulated
   `local-floor`, and invert the returned full rigid transform to recover the
   native camera-world transform. Prove translation/rotation/combined-motion
   round trips and future/reset independence against original bundle math.
   Use a new explicit reference-frame ID, leave physicalFloorId/error unknown,
   and do not infer surveyed north or walking heading. Inverting a
   `local-floor` pose without removing its stage transform is incorrect.
3. Preserve actual UI by choosing a body-level overlay for this host or a
   fully reversible DOM adapter that protects ancestors; test actual nested
   viewer topology, pointer events, exit and restore. The source positive
   control demonstrates a possible fix, not tested Walkthu UI compatibility.
4. Add page visibility, legacy interruption/blur/end, clock rollback and
   missing-new-frame watchdogs; create new epochs across every detected
   discontinuity and flush bounded local records before host-triggered reload.
   Never call a timeout or displacement heuristic a substitute for native
   normal-tracking state or a missed origin-reset notification.
5. Keep output **diagnostic/unknown**, ineligible for metric registration,
   until the host supplies an auditable quality/reset contract. Hello's
   nonstandard `NativeARData` has transform and timestamp but no native
   tracking quality; iQ3's nonstandard world-mapping status is not
   `ARCamera.trackingState`. A webpage can fix math and DOM; it cannot invent
   missing native evidence. Prove absent-state, stale-matrix, interruption,
   reset and native-error controls cannot emit eligible motion.

For reliable admission, either a currently shipped host must be shown to expose
the missing quality/origin facts, or its existing native bridge must change to
forward camera quality, interruption, reset epoch and source identity. That
second remedy requires a **new signed host binary/distribution update**, not
an ordinary server JavaScript push. No vendor outreach, source install or paid
build is proposed or authorized by this note. Public method execution cannot
establish which bundle the App Store binary runs. A future available device
can characterize that binary separately, but no owner install/scan/walk request
is made and none is needed for the bounded next source task.

## Reproduction, provenance and retained failures

See `experiments/ios-native-xr-hosts/README.md`, `validation.json`,
`catalog-evidence.json` and `source-receipts.json`. Total fetched public HTTP
response bodies: **2,074,236 bytes**, below the 5 MiB research cap. The ledger
pins every successful response's URL, UTC receipt, length and SHA-256. All
native/image/video/trace downloads were excluded; even the README's 42 MB demo
was not fetched. Search responses were discovery only; claims above link to
primary publisher source or Apple catalog.

Retained failures: `MozillaReality/WebXRViewer` GitHub API returned 404; the
actual Mozilla repositories were positively resolved separately. Apple's old
world-alignment documentation path returned 404; the `worldAlignment-swift.enum`
path succeeded. The first VM harness attempt lacked `Event`; the second used
the wrong internal export name `XRRigidTransform` instead of
`XRRigidTransform$1`. Those harness setup failures preceded the final original
method executions, without edits to upstream methods. A reporting read after
the failed Apple URL also failed because no missing response file was created.
No full application checks were rerun: app/shared/lab files were not changed,
and the parent owns the active full verification process.
