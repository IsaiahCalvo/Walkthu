# Survey controls in Walkthru

Current source reference: deployed Survey `4f3abfb7dc7c75627ac8bae408f42d15162350ac` (stable and Nightly deployment metadata checked October 24, 2026). This port starts from deployed Walkthru `1f796db16443301b2175aedac3bc46c580245193` on `codex/survey-viewer-parity`. No deployment is part of this branch.

## October 24 source port

The approved plan is `docs/plans/2026-10-24-survey-viewer-parity.md`. Keep Walkthru colors, pins, existing pinned tools, saved content and Notes/Media/Audio/Summary. Do not import Spaces, Survey mode or Layers. No schema/RLS changes.

The sync manifest pins 28 exact Survey source snapshots and 18 reviewed source adapters to the deployed SHA. `node scripts/sync-survey-runtime.mjs --source=<Survey checkout>` checks both source and destination hashes; `npm run test:survey-runtime` also checks the checked-in provenance without needing a sibling checkout. Host adapters retain document identity, existing annotation persistence, native PDF links/forms and Walkthru tab/rail state.

- Copied Survey TabBar, tooltip and reorder source. Real host actions handle activate, reorder, close, bulk close, rename and queued PDF downloads. Closed menus stay mounted so download requests work before opening the rail menu. Cold/no-PDF requests and async failures show visible feedback.
- Copied the retained PDF raster component, resolution choice, cache/queue helpers and native text layer. The last raster stays visible while a replacement draws. A document-wide queue favors visible pages, delays sharpening during interaction and releases canceled work. Decoded-page trimming receives the real PDF document and source page index; a 14-page component regression checks mounted-page protection and off-screen cleanup.
- Copied Pan's 200ms text-hover lifecycle. The host distinguishes a text press from an active pan, checks saved/imported mark geometry above glyphs, and lets native text/form/link targets receive input. The transparent pin overlay keeps pin targets active; capture-safe blank-page clicks dismiss pin popups without treating pan/text drags as clicks.
- Rail strips are 48px, panels 260px, headers 36px, and toolbar rows 36px. Source icons, hints, panel motion, fit controls and page/zoom controls use Walkthru colors. Existing pinned dock tools and sizes remain. Left panels retain their state while hidden.
- Fit, zoom, scrollbars and spring bounds share the width between open rails. Typed manual zoom stays manual when a panel changes. Grid uses Survey spacing and paints above PDF rasters. Actual snapping helpers drive host line endpoints and individual host mark transforms; final-angle rotation snapping handles already-turned marks.
- Canvas menus use Survey's actual canvas/page builders, including Select all on page and Paste in place. Existing page, bookmark, annotation, clipboard and history actions remain connected to host data.
- Readonly Notes cannot enqueue saves, upload or edit text/drawings; drawing nodes show their saved image. Owner note editing and drawing stay enabled. This fixes a pre-existing readonly guard gap found during rail QA.

### Browser evidence

Used the Codex in-app browser for live Survey and the owned local synthetic PDF. Used an isolated free local headless browser for hover, native drag and viewport-size checks; no personal browser, copied profile or cookies. Live Survey supplied rail/toolbar dimensions, menus and source behavior; local fixtures supplied safe interaction checks.

Observed: real tab drag changes order; right-click opens the tab menu; full-name hover works at 1280/900/390px with no document overflow. Native Text Select drag selects the PDF title. Pan waits 200ms, then its native drag selects text. A real PDF widget accepts typed input and native link/form targets are topmost in hit testing. Fit Page places the 624px page at x328..952 between panels ending x308 and starting x972. Typed 150% stays 150% after a panel opens; pin position remains 26%. The grid paints above both raster layers. Actual canvas right-click exposes source Select all/Paste in place and page operations. Existing pinned Pen remains present with its saved width/opacity/color. Readonly Notes remains open without an auth redirect and has no edit tools.

### Proof limits

The dev fixture is synthetic and unauthenticated. Browser checks do not prove live rename/export completion, authenticated Notes persistence, physical iPad/pen behavior, or WebKit. Existing action/integration tests cover the save adapters. Page calibration is hidden because Walkthru has no measurement/calibration engine. This branch does not add Survey measurement tools, pin snapping, imported-mark snapping or group-transform snapping. Pins and their pinned tools intentionally keep Walkthru behavior. No claim of full application-feature parity or error-retry/device proof follows from this viewer port.

### Current checks

`VITEST_MAX_WORKERS=2 npm run verify:lint` passed after the last code fixes: 82 shared, 1,999 web and 172 mobile tests (2,253 app tests), plus 35 Survey provenance/source-behavior tests, seven credential-access tests and 11 bundle-audit tests. Lint, all three typechecks, shared/web production builds and client-bundle checks passed. A separate source-check against the exact deployed Survey checkout passed for 28 snapshots and 18 reviewed adapters. Independent review found no remaining material defect in the examined paths. Prior release checks below are historical evidence only.

## Prior base release status

## Prior base release status

The reported callout, selection, toolbar and dense-page zoom issues are fixed and verified. Production deployment is pending for this release.

- A confirmed save-response bug removed formatted callouts after a successful PostgreSQL write. JSONB reorders object keys; Walkthru compared serialized strings. The response check now compares values, with both a PostgreSQL round-trip regression and rejection of actually changed formatting.
- Property rows overlay the center canvas. Both rails and the viewport keep the same bounds as tool rows open or close, including on phone widths.
- Box, Lasso and PDF Text Select use Survey's modes, remembered choice, icons and V / Alt+V / Shift+V shortcuts. Lasso uses Survey's original window/crossing/fence kernel, modifier operations, touch controls, coalesced pointer sampling and Space cycling. Unselected annotation drags begin area selection; selected annotations retain move/resize behavior.
- Selection lifecycle follows Survey's tool-switch policy: Select/Pan keep a pick, drawing drops it, and leaving Text Select ends its selection. Escape respects open editors and already-handled menu dismissal.
- A shared runtime provides current scale to drawing controls and node movement. Zoom, elastic edges and momentum are imported from versioned Survey source snapshots, with a source manifest and `npm run survey:check` / `survey:sync` workflow. Walkthru adapters own persistence, PDF identities, nodes and colors.
- Dense ink uses SVG selection paths rather than one invisible HTML box per segment. The same 600-annotation cloud-browser test improved from a 483 ms to a 33 ms 95th-percentile frame interval. Neither pass rebuilt saved paths or measured per-page SVG scale during zoom. These are local development measurements, not a guarantee for every device.
- Browser mounting restores saved zoom/tool state without hydrating mismatched server defaults over it.

This is an internal shared interaction runtime with host adapters. It does not embed Survey's complete application or replace Walkthru's data model.

Already live: drawing/erasing performance improvements, the circular eraser cursor, spring return and flick mechanics, zoom limits, fixed rails, Survey icons, shared color/dropdown controls and viewport scrollbars.

Released controls:

- Survey text and callout placement, editing, caret behavior, formatting, remembered styles and anchored controls. Escape finishes editing; the discard button cancels. Native PDF output preserves Unicode, wrapping, fonts and leader geometry.
- Survey annotation menus and keyboard actions, including copy, paste, duplicate, lock, stacking order and shared undo/redo. Color drags preview immediately and save once on release.
- Complete page menus: copy, duplicate, blank insertion, deletion, rotation, mirror, reset, cut/paste and moves. Page changes preserve source identities and share annotation undo/redo. Reset clears mirrors, matching Survey.
- Page copies include independent nodes, notes, drawings, attachments, audio ranges and imported annotation edits. Pending source notes finish saving before copying; committed content refreshes without remounting the viewer. Storage copies use independent paths so deleting one page cannot delete another page’s files.
- Rotated and mirrored pages retain correct drawing, node, eraser, selection, text and high-resolution PDF coordinates. New text stays upright on a turned page; existing annotations turn with their page. Export follows the same rotation-then-mirror order.
- Notes use Survey’s width, eraser-size and color/opacity controls, remember each tool’s settings and use a circular eraser without crosshairs. Translucent strokes composite once per gesture; drawing serialization runs after the gesture instead of on every move.

Walkthru retains its node/media/audio data model and richer notes editor. Survey’s simpler marker-note model does not replace those features. Account, billing and other unrelated application workflows are outside this control port.

## Validation

This release passes `VITEST_MAX_WORKERS=2 npm run verify:lint`: 82 shared, 1,924 web and 172 mobile application tests (2,178 total), all typechecks, lint, the production build and client-bundle checks. The seven credential-recovery tests and the source-manifest guard also pass. Nineteen interaction kernels match the read-only Survey reference.

Rendered checks cover JSONB-ordered callout saves and reload, fixed rails at desktop/phone widths, native PDF text selection, Box/Lasso selection, Pan click versus drag, actual touch lasso controls, proportional node zoom and 600 retained annotations. Notes drawing/erasing and the circular cursor pass separately.

Focused PostgreSQL tests exercise authenticated annotation validation, page revision conflicts, atomic content copies, retry/undo/redo behavior, invalid identities and access rejection. Server-action tests verify independent attachment paths and safe cleanup after failed or uncertain saves.

Owned desktop and phone browser fixtures check drawing, erasing, highlighter opacity, text/callout editing and menus, page operations, node movement on rotated pages, note saves before copying and refreshed copied content. PDF.js raster comparisons check native text and page rotation/mirroring. The fixtures use local authenticated-action responses. Live checks cover validators, database permissions, the production domain and static assets; they do not modify customer notes or attachments.

The previous release's complete `VITEST_MAX_WORKERS=2 npm run verify:lint` run passed: 82 shared, 1,912 web and 172 mobile application tests (2,166 total), lint, all typechecks, the production build and client-bundle audit. The latest focused credential-recovery suite also passed all seven checks.

Production HTTP checks pass for the homepage and stylesheet. The text/callout SVG assets match the checked-in source. The development drawing fixture correctly returns 404 in production. No error/fatal runtime logs were reported for the new deployment in the checked ten-minute window.

## Database and deployment

Walkthru’s project is `whykqvjslxprlyztwcbp`. The connected Supabase MCP is scoped to Survey (`cvamwtpsuvxvjdnotbeg`) and rejects Walkthru access. The user-authorized CLI/HTTPS Management API path previously applied and verified:

- `20261017015328_survey_annotation_text_and_line_style.sql`
- `20261017215856_walkthrough_page_display_order.sql`

Newly applied and verified migrations:

- `20261018004408_survey_callout_text_format.sql`
- `20261018004432_survey_page_delete_restore.sql`
- `20261018004433_survey_page_operations.sql`
- `20261018004702_survey_page_copy_rpc_boundary.sql`

A fresh authorized login restored access. The credential is now saved in protected files outside Git, with a committed recovery command and runbook. Fresh-process checks passed with no CLI credential file or environment token. Twelve live validator cases pass; function ACLs, empty search paths and virtual-page guards are verified. The public page-copy RPC is an authenticated-only invoker wrapper; its authorized copy transaction runs in the private schema. Five PostgreSQL tests cover that boundary and content-copy behavior. The new advisor warning is cleared; the existing [leaked-password-protection warning](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) remains unchanged. Local migration filenames match Supabase’s recorded versions. No customer content or Survey database rows were changed during these checks. See [Supabase access](supabase-access.md).
