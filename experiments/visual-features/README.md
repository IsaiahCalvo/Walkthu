# Portable pixel feature frontend

This original JavaScript wrapper calls genuine pinned JSfeat FAST detection,
image pyramids and forward/backward Lucas–Kanade flow. It emits pixel tracks and
quality/lifecycle states, never metric pose or walking truth. No AI, WASM, paid
service, native build or dataset is needed for its authored checks.

```js
import { VisualFeatureTracker } from './tracker.js';
const tracker = new VisualFeatureTracker();
const result = tracker.accept({
  width: 160, height: 120, format: 'rgba8', data: rgbaUint8Array,
  frameId: 'camera-source', epoch: 'explicit-session-epoch',
  imageTransformId: 'explicit-resize-and-axis-contract',
  receiptClock: { id: 'performance', epoch: 'document-epoch', value: receiptMs, unit: 'ms' },
  presentationClock: null, mediaClock: null, captureClock: null, nativeFrameId: null,
});
```

`stride` is optional row bytes; gray8 is supported. Input is copied. Receipt
clock is required; optional clocks retain distinct raw identities/units and may
be absent. Clocks use flat primitive fields including id/epoch/value/unit. No
acquisition mapping or native frame ID is synthesized. `nativeFrameId`, when
supplied, is source-reported rather than hardware-verified. Never substitute
`presentedFrames` or a JS loop ordinal for a native capture ID. Coordinate `frameId` must be stable across callbacks; optional
`callbackFrameId` and `callbackSequence` are copied as adapter observation IDs
only. `tracker.d.ts` supplies the readonly TypeScript API.

Output states are unknown/seeded/tracked. Tracks contain from/to pixel coordinates
and forwardBackwardErrorPx. Quality counts/ratios are not calibrated confidence.
Raw clock provenance is copied. All outputs keep acquisitionQualification
unknown, metricPose and walkingHeadingRad null, walkingState unknown.
`reset()` explicitly discards context. Only one previous image/pyramid and at
most 80 features are retained; upstream scratch pooling is bounded.

Run from repository root (Node standard library only):

```sh
node experiments/visual-features/verify-sources.js
node --test experiments/visual-features/test-tracker.js
```

Tests execute the actual upstream frontend, not mocks. They write only derived
`authored-results.json`. The fixed protocol is declared in `protocol.md` and its
SHA-256 is asserted. No real camera images or phone execution are represented.

The selected 85,279-byte CommonJS vendor file is an exact concatenation of seven
pinned source files. `sources.json` records exact source URLs/bytes/SHA-256;
`verify-sources.js` checks each source and bundle byte-for-byte. Keep
`vendor/JSFEAT-LICENSE`, original embedded notices, and historical OpenCV
BSD/Intel LK notices with redistribution. Wrapper code is MIT under `LICENSE`;
software rights are distinct from any future image dataset rights.

Pinned FAST has a scratch-slot initialization defect: prior pooled scratch can
affect feature seeding. The wrapper calls upstream cache.allocate before every
seed so buffers are zero-initialized, without changing vendor bytes. A poisoned
scratch regression and independent causal-prefix comparison exercise this fix.
This adds bounded allocation cost; no phone throughput claim is made.

Numeric source-clock watermarks survive unknown/absent optional clocks and bad
pixel buffers. A clock object with unknown value clears features; a missing
optional clock changes/reseeds context while retaining its previous numeric
watermark. A later older value cannot restart tracking. There is one watermark
per slot, replaced on explicit clock-identity change; no historical clock map.
