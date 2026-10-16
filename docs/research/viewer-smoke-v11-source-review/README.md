# Viewer smoke v11 source review

This is an unapplied, unexecuted fixture proposal. Root full-v11 was still running at review; its final failure traces were unavailable. The early report says four smoke cases, two failures, 29,101ms total: page-link workflow 13,175ms and retirement workflow 12,912ms. Elapsed time alone does not establish timeout, failed assertion or a product regression. The 45,009ms archive stress failure belongs to a separate suite and is outside this proposal.

The smoke source is Git blob `8dea75154f180e0751f7ea39e48e14091f76f64d` in both the isolated a621 base and observed root `4a8a583c386854d460512e39554a6a3ebdeb7acd`. The eight reviewed source files match the observed root exactly; `review.json` records their blobs and SHA256s. The saved log projection is an early observation, not a terminal receipt.

## Confirmed fixture issue

The real stroke-layer hook calls the relative annotations API at `stroke-layer/use-stroke-annotation-state.ts:94`. The PNG fixture has no saved annotations, but leaves this HTTP boundary connected to Node's global fetch. Four saved stderr entries report failure to parse the authored relative floor URLs. This is saved-stroke loading, not imported-PDF annotation loading. The hook catches the exception, clears its per-page request cache and warns at lines121–128. Thus a failed-load/retry path is exercised unnecessarily. The log does not prove that this path caused either case failure or consumed a material fraction of its time.

The proposed HTTP fixture returns an empty annotation payload, consistent with `annotationsByPage: {}`. It keeps the real stroke-layer hook, rendered canvas, request/cache/state transitions and component lifecycle. Every actual request is checked after cleanup against the two exact authored annotation paths and the existing credentials/Accept options; unexpected fetches fail the fixture rather than being silently accepted. Global fetch is restored in `finally`.

## Query cost and bounded proposal

The two link cases already scope role queries with `within(viewer-toolbar)` and `within(viewer-page-link-overlay)`. Calling these global accessible queries would be inaccurate. Remaining synchronous queries for explicit aria-labelled toolbar/edge/candidate buttons can select their exact native button by label, then assert accessible name, visibility, enabled state and absence of hidden/inert ancestors before dispatch. The proposal changes only those synchronous interactions. This avoids repeated general role/name discovery for controls whose explicit label is already the contract. No speed improvement is measured or promised; direct visibility assertions still have a cost.

The installed Testing Library role query computes accessible names and filters candidates with `isInaccessible` (`node_modules/@testing-library/dom/dist/queries/role.js`, around185), which traverses ancestor visibility (`role-helpers.js:61`). It is a plausible fixture cost, not a profile of this failed run. The existing scoped async pin and saved-connection `findByRole` waits remain unchanged. Continue/Add/Open/Done text-button queries remain semantic role queries. No `hidden:true` query permits hidden controls to be clicked.

The real `WalkthroughViewer`, page-link hook, mounted page canvases, preview fixture, real UI event handlers, selection popup, page-link validation, local-store attempt and all original behavior assertions remain. There is no engine mock, storage-success override, callback invocation replacing user actions, snapshot replacement, timer shortcut or timeout change. Link workflow retains its10s fixture budget; retirement retains its original default5s budget. Request mocking is an authored HTTP seam, not evidence of API/auth/RLS correctness.

## Operations and synchronization retained

The full workflow mounts two image floors with an existing pin; opens actual notes popup; enters Link; selects Page2; reviews and adds the reciprocal connection; awaits the actual Manage button; navigates Page2; exits; checks inert removal, scroll restoration, original DOM nodes/popup identity and stored scale; asserts no annotation/node write; reopens and checks the saved neighbor. The second case enters Link, switches to Draw, re-enters, transitions readonly/edit, replaces asset identities, awaits overlay retirement and checks exactly two canvases.

`use-viewer-page-links.ts:50` loads asynchronously, and lines66–70 save then publish actual state. The existing async Manage-button wait is the correct UI synchronization boundary and remains. The preview session is already an authored async boundary. The focus animation uses two rAF callbacks for `data-arrived`, but neither case asserts animation timing; there is no evidence to replace those callbacks or change their clocks. The asset-change exit wait also remains. No arbitrary promise flush or delay is proposed.

## Execution withheld

Only source reads, eight small source hash comparisons, proposal generation and patch applicability checking were performed. No application files were edited; no project imports, tests, browser, DB/WASM, compiler, server or archive operation ran. No claim of physical accuracy or application latency follows from this review.

After root's terminal trace and source-freeze release, apply the proposed patch only if still justified, then run the existing four-case file unchanged in scope and original case limits on Node22 with one worker, followed by leaf lint. Preserve the full-v11 failures and any new failed attempt; do not infer a successful full application gate from a focused pass. If the final trace identifies a different defect, adapt the concrete fixture correction to that evidence before execution.

The patch uses zero context to avoid whitespace-only unified-diff context lines in the stored artifact. Its source blob is pinned above; check/apply with `git apply --unidiff-zero --check` / `git apply --unidiff-zero` only after verifying that exact source.
