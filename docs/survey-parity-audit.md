# Survey controls in Walkthru

Reference: `/workspace/Survey`, inspected read-only. Scope: matching drawing, annotation, page and navigation controls in the floor-plan viewer and notes.

## Release status

The requested control changes are implemented and the database updates are applied. The latest application changes have not yet been deployed. Production remains at `d7ed0a696f37f7e81273c9c6dd5c0cc48e8bf83c` while the final release build is checked.

Already live: drawing/erasing performance improvements, the circular eraser cursor, spring return and flick mechanics, zoom limits, fixed rails, Survey icons, shared color/dropdown controls and viewport scrollbars.

Implemented for the next release:

- Survey text and callout placement, editing, caret behavior, formatting, remembered styles and anchored controls. Escape finishes editing; the discard button cancels. Native PDF output preserves Unicode, wrapping, fonts and leader geometry.
- Survey annotation menus and keyboard actions, including copy, paste, duplicate, lock, stacking order and shared undo/redo. Color drags preview immediately and save once on release.
- Complete page menus: copy, duplicate, blank insertion, deletion, rotation, mirror, reset, cut/paste and moves. Page changes preserve source identities and share annotation undo/redo. Reset clears mirrors, matching Survey.
- Page copies include independent nodes, notes, drawings, attachments, audio ranges and imported annotation edits. Pending source notes finish saving before copying; committed content refreshes without remounting the viewer. Storage copies use independent paths so deleting one page cannot delete another page’s files.
- Rotated and mirrored pages retain correct drawing, node, eraser, selection, text and high-resolution PDF coordinates. New text stays upright on a turned page; existing annotations turn with their page. Export follows the same rotation-then-mirror order.
- Notes use Survey’s width, eraser-size and color/opacity controls, remember each tool’s settings and use a circular eraser without crosshairs. Translucent strokes composite once per gesture; drawing serialization runs after the gesture instead of on every move.

Walkthru retains its node/media/audio data model and richer notes editor. Survey’s simpler marker-note model does not replace those features. Account, billing and other unrelated application workflows are outside this control port.

## Validation

Focused PostgreSQL tests exercise authenticated annotation validation, page revision conflicts, atomic content copies, retry/undo/redo behavior, invalid identities and access rejection. Server-action tests verify independent attachment paths and safe cleanup after failed or uncertain saves.

Owned desktop and phone browser fixtures check drawing, erasing, highlighter opacity, text/callout editing and menus, page operations, node movement on rotated pages, note saves before copying and refreshed copied content. PDF.js raster comparisons check native text and page rotation/mirroring. The fixtures use local authenticated-action responses; they do not establish live persistence for the pending release.

The final complete `VITEST_MAX_WORKERS=2 npm run verify:lint` run passed: 82 shared, 1,911 web and 172 mobile tests (2,165 total), lint, all typechecks, the production build and client-bundle audit.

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
