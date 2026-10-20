# Optional browser camera gauge in the actual viewer

The panel explicitly starts local camera capture and sends actual frontend associations to an owned browser Worker. Geometry, the map, opaque fix tickets and registration stay in that Worker. The default/native provider remains separate. Browsed pages and annotations never select a physical floor or move this camera estimate.

`kernel/sources.json` and `processing-id.mjs` identify **only the derived geometry kernel**. The graph now reuses the two original repository JSfeat vendor bodies through explicit relative import aliases; the manifest pins those exact external bodies. It does not attest the camera source, feature frontend/adapter, controller or Worker wrapper. Source guards separately pin the full tested bodies. The derivation preserves every numerical body exactly; only the browser owner's protocol/receipt identifiers and the explicit vendor import specifiers differ from the frozen Go graph. Original clock/frame/transform metadata stays in the full browser sidecar. The solver's receipt endpoints are the original browser receipt point, never an invented acquisition/readback interval. Experimental intrinsics and physical up/scale remain unqualified.

One delivered request is in flight. Busy raw callbacks still pass through the frontend and adapter; skipped worker deliveries keep their original callback ordinals. A response may authorize a fix only for the latest Worker-accepted sample within 1 second of its original same-realm browser receipt, with no newer request delivered and unchanged source, owner, asset and physical level. Busy-dropped callbacks do not alone disqualify that recent sample. This is a causal bounded-age policy, not proof of current physical ground truth or the latest raw camera frame. The Worker also adds its own elapsed time conservatively before consuming its private ticket. UI calls it a recent experimental estimate; accuracy is unknown.

An initial manual location cannot retrospectively attach to a future camera pose. A physical-level change withdraws the ticket; unchanged level is a no-op. Three later well-separated current confirmations on one exact page revision may establish a conditional plane, after which a later actual solved pose may project onto that page. Page adjacency has no metric role. Asset mismatch hides the marker synchronously. Source loss, resize, owner change, bad clocks, stale responses and permission denial withdraw the camera estimate without stopping audio.

## Supported initialization and bounded recovery

The v4 kernel admits an initializer with at least24 RANSAC inliers to the existing
refiner before applying the final ratio. Accepted poses must still converge and
pass the final whole-original-cohort count/ratio, reprojection, spread, finite,
gauge/depth and rotation checks. This changes initializer admission, not the final
acceptance threshold. The manifest freezes originals at cbc4cf671078a736034bf766f4117c6c41ea585e.

The runtime now explicitly selects bounded private-map recovery on initialization
and restart. An eligible RANSAC support miss retains only private associations and
fixes for at most two additional observed inputs within1000ms of the last genuine
accepted PnP receipt. A gap publishes no pose, ticket or projection; recovery needs
a fresh accepted solve. Absence still validates original ingress/lineage. Expiry,
feature retirement or other terminal failure closes the old plan and fixes before
a fresh map. These limits never establish physical scale or walking direction.

Twenty-eight Node runtime controls pass, including inverse/source/license proofs,
registered-projection withdrawal/recovery, absence, retired IDs and deadline loss.
See docs/research/map-miss-retry-integration-20261020/browser-integration-controls.
The positive eleven-pose fixed-window result uses authored cloud camera images;
public nominal601 still yields only one pose. Actual browser capture with this
version and physical walking accuracy remain unqualified.

## Recorded checks

`checks/results/runtime-v1-red` and `runtime-v2-diagnostic-red` preserve the genuine first failures. The second exposed authored projected points outside the declared image, which the unchanged source owner correctly rejected. The fixture was corrected and now asserts all projected image bounds; no thresholds or runtime numerics changed. `runtime-v3-pass` records 8/8 actual authored direct-runtime controls, 2.12s external Bash time, source pins held and no surviving owned Node group. They exercise real seed/PnP, three private fixes and a later plane projection, stale/wrong-page/source/loss rejection and explicit ordinal gaps. These controls do **not** qualify actual camera pixels, real Worker transport, emitted Next assets or phone accuracy. Those require their separate actual-browser evidence.

`checks/results/vitest-v3-pass` records 9 files / 201 tests passing in 24.66s external Bash time, with 1002 source pins held and no surviving owned process group. The actual panel test uses the real numerical owner behind explicitly mocked transport, renders the later three-fix marker, keeps physical capture during page-link focus and rejects asset/readonly changes. Capture tests use the actual frontend with authored pixels and validate default640 versus explicit320, portrait scaling, source-before-frame construction and resize epochs. Controller tests include fresh slow responses with busy drops, >1-second rejection, pending/new-level invalidation, source-generation and bad-clock withdrawal. Native and archive regressions pass. The earlier Vitest harness/cache and incomplete sparse-checkout failures are retained separately; their failed suites are not counted as successful tests. Actual Next/Turbopack Worker emission and real browser loading remain a separate required qualification.

## Lint and distribution correction

The independent integrated lint failure is preserved in `checks/results/lint-v1-integrated-red`. The panel now measures marker DOM geometry only inside external controller events and the existing 200ms poll. Rendering consumes normal scoped presentation state and prop-only owner/readOnly/asset guards. Closing a controller publishes its real withdrawal before detaching, so a same-owner readonly-to-editable roundtrip cannot revive an old point. No synchronous effect reset or ref read during render remains.

Instead of editing original third-party bytes or disabling lint rules, four derived import specifiers reuse the original `experiments/ordinal-monocular-vo/vendor/jsfeat-linalg.cjs` and `experiments/visual-features/vendor/jsfeat-selected.cjs`. The frozen-base generator records every inverse and validates their exact bodies. `license-notices.mjs` contains all nine unique complete retained MIT/BSD/license notices plus source paths and SHA256 values. The Worker entry installs them as the immutable `globalThis.walkthuBrowserGaugeLicenseNotices` array, so production bundling must retain the referenced text. Actual emitted-script/license checks remain the browser qualifier's responsibility.

Fresh checks: `runtime-v5-external-vendor-pass` records 9/9 genuine authored numerical/source/license controls (2.21s), `vitest-v4-presentation-pass` records all 201/201 actual capture/controller/panel/native/archive tests including owner/readOnly roundtrip regressions (22.71s), and `lint-v2-fixed-pass` records actual lint over 34 owned source files with zero errors and five warnings in exact derived geometry/ORB bodies (13.56s). Source pins held, OOM counters remained zero and owned process groups exited. The earlier ninth-control test mistake (identical descriptor redefinition is legal JavaScript) is preserved in `runtime-v4-notice-control-red`; the corrected control verifies the immutable property descriptor and rejects actual reassignment. No numerical thresholds or source math changed.
