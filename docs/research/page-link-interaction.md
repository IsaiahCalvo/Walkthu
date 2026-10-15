# Directional page connections: interactive prototype

October 15, 2026 (America/New_York).

## Review the interaction

Development route: `/dev/indoor-page-links`. It returns `notFound()` in production, following existing dev-route conventions. Synthetic SVG plan artwork and local React state only: no auth bypass, customer plan, storage call, database mutation, tracking input or paid service.

The initial example has six sheets and two connections. Sheet 1's right edge already names Sheet 2. Select it to see the connected thumbnail, title, floor, reciprocal side, open-page action and explicit unlink/replace actions. Empty plus buttons open a searchable picker. Candidate rows show thumbnail, title, sheet number, physical floor or unassigned status, connection count and opposite-edge availability. Selecting a row stages the change; confirmation updates both pages.

Try the four-sheet loop manually: connect Sheet 1 below to Sheet 3, open Sheet 3, then connect its right edge to Sheet 4. Existing Sheet 4 above → Sheet 2 and Sheet 2 left → Sheet 1 close the loop. The desktop overview offers “Load connected loop” and “Reset sample.” Its 2×2 arrangement is illustrative fixture composition, not inferred metric placement.

Occupied sides require explicit replacement review naming every displaced connection. Unlink requires confirmation and removes both directions. Self-links, duplicate pairs on another side, known different-floor links and contradictory directional cycles are blocked. Missing physical floor grouping leaves a new relationship **pending**. Native modal keyboard behavior, visible focus, real buttons, current/selected announcements and a live result region support accessible interaction. Mobile uses a horizontally scrollable page rail and four edge controls. State resets on reload.

## Model meaning and boundaries

`apps/web/src/lib/indoor-page-links.ts` stores one relationship with an implicit opposite side, avoiding independently mutable reciprocal records. Replacement removes displaced relationships atomically before adding the new one. The pure model never consumes or changes physical position, live floor state, sensor calibration, annotation position or zoom.

Directions mean top/right/bottom/left **as the sheets are displayed**, assuming common orientation. They do not mean global north/east, metric offsets, corresponding seam points, traversable doors or alignment transforms. One neighbor per edge and unit-grid cycle consistency are prototype restrictions, not validation of arbitrary sheet sizes or metric alignment. Cycle checking uses unit adjacency offsets only to check ordering consistency. Rotated or irregular sheet layouts need a richer explicit contract before physical reasoning is possible. Pending adjacency is tentative, not a verified same-floor tracking constraint. Unknown sheets cannot bridge two components with different confirmed floors; connectivity never assigns a physical floor identity.

Both endpoint asset IDs are recorded. `retainCurrentPageLinks` invalidates both directions when pages disappear or their active asset changes. The model test covers this, but the UI does not simulate asset replacement. Persistence, collaboration, orientation editing, floor assignment and concurrent mutations remain outside this prototype.

## Existing Walkthru integration points

Read-only inspected sources:

- `apps/web/src/components/viewer/floor-rail-model.ts`: `deriveSheetEntries` enumerates active-asset pages. A `SheetEntry.key` is `${floorId}:${pageIndex}`. `pageIndex` is zero-based; `sheetNumber` is a display ordinal. Persist identities using the key and asset revision, not numbering alone.
- `apps/web/src/lib/walkthrough-read-model/types.ts`: `FloorRecord` has `id`, `name`, `level_index`, `active_asset_id`, and `floor_assets`. An upload can include several PDF pages of different physical floors. Names, page order and `level_index` do not prove physical grouping. `FloorAssetRecord.id` binds the revision.
- `apps/web/src/components/viewer/floor-rail-sheets-panel.tsx`: `onJump(floorId, pageIndex)` already opens a sheet and can serve reciprocal navigation. It must not change a physical location estimate.
- `apps/web/src/components/viewer/use-floor-rail-thumbnails.ts`: existing thumbnail loading can provide real previews later. This isolated route uses generated SVG fixtures.

`page-link-sheet-adapter.ts` converts actual `SheetEntry[]`, explicitly resolved active asset IDs, and **per-sheet** physical grouping into `LinkPage[]`. Missing grouping remains null; missing asset bindings omit the page. Its test uses real `deriveSheetEntries` for a three-page upload spanning two known physical floors plus an unknown page.

For product integration, supply real sheet/asset metadata and thumbnails, expose edge controls in the selected page's viewer layer, and replace fixture state with an authorized persistence adapter. Server authorization, atomic conflict checks and concurrent/revision consistency remain required work. Editing a note on an old sheet must never become an implicit “I am here now” observation. No viewer hotspot, shared schema, real database schema or existing product workflow changed here.

## Validation

Focused tests: **18 pass** across model, UI and actual-sheet adapter. They cover all four reciprocal sides, four-quadrant closure, contradictory cycles, duplicate/self/deleted pages, explicit replacement of two occupied sides, reciprocal unlink, revision invalidation, missing/different physical floors, existing-neighbor display, picker staging and pending-floor behavior. Scoped ESLint passes. Both React best-practices checklists were applied: small stable component boundaries, event-driven updates, lazy initial state, no remote data waterfall, direct imports, pure derived state, native modal semantics and explicit focus restoration.

Web typecheck was attempted: the shared installed dependency tree lacks `@electric-sql/pglite`, producing existing Postgres-test errors and downstream implicit-any diagnostics. No owned-file TypeScript error was reported. The integrating owner will run aggregate verification after consolidation.

Browser skill was read; its required `js` runtime tool is unavailable. Rendered QA uses already-installed cloud Playwright/Chromium, with no added browser dependencies. QA covers desktop/mobile, connection review, reciprocal navigation, the four-page loop, replacement cancellation, different/unknown floor handling, unlink, Escape/focus restoration, console health and horizontal overflow. Desktop 1440×1000 and mobile 390×844 checks passed, including all of the flows above; no page errors or console errors were observed. The shared shell emits an inherited libheif webpack warning. The lane handoff records screenshot paths.

```sh
npm run test:web -- src/lib/indoor-page-links.test.ts src/components/dev/indoor-page-links/indoor-page-links.test.tsx src/components/dev/indoor-page-links/page-link-sheet-adapter.test.ts
npm run lint -w @walkthrough/web -- src/components/dev/indoor-page-links src/app/dev/indoor-page-links src/lib/indoor-page-links.ts src/lib/indoor-page-links.test.ts
```

For isolated local preview use the web dev server with valid public environment configuration. QA uses localhost port 3014 with dummy local-only Supabase public configuration and no session cookies; existing auth middleware remains intact. The UI makes no Supabase requests. The surrounding app layout retains its usual auth setup.
