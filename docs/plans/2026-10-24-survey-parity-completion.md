# Complete deployed Survey viewer parity

## Spec and global constraints

Authority: the user's current request and live audit in this chat. Base: deployed Walkthru7769cf4; reference deployed Survey4f3abfb7 at /tmp/walkthru-survey-reference-4f3abfb7. Copy actual Survey code wherever possible. The fixed tool group icons stay centered; Select's Rectangle/Lasso/Text options occupy the loadout to the RIGHT of all group icons and morph with Draw/Shapes/Text using Survey's real transition. Formatting rows and their whole-row motion follow Survey; Escape dismisses a light popup first and otherwise puts down the tool to Pan. Preserve editing caret/focus and selected-mark styling. Keep Walkthru colors, pins, existing pinned tools and Notes/Media/Audio/Summary. Exclude Spaces, Survey mode, Layers and imported Survey pin/counter tools. No customer-data test edits, no paid browser, no personal browser, no credentials in logs. Deploy to production when all required checks and review pass; release permission is explicit in this request.

## Task 1: Toolbars and subtoolbars

Root ownership: viewer-toolbar.tsx/tests, annotation-tool-dock and text/callout controls, use-viewer-tool-state and shortcuts, toolbar-related vendored modules/styles, viewer shell wiring and source sync manifest. Extract actual AppShell toolbar layout/state/markup through a narrow host adapter; copy useLoadoutTransition, loadoutTransition, iconMorph and dependencies, QuickStyleControls and up-to-date size controls. Test failing-first: right-of-group Select loadout, morph transition across families, selected-mark group context, Escape and popup/editor ownership, quick colors, typed/continuous widths, border/fill, font/caret focus, responsive overflow and reduced motion. Hold pins/pinned tools and right panel APIs stable.

## Task 2: Native PDF text markup

Worker ownership: new text-markup host modules, copied TextSelectionActionBar/QuickMenu and pdfTextMarkup helpers, PDF selection capture hookup in pdf-base-scale-page.tsx, annotation data normalization/actions and PDF export helpers needed for persisted text markup. Do not edit viewer-toolbar.tsx, annotation-tool-dock, stroke-layer.tsx, source manifest or pin files. Expose a separate TextMarkupToolbar host component and documented events/state API for root to mount. Use actual selection quads converted to normalized page coordinates, safe link handling, render/save/reload/undo/export. Redaction must remove underlying content at export, never claim visual covering is secure redaction. If a safe native-redaction path does not exist, implement it before enabling Apply Redact. Test real DOM selection geometry, rotation/mirror, stale viewer, validation, persistence/history and native PDF output. No schema/RLS migration mixed with UI work. Worker must coordinate shared stroke metadata with root before type changes.

## Task 3: Shapes and measurement

One worker after Task2 ownership handoff: shape geometry, stroke-layer.tsx, shape metadata validators/export and measurement calibration state/modules; new actual Survey polygon/polyline/cloud/measurement source. Root registers actual tool IDs and toolbar adapters. Preserve existing pin geometry and erase/text/callout paths. Add real multi-click/Enter/Escape/Shift behavior and persisted calibrated measurements with undo/reload/export; no inert toolbar tools. Add source Cloud line style and independent border/fill. Test geometry, multi-point editing, measurement units/calibration, export and validator round trips. Coordinate root's shared style and tool IDs; no concurrent writes to validator modules.

## Task 4: Rails, menus, zoom and fit

Worker leaf ownership after Task3: floor-rail sheets/search/bookmarks UI, thumbnail cache/helpers, sheet-page-menu and context-menu CSS. Copy real Survey thumbnail sizing, density/resolution, bookmark header controls, search focus/grouped snippets and menu sizes/items. Preserve data/actions. Source canvas menu includes Set page scale via actual Task3 calibration event. Remove host-only Paste/Move up/down where Survey does not show them. Root owns zoom/fit coordinate integration: displayed percent uses Survey point scale while host normalized pin geometry stays stable; page gaps and Fit Page reserve the same overlay room. Test typed percent, cursor anchor, mixed pages, panel bands, overlays, thumbnails, search and menu actions.

## Task 5: Remaining controls and snapping

Root/one worker serialized write ownership: copy shortcut-help and export UI source with real host actions, expose actual available history, wire imported/group mark snapping through actual source helpers. No fake history rows or inert print/export. Test current viewer ownership, keyboard precedence, selected groups/imported marks and save/cancel paths. Preserve existing Walkthru recording controls and pin tool store.

## Task 6: Review, browser proof and release

Run source provenance checks, focused meaningful tests, full VITEST_MAX_WORKERS=2 npm run verify:lint. Compare same PDF in live Survey and local synthetic fixture, at desktop/narrow widths. Test toolbar positions, family morph frames, row swaps/leaving, Escape, selections and all new controls. Use owned synthetic files and action fixtures for edits; no customer edits. Independent whole-branch review, fix material findings with regression tests. Commit/push reviewed code, check related service-alert email after one minute, deploy exact SHA to existing walkthrough Vercel production project, verify walkthru.tools mapping, HTTP/build/runtime checks and live viewer. Keep physical-device proof separate. Do not call all gaps fixed while an in-scope tool/action is missing.
