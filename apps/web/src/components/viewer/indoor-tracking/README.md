# Optional browser WebXR pose provider

`createWebXRProvider` is an executable browser lifecycle adapter, not a sensor
accuracy qualification. Call `start()` directly in a user gesture. Its separate
`probe()` can run before the gesture; awaiting a capability probe inside the
gesture before requesting a session can lose transient activation.

The adapter requests `immersive-ar` with required `local-floor`, creates an
XR-compatible WebGL context and `XRWebGLLayer`, and clears a transparent layer
each XR frame. When `overlayRoot` is provided it requests DOM overlay and ends
the session with an explicit unsupported result if the browser does not grant
that feature. Actual-viewer integration needs the overlay to operate page fixes
and audio controls while AR is active. The adapter reads metric viewer position,
not camera pixels, customer plans, depth or scene images; it uploads nothing.

Availability is capability-driven. Some Android Chrome/device combinations
support immersive AR and DOM overlay; that does not qualify all Android phones.
An iOS browser without `navigator.xr` reports unsupported. This adds no native
build, Apple signing requirement, SDK, service or subscription.

## Position and time contract

Local-floor coordinates are metres. The output plane is `x, -z` with positive
physical up `y`, hence `right-handed-up`. The browser floor origin is not a
building floor identity. Output is always conditionally qualified, with unknown
provider error and native build ID. Emulated positions are limited; null or
nonfinite positions invalidate the last pose as lost. A reference-space reset
invalidates the previous pose and increments the frame epoch. Provider instance,
session and callback sequence distinguish adapter identities; callback sequence
is never presented as a native camera capture frame ID.

**XR rAF callback time and pose prediction time are separate.** The current
primary spec invokes the callback with current high-resolution `now`; the
optional exposed `XRFrame.predictedDisplayTime` describes expected display time.
The adapter retains both separately and captures actual `performance.now()`
receipt at callback entry. A finite exposed prediction uses clock semantics
`prediction`. Only an explicitly supplied engine `timeOriginPerformanceMs`
allows subtraction into session time. Its mapping error zero means an exact
same-clock conversion, not a pose prediction error bound or acquisition time.

When a browser does not expose finite `predictedDisplayTime`, position remains
conditional with a `receipt-only` clock and null source-time mapping/error.
Neither rAF time nor receipt is relabeled acquisition. A consumer must opt into
any use of these receipt-timed poses explicitly; receipt age cannot bound the
age of the underlying acquisition. Strict consumers can reject them. Prediction
and receipt have distinct clock IDs to prevent a future prediction watermark
from blocking immediate tracking-loss invalidation. Receipt-only lifecycle loss
also has its own stream ID, so a coarsened equal receipt timestamp cannot block
the first invalidation. All declare the same raw browser performance origin
in metadata. No phone yaw or walked direction is
derived. Session/GL loss, visibility loss and stop preserve unknown/lost states.

## Primary source inspection

Read directly without a research service on 2026-10-16 UTC (October 15 ET):

| Primary source | Served identity | Observed SHA-256 |
| --- | --- | --- |
| [W3C current TR](https://www.w3.org/TR/webxr/) | June 9, 2026 CRD; revision `f19a6dd3a0136a2a16fbaf368cfd8563a6af0dcb`, 1,529,653 bytes | `9084c0f40f37edfa40ea3857c234012815d1f4ee86517e9251f139ff31be0bd8` |
| [Editor repository rendered draft](https://immersive-web.github.io/webxr/) | Served header says March 31, 2022, but revision meta is the same `f19a6dd…`; 1,529,851 bytes. Header alone is not a browser implementation version. | `5c57ef3cb1205cf7268050b361ed4f7c3bd2542c592d8fbdd64e22c44e2dbd6d` |
| [Pinned older TR](https://www.w3.org/TR/2022/CR-webxr-20220331/) | March 31, 2022 CR, 1,274,969 bytes; also contains `predictedDisplayTime` | `6930affbe678e78e2638216bbf63a9c471ec3776dc34e084c958e73ab5d56582` |

The current TR's animation-frame algorithm says “Let now be the current high
resolution time” and “Invoke entry with « now, frame »”; its XRFrame section
defines `predictedDisplayTime` separately. Source text is evidence for adapter
semantics, not proof any particular installed browser exposes the property.
Runtime detection preserves absence. Relevant anchors:
[XR animation frames](https://www.w3.org/TR/webxr/#xr-animation-frames),
[XRFrame](https://www.w3.org/TR/webxr/#xrframe),
[reference spaces](https://www.w3.org/TR/webxr/#xrreferencespace),
[DOM overlays](https://www.w3.org/TR/webxr-dom-overlays-1/).

Tests fake the browser and WebGL lifecycle only. They establish cancellation,
cleanup, event contracts and coordinate conversion, not physical tracking
accuracy, device compatibility, camera permissions, drift, depth or floor
identification. Real hardware behavior remains unqualified.
