# Executed portable non-AI visual-feature frontend

An original reusable JavaScript module now calls genuine pinned JSfeat image
conversion, FAST features and forward/backward Lucas–Kanade tracking. The result
is a camera observation frontend toward the free iPhone path, not a metric pose
provider. It can be imported into a browser or Metro application; only its tests
and source verifier use Node APIs. No application, shared tracking contract,
phone QR, backend, production configuration or customer recording changed.

## Frozen input contract and source rights

The experiment lives in `experiments/visual-features` on isolated branch
`feature/indoor-visual-features`, base `ce40de8`. Before its image tests, the method
and parameters were written to `protocol.md`, SHA-256
`aaa77d1e6bd5f0913c7f8e75d1bf9389249b15c7e16089847fa21dbff2445435`.
The tests assert this hash. No real dataset imagery was acquired or evaluated,
and no parameters were changed in response to those authored results.

JSfeat source is pinned at
[`4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3`](https://github.com/inspirit/jsfeat/tree/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3).
The source repository explicitly grants MIT rights, including commercial use
with notice retention. Only core namespace/structures/cache, imgproc, FAST, LK
and CommonJS export are included. Unrelated qsort/math, YAPE, ORB and detector
modules from the large build are excluded. All included source bytes/comments
are retained untouched and checked by SHA-256 against the manifest. The bundle
is an exact concatenation, not an upstream function replacement or mock.

Retained notices are the root MIT grant and all embedded authors/provenance
comments, plus [OpenCV 2.4.13.7's BSD license](https://github.com/opencv/opencv/blob/2.4.13.7/LICENSE)
and the complete historical [LK Intel permissive notice](https://github.com/opencv/opencv/blob/2.4.13.7/modules/video/src/lkpyramid.cpp).
These historical files document the selected rewrite's named lineage, not an
invented exact upstream commit for JSfeat's rewrite. No contrary noncommercial
or GPL term was found in these included sources. No unrelated image models,
learned weights or dataset terms are adopted. Original wrapper code has its own
MIT grant; source/data rights remain separate.

## Actual API and outputs

Import `{ VisualFeatureTracker, VISUAL_FEATURE_CONFIG }` from `tracker.js`.
`new VisualFeatureTracker().accept(frame)` accepts gray8 or RGBA8 owned/copied
pixels, dimensions/stride, explicit source frame/epoch/image-transform identity,
required receipt clock and optional separate presentation/media/capture clocks.
Clock fields are flat primitives with explicit id/epoch/value/unit. The adjacent
`tracker.d.ts` declares the readonly frame, clock, result, quality and track API
without `any`. Missing
capture time and missing native frame identity remain unknown. Source-reported
native IDs never become hardware-verified IDs; a JS ordinal is labeled only as
a read attempt. Stable coordinate `frameId` is separate from optional
`callbackFrameId`/`callbackSequence`, which are preserved in provenance and never
used as spatial context or native capture IDs. A regression confirms changing
callback IDs do not reseed the coordinate frame. `reset()` discards tracking context.

The original fixed wrapper selects at most 80 score-ranked FAST points with an
8 pixel spacing, builds three levels and checks genuine LK forward/backward
agreement at a 1 pixel gate. At least eight tracks and half the previous points
must survive. Receipt gaps greater than 250 ms, malformed data/clocks, clock
rollback, epoch/frame/transform/dimension/clock-domain change and feature loss
invalidate the previous image/features. Configured image/memory limits are
engineering budgets, not claims about phone sensor limits. No unbounded trace
history or per-epoch map is retained.

Output is unknown/seeded/tracked with pixel correspondences, forward/backward
error, quality counts/ratios and copied source provenance. `coordinateUnit` is
pixels. Acquisition qualification stays unknown. Metric pose and signed walking
heading are always null; walking state remains unknown. These counts are
availability/consistency diagnostics, not calibrated probabilities or position
uncertainty.

## Executed authored controls

Commands executed in the isolated checkout:

```sh
node experiments/visual-features/verify-sources.js
node --test experiments/visual-features/test-tracker.js
git diff --check
```

**All 20 tests passed.** The verifier checked ten source/notice artifacts and the
85,279-byte exact vendor concatenation. Tests use actual upstream calls with
hand-authored deterministic pixel patterns and no training data/model. The
result file preserves derived aggregate controls only:

| Authored control | Result | Retained / previous | Interpretation |
| --- | --- | ---: | --- |
| 3,2 pixel translation | tracked | 45 / 45 | Median pixel residual 0.00023254014059643816 |
| 0.03 rad image rotation | tracked | 41 / 45 | Track retention only; no pose/heading accuracy claim |
| +20 intensity exposure shift | tracked | 39 / 45 | One controlled photometric change, no general robustness claim |
| Identical pixels, native identity unknown | unknown | — | Fresh capture cannot be established from repeated bytes |
| Identical pixels, distinct source-reported native IDs | tracked | 45 / 45 | Zero pixel flow, not stationary-person truth |
| Texture removed | unknown | 0 / 45 | Forward-only LK returned 39 flags; backward/quality gates rejected all |

Other executed checks cover padded/color RGBA conversion against the genuine
grayscale function; copied pixel/clock provenance; malformed buffers/dimensions;
gaps and exact gap boundary; media/presentation/capture rollback; epoch/frame/
transform/dimension changes; snapshot and prefix immutability; repeated native
IDs; retained-state bounds and explicit reset. New-feature seeding uses genuine
FAST, so these are more than fixtures of a stand-in detector.

Two development failures are preserved as useful findings. The first gap test
mistakenly called a 241 ms gap greater than the declared 250 ms gate; only that
fixture was corrected to a 251 ms gap. More importantly, the causal-prefix test
found source-dependent nondeterminism in pinned FAST: it writes candidate slots
starting at one, then reads an unwritten zero slot from recycled scratch. The
same image produced 48 seeds before unrelated upstream operations and 45 after.

The original wrapper now calls the exposed upstream `cache.allocate` before
seeding so scratch is zero-initialized. Vendor bytes remain untouched. A poisoned
scratch regression and fresh-prefix equality test pass after this change. This
is integration hygiene, not threshold tuning; it adds allocation cost that must
be measured on the actual phone. Counts reported above use the deterministic
corrected wrapper, not the unstable first run.

An independent read-only audit then exposed two clock-history defects: optional
numeric clock 100 → null → 99 could hide rollback, and a receipt at 200 with bad
pixels was rejected before advancing the previous receipt at 100, permitting
later receipt 150. The wrapper now keeps one numeric watermark per clock slot,
retains it across absent/unknown values and advances structurally valid clock
observations before pixel-buffer validation. Unknown clock values clear features;
a wholly absent optional identity reseeds context without deleting its prior
numeric watermark. Reappearing older time is rejected. Explicit identity changes
replace only the corresponding slot, preserving constant-size state rather than
an unbounded map of historical clock epochs.

Three new regressions reproduce both failures, including whole-clock null and
undefined interruptions. All 20 tests, source verification and strict declaration
typecheck pass after the correction. The frozen protocol and derived control
aggregate hashes remain exactly unchanged; no feature threshold or vendor byte
changed. No root integration source was edited by this fix.

## Limits and next executable step

No real camera images, ground-truth pose, phone/Hermes execution, lens calibration,
intrinsics/extrinsics, camera-to-IMU timing or motion accuracy were tested. Image
translation residual is not indoor tracking accuracy. Repeated scenes, occlusion,
rolling shutter, strong blur, large motion and moving objects still need broader
independent controls and permitted real imagery. A textureless or covered camera
must remain unknown. The same phone can move in the user's hand while the person
stays still; tracks must not automatically authorize walking or displacement.

The parent can now connect this module to the bounded browser camera leaf, using
its explicit clocks and nativeFrameId null. The input is local pixel arrays;
there is no need to upload camera/customer imagery or wait for another owner
walk. First cloud integration should test actual camera-leaf frames and resets;
a later small pinned RGB-only sequence may report track counts/loss without
claiming physical pose. A separate monocular geometry backend is still needed
for camera pose and scale; this module does not substitute homography or image
flow for metric odometry.

The native Expo Go camera path and its missing acquisition-timestamp contract
are documented separately in `expo-camera-motion-next.md`; no native module or
paid build was introduced here. Tests and source verification passed on Node;
that is not a Hermes performance result. The bounded experiment uses plain JS
and typed arrays, with no WASM or DOM requirement in the tracker itself.

## Exact source identity

All source URLs, lengths and SHA-256 values are in
`experiments/visual-features/vendor/sources.json`. The selected vendor bundle
SHA-256 is
`a98e8a339fe7b9557efd9ba29a3998ba8c99ca0c24333fc190f0935951ecbb97`.
JSfeat root license SHA-256 is
`20c20cb25e05181e3b6c7d68814a3484858422d6fb3745a3a75787256d30cc72`.
All downloads were anonymous small primary-source files, each capped at 500 KB;
no paid service, account, outreach, customer document or large model download.
No raw imagery or real coordinates are included in Git.
