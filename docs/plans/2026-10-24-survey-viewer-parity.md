# Survey viewer parity

Approved scope: copy the deployed Survey viewer's actual source wherever it fits, including PDF rendering, text selection, zoom, menus, tabs and hover tooltips, drag/drop, rails, toolbars, and other viewer behavior. Reference: Survey 4f3abfb7dc7c75627ac8bae408f42d15162350ac. Base: deployed Walkthru 1f796db16443301b2175aedac3bc46c580245193.

Keep Walkthru colors, pins, existing pinned tools, saved content and Notes/Media/Audio/Summary. Do not add Spaces, Survey mode, Layers, or replace the pinned tools. No schema changes or public customer-data fixtures. Do not deploy without separate approval.

## Task 1: Tabs and tab menus

Ownership: tab-shell tab-strip, tab-pill, tab state/actions, and a new survey tab-source folder only; coordinate tab-shell.tsx before changing it. Copy Survey's real TabBar, tooltip timing/placement, DnD and menu source with Walkthru persistence adapters. Match full-name hover, mouse/keyboard reorder, home pinning, tab activation/close/middle-close, context menus, overflow, and saved order. Preserve unsaved data and current Walkthru controls. Implement tests first for close/reorder and menu behavior; run focused web tests and typecheck. Record copied-source paths and exact changes in the report; do not commit until parent runs full checks.

## Task 2: Rendering, text selection, zoom, menus and drag/drop

Ownership: root agent owns viewer/PDF modules, source sync script/manifest and dependency changes. Update existing source snapshots from the deployed Survey ref. Copy actual Survey text selection and raster scheduling/rendering code where possible; keep host document identities, page operations, annotations, pins and saving. Match live zoom anchoring, fit/scroll, render retention, sharpness, canceled work, PDF native selection, gesture handoffs, canvas/annotation/page/bookmark menus and drag/drop. Test source behavior and host adapters, including stale async work and turned/copied pages. Read Next installed guides before changes. Use an owned local PDF fixture for browser tests, never customer writes.

## Task 3: Rails, chrome and integration

Ownership: root agent owns floor rail, global workspace rail, zoom controls, toolbar chrome and viewer composition. Copy Survey sizes, icons, spacing, panel toggles/headers, tooltip rules and panel motion. Adapt the top-right area to Walkthru's four existing panels. Keep existing pinned tools. Complete a mismatch checklist against live Survey; do not silently omit viewer behavior beyond the exclusions. Task 1 and Task 2 expose existing host interfaces; serialize edits to shared files.

## Task 4: Verification and review

Use focused failing-then-passing tests for behavior changes. Run full npm run verify:lint with VITEST_MAX_WORKERS=2. Compare reference and local rendered behavior with the Codex in-app browser and owned fixtures; record actual results separately from source/test coverage. Exercise tabs/hover/menu/reorder, page menus, drawing/text/selection, zoom/scroll/fit, PDF raster changes, rails and existing pins/pinned tools. Review the whole diff independently. Fix material findings. Keep exact remaining limits visible. On any commit or push, check service-alert email after one minute. No deployment is part of this change.
