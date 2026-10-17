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
| Page reordering | Thumbnail cards had a `draggable` attribute without drag handlers or shared persistence. | A revision-checked, invoker-only RPC persists source-page references separately from display positions. Rail, canvas and page navigation use the same order; an active floor's PDF export retains its reordered pages. Mouse, keyboard and touch-hold dragging are implemented with Survey's sensors, transitions, axis lock and calm auto-scroll settings. A quick touch swipe scrolls instead of reordering. |
| Page menu foundation | Thumbnails had no right-click or overflow menu. | Survey's shared menu builder, rows and icons are ported. Right-click, overflow-button and keyboard context menus provide working cut/paste and move controls; multi-selection moves as a block. Unsupported operations remain omitted through Survey's `available` contract. This is not the complete page menu port. |
| Page export identity | Changing only rail order would leave downloads in source order. | PDF export reorders existing page objects after annotation baking. A read-back test confirms that native annotations, saved strokes and form widgets remain with their original pages and that form values survive. Export waits for page-order persistence. |

## Confirmed gaps still open

| Priority | Surface | Reference and required work |
| --- | --- | --- |
| P1 | Remaining page operations | Reordering, cut/paste and move controls are implemented in the page-order pass. Copy/duplicate, blank insertion, delete, rotation, mirror and reset still require the corresponding persisted content/transformation operations, including node content and imported annotation handling. Survey's menu rows for these operations remain omitted until the operations work. |
| P1 | Page history | Page order has conflict protection and failed-save rollback, but page operations are not yet integrated into the annotation Undo/Redo timeline. They must share chronological undo/redo with drawing and editing. |
| P1 | Callout parity | Current callouts are bordered text rectangles. Survey also has a leader, knee, arrow tip and separate edit handles. This is an implementation gap, not an icon difference. |
| P1 | Annotation context menu | Survey has shared annotation/page context actions; native Walkthru annotations lack the equivalent menu. Wire actual selection/history actions and maintain readonly behavior. |
| P1 | Text export fidelity | `pdf-export/annotation-mapping.ts` reduces a rotated text box to its axis-aligned bounds. `adaptText` writes a FreeText dictionary without a normal appearance stream. Rotation, wrapping, font metrics and callout appearance need export/read-back coverage. |
| P2 | Canvas scrollbars | Survey's draggable viewport scroll shuttles are implemented in the current unreleased navigation pass. Desktop browser checks cover both axes, proportional dragging, extent clamping, rail wheel/zoom, hover growth and fade-through click behavior. Survey's phone layout hides them. Release verification is pending. |
| P2 | Rich text annotations | Survey supports richer text formatting and editing. Walkthru's native text annotation model currently stores plain text, color, opacity and font size. Notes use a separate rich editor. |

## App-wide inventory and validation boundaries

| Area | Audit disposition |
| --- | --- |
| Floor-plan annotations: pen, highlighter, eraser, line, arrow, rectangle, ellipse, text, callout, selection, history | Source save/render/edit paths inspected. Fixes and open gaps above. PostgreSQL and component regressions exercise save contracts; production writes require the migration and a permitted test session. |
| Notes: rich editor, drawing canvas, global notes, node notes | Separate drawing/editor implementation identified; shared picker and dismissal ports remain in place. Scrollbar installation covers its scroll containers. Full rich-text control parity still requires a dedicated reference interaction pass. |
| Left rail: sheets, search, bookmarks | Persisted page reordering and the working subset of Survey's page menu are implemented in the page-order pass. Stable source keys preserve bookmark/search targets; rail and zoom page numbers follow display order. Existing bookmark tree/reorder and search implementations are present with regression coverage; complete parity is not certified. |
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

## Page-order release verification

The applied migration is `supabase/migrations/20261017215856_walkthrough_page_display_order.sql`. It adds page-order metadata to walkthroughs and an invoker-only save RPC using existing write access. The new read model depends on these columns, so this code must not be deployed before the migration is applied and verified.

A fresh user-authorized CLI login restored access after the execution environment restarted. The targeted migration was applied through the HTTPS Management API and recorded as version `20261017215856`; the local filename matches. Live metadata checks confirm both non-null columns and defaults, an invoker-only function with an empty search path, authenticated execution and no anonymous or service-role execution. Every existing walkthrough retains its default empty order and revision zero; no customer page order was changed during verification. Production deployment `dpl_DmMSnef6v55migFTo7xusRSYZp7o` is READY at commit `0ee0590`; the `walkthru.tools` alias resolves to that exact commit. The homepage and shared editor/scrollbar CSS return successfully. No error/fatal runtime logs were recorded for that deployment in the checked ten-minute window.

The full `npm run verify:lint` gate passed: 82 shared, 1,842 web and 172 mobile tests (2,096 total), lint, typechecks, production build and client-bundle audit. Focused validation: PostgreSQL checks cover owner/editor writes, read-only/outsider rejection, stale revisions, acknowledged retries and malformed/foreign/replaced identities. Hook checks cover optimistic rollback, competing saves, payload hydration during a save and late responses from another walkthrough. Browser checks at 1440×1000 and 390×844 cover mouse/keyboard reordering, cut/paste, multi-page dragging, canvas order, attached nodes/drawing overlays and the mobile menu. Touch input separately distinguishes scrolling from hold-and-drag. Browser actions use a local PDF and local server-action fixtures; no customer page order was changed. The Browser connector exposes no runtime tool in this environment; these checks use the existing owned cloud Playwright harness.

## Current navigation pass

Survey's `ViewportScrollbars` component and axis geometry are ported with a small adapter from native scroll offsets to Walkthru's live transform. The shuttles retain Survey's 12px rails, 3px/6px thumb widths, minimum 36px length, 700ms hold and 200ms fade. Hidden rails do not wake on hover or intercept drawing. Taking a shuttle cancels pan and zoom glides. The host subscribes to transform changes without forcing a whole-viewer React render on every pan frame. The adapter preserves source-page coordinates and has no persistence/schema changes.

A rendered check also found that the zoom-out limit reconstructed document height using a different page gap than the actual layout. On the eight-page fixture this left 10.26px of overflow at minimum zoom. Wheel, pinch and zoom controls now use the measured document column with Survey's minimum-scale function, removing the residual overflow. Tests cover actual gaps/borders, wide content and the absolute minimum bound.

Focused component coverage also verifies that disabling an inactive viewer releases its shuttle, clears the global drag cursor and prevents a stale drag from resuming. Desktop browser checks caught an active pan flick with a shuttle and confirmed that pen-mode shuttle dragging makes no annotation mutation request. No browser page errors occurred. These checks use the same local PDF/action fixtures as the page-order pass.
