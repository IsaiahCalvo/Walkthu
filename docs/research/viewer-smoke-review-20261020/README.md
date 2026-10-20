# Viewer smoke lifecycle source review

Bounded source-only review of frozen `2bf2fc4931a4ec99f29e06c553a35571a13a8909`
in `/tmp/walkthu-mvp-delivery-20261020`. No application/test source changed and
no browser, solver or tests ran. Selected bodies are bound in
[source-evidence.json](source-evidence.json). Root reports the combined lifecycle
smoke test failed after 20,804 ms; the terminal error/stack is pending. Elapsed
duration alone does not establish a timeout or its cause.

The test is
`apps/web/src/components/viewer/walkthrough-viewer.smoke.test.tsx:571–588`:
three Link entries, a Draw tool selection, readonly/edit rerenders, then an
asset-ID replacement and final two-canvas count. Its only explicit await is
the final `waitFor` at line 586. No preview readiness, IndexedDB result, camera
permission or animation completion is a stated prerequisite for these exits.

| Transition/assertion | Actual source path and expected behavior |
| --- | --- |
| Draw tools click, overlay null at test 575–576 | `viewer-toolbar.tsx:505` calls `handleClick(drawTool.id)`; line 394 invokes `onToolChange`. `walkthrough-viewer.tsx:230–233` calls `pageLinks.exit(false)` before setting the tool. This is an actual tool selection, not merely a menu toggle. |
| Readonly, overlay and Link button absent at test 578–580 | Viewer line 215 passes `enabled: mode === "edit" && isActive`. `page-links/use-viewer-page-links.ts:81` makes `active` false during readonly render; line 88 invokes exit/restore afterward. `viewer-toolbar.tsx:492–588` renders the Link insertion inside the edit-only fragment. |
| Replaced asset IDs, overlay null at test 583–586 | Test changes both `active_asset_id` and matching asset IDs. Hook lines 24–29 resolve the new IDs; signature line 80 changes and active line 81 becomes false immediately. Effect line 88 clears open/restores the view. No asynchronous asset fetch is needed to invalidate the old selection. |
| Exactly two mounted canvases at test 587 | `walkthrough-viewer-canvas-layer.tsx:94–110` maps the two retained floor IDs to one `AssetCanvas` each, keyed by floor ID. Link overlay is separate; `page-links/sheet-preview.tsx:37–42` emits an inert raster image, not another AssetCanvas. |

No exact product lifecycle defect is established by these branches. The
exit callback restores the captured view and clears open
(`use-viewer-page-links.ts:82–87`); the active guard suppresses the overlay
before effect cleanup on readonly or asset replacement. The actual viewer
renders it only when `pageLinks.active && pageLinks.currentKey`
(`walkthrough-viewer.tsx:463`). Changing effect scheduling or increasing a test
timeout is not justified by this source review.

There is a concrete coverage gap in the test: none of its three Link clicks
(574, 577, 582) is followed by an assertion that the overlay opened. Thus its
absence checks can pass without exercising an active Link session. Before a
fix is claimed, add an open-state precondition after each entry (and the
mounted-canvas baseline), retaining the existing exit assertions. For tool
selection also assert Draw's pressed state, so a click blocked by another
interaction cannot masquerade as successful tool switching. These are test
recommendations, not edits or an explanation of this run's failure.

The immediate next step is to read the retained terminal error and failing
line. If it identifies a failed state assertion, compare that transition with
the exact branch above and fix only the owning path. If it identifies whole-
test timing without a state mismatch, localize the three lifecycle stages in
the existing focused smoke suite (separate cases or bounded stage markers)
under its unchanged timeout. Preserve the full viewer and existing preview
stub; do not add an artificial exit or replace lifecycle hooks with mocks.
Do not infer a CPU-load, animation, accessibility-query or storage cause from
the reported 20,804 ms alone.
