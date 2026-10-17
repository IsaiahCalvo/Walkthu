# Survey parity audit — Walkthru web app

Status: **in progress; not a complete Survey port**. Reference: `/workspace/Survey`, inspected read-only. Target: the web app served at `walkthru.tools`, including the floor-plan viewer and notes. This document separates confirmed fixes from remaining implementation and validation work.

## Confirmed defects addressed in this patch

| Surface | Defect | Change and evidence |
| --- | --- | --- |
| Annotation persistence | TypeScript accepts `text` and `lineStyle`, but the checked-in PostgreSQL validator rejected those keys. Production had a separate September migration accepting them, with weaker checks for whitespace-only text and simultaneous text/shape data. Mocked action tests did not exercise the RPC contract. | An additive migration reconciles `private.annotation_stroke_point_count`. PostgreSQL tests create, update, delete and restore text through the authenticated mutation RPC. The migration is applied to Walkthru; eight live validator cases pass, and function grants remain restricted to `postgres`. |
| Text placement | The editor and saved annotation used different origins and widths, including separate edge clamps. | Click/drag placement and save use one box; existing rotated text reopens from its original corners. Geometry regression tests cover reversed drags, page edges and rotated boxes. |
| Text editing | Selection hit targets could cover the editor. Editing an existing text box lost its dimensions/rotation; wrapped content could clip. | The editor renders above hit targets, preserves the original box, grows for wrapped content within page bounds, commits on completion/outside press/tool change and cancels with Escape. |
| Annotation properties | Selected annotations used an older color/width panel. Text restyling changed stroke width instead of font size; opacity and line style were missing. | Creation and selection now share Survey property controls. Selected text updates font size; shapes retain line style and opacity. |
| Shape opacity | Shape creation hard-coded opacity to 1 despite showing the selected opacity in preview. | Preview and committed shapes preserve the selected opacity. |
| Session restoration | Text and callout were omitted from valid saved tool identities. | Both tools now survive session decoding. |
| List scrollbars | Left/right rails and other lists painted native tracks with different widths. | Survey's overlay scrollbar implementation and geometry are ported. Native tracks are hidden; scrolling shows a 5px overlay, holds 600ms and fades over 200ms without changing layout width. Installation covers home, settings, viewer rails, notes and menus that use the host's scrolling classes. |

## Confirmed gaps still open

| Priority | Surface | Reference and required work |
| --- | --- | --- |
| P1 | Page context menu | Survey's `sidebar/pageMenuItems.js` and `sidebar/PageActionsMenu.jsx` share real cut/copy/paste/duplicate/blank/rotate/mirror/reset/delete operations. Walkthru's `floor-rail-sheets-panel.tsx` has no context-menu handler or corresponding page-operation model. Porting only the rows would leave nonfunctional controls. |
| P1 | Page drag/drop | Walkthru thumbnails are marked `draggable` but have no drag-start/drop handlers. There is no persisted PDF page-order model. Implement stable page identity and transactional page operations before exposing a working reorder UI; preserve node, annotation, bookmark, search, export and undo associations. |
| P1 | Callout parity | Current callouts are bordered text rectangles. Survey also has a leader, knee, arrow tip and separate edit handles. This is an implementation gap, not an icon difference. |
| P1 | Annotation context menu | Survey has shared annotation/page context actions; native Walkthru annotations lack the equivalent menu. Wire actual selection/history actions and maintain readonly behavior. |
| P1 | Text export fidelity | `pdf-export/annotation-mapping.ts` reduces a rotated text box to its axis-aligned bounds. `adaptText` writes a FreeText dictionary without a normal appearance stream. Rotation, wrapping, font metrics and callout appearance need export/read-back coverage. |
| P2 | Canvas scrollbars | Survey has draggable viewport scroll shuttles in addition to list hints. Walkthru's transform-only canvas has no equivalent viewport scrollbar component. The list scrollbar port does not solve this gap. |
| P2 | Rich text annotations | Survey supports richer text formatting and editing. Walkthru's native text annotation model currently stores plain text, color, opacity and font size. Notes use a separate rich editor. |

## App-wide inventory and validation boundaries

| Area | Audit disposition |
| --- | --- |
| Floor-plan annotations: pen, highlighter, eraser, line, arrow, rectangle, ellipse, text, callout, selection, history | Source save/render/edit paths inspected. Fixes and open gaps above. PostgreSQL and component regressions exercise save contracts; production writes require the migration and a permitted test session. |
| Notes: rich editor, drawing canvas, global notes, node notes | Separate drawing/editor implementation identified; shared picker and dismissal ports remain in place. Scrollbar installation covers its scroll containers. Full rich-text control parity still requires a dedicated reference interaction pass. |
| Left rail: sheets, search, bookmarks | Sheets defects confirmed above. Existing bookmark tree/reorder and search implementations are present with regression coverage; their complete visual/keyboard parity is not certified by this patch. |
| Right rail: notes, media, audio, summary | Fixed rail strips and panel overlays remain. Source scrolling and editor ownership inspected. Real uploads, transcription and meeting-note generation require an authorized test session. |
| Viewer navigation: wheel, touch, flick, fits, page jump, zoom limits, extents | Earlier Survey mechanics and rail positioning remain; previous desktop/phone checks cover spring return and stable tool positions. Canvas scrollbar parity remains open. |
| Nodes, templates and pinned tool sets | Existing domain-specific implementations and tests retained. Do not equate Survey counters with Walkthru nodes without preserving node notes/media/audio and template persistence. |
| Home: walkthrough list/grid, search/filter, upload, rename/delete, templates | Source entry points and scrolling surfaces inventoried. Existing functional tests provide regression coverage, not proof of complete Survey UI parity. |
| Tabs, session restoration and inactive viewers | Source persistence/ownership paths inspected; missing text/callout tool identities fixed. Existing tab restore, close, active-viewer and readonly tests remain required. |
| Sharing, public viewer, PDF download/export | Existing authorization and snapshot/export tests remain required. Text export gaps above remain open. |
| Account, organization, settings, sign-in and billing | Separate application workflows inventoried. Live auth/payment/account mutations were not performed; no matching Survey workflow is claimed as ported or verified. |

## Database release verification

The app's configured Supabase project is `whykqvjslxprlyztwcbp`. The MCP connection listed only Survey (`cvamwtpsuvxvjdnotbeg`) and rejected Walkthru access. A user-authorized CLI login subsequently confirmed access to Walkthru. No changes were made to Survey's database.

The [Supabase MCP documentation](https://supabase.com/docs/guides/ai-tools/mcp#configuration-options) describes single-project scoping as optional (`project_ref`); account-level connections can access multiple permitted projects. The MCP authorization and the CLI login have separate access scopes.

The CLI's linked query preflight stalled while initializing a direct database login role. The authenticated HTTPS Management API succeeded using the CLI login. The targeted migration was applied through the documented `POST /v1/projects/{ref}/database/migrations` endpoint, which recorded version `20261017015328`. The local migration filename matches that recorded version. Production's previous September wrapper and legacy validator were inspected before replacement; no customer annotation rows were changed during verification.

`supabase/migrations/20261017015328_survey_annotation_text_and_line_style.sql` changes only validation and grants no new access. Live checks accepted valid text, callout, dashed line and pen payloads and rejected invalid styles, whitespace-only text, oversized fonts and simultaneous text/shape data. Page operations and the remaining gaps above still require implementation; this patch must not be described as a completed whole-app port.

Local validation passed: `npm run verify:lint` (82 shared, 1,828 web and 172 mobile tests, lint, typechecks, production build and client-bundle audit). Desktop and phone browser checks exercised text drag/create/save/reopen/edit and rail scrolling with local action fixtures; live authenticated persistence is not verified.
