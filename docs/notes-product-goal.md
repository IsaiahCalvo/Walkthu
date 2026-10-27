# Notes capture goal

Make General Notes a quick place to capture a fact, customer commitment, checklist or sketch during a site walkthrough. Keep text, text boxes, lists, optional tables, shapes and ink on one sheet in the existing Notes rail, pin Notes, and expanded editor.

## Current implementation goal

- Start at a clear top-left corner. The sheet extends right and down; navigation and new objects cannot escape above or left of that corner.
- Preserve saved notes, drawings, recovery drafts, history, authorization and the same mounted sheet across rail changes and expansion. Existing content at negative model coordinates remains accessible through a logical origin offset rather than deletion.
- Text immediately writes or resumes flowing text. Avoid separate Inline, Body and Title creation choices. Text boxes are secondary spatial labels.
- Keep Survey-style Callout beside Text box within Text. Use tip-first placement, a rich label and elbowed pointer; palette choices sit left of a divider and appearance settings sit right. Preserve native formatting, separate label movement, whole-callout movement, explicit handles, cancellation, history, save/reload and readonly safety.
- Make checklists quick to reach. Keep other list types and optional table insertion available without a dedicated Table category.
- Make erasing predictable: Partial carves painted ink, Whole removes a complete original stroke, and other note objects erase atomically on painted contact. Keep one undo/save operation per gesture and preserve readonly/lock boundaries.
- Keep compact Shapes and Draw controls. Selecting an existing object exposes its controls. Pen, Eraser and Undo remain easy to reach.
- Keep chrome minimal without shrinking the tool set. Use icon-only toolbar actions with the viewer’s shared hover/focus tooltips, large touch targets and complete contextual menus. Keep numeric settings visible. Avoid long instruction paragraphs and unnecessary toolbar rows.
- Show paragraph style, lists, text marks and persistent left/center/right alignment while editing. Desktop caret editing and touch writing both have access; preserve caret and selection after commands.
- Keep text formatting inside Notes, with a below-text fallback and a touch keyboard accessory. Provide keyboard access and return to the editor.
- Keep the formatting bar and its dropdowns inside the visible canvas below the toolbars. Follow native pan/scroll/zoom and hide formatting when its text leaves the canvas.
- Group formatting actions into accessible menus when a narrow or short canvas cannot fit one row. Every action remains reachable without scrolling the page or canvas.
- Repeating the current Checklist, Bullet or Number command removes that list formatting without losing text, marks, alignment or history. Mixed selections receive the requested list type consistently.
- Idle navigation combines blank-space drag to pan and object click/drag to select or move. Armed shape, callout, drawing and eraser tools reserve dragging. Rectangles, ellipses, lines, arrows and callouts use a transient drag preview and return to idle after release; no click stamps. Lines/arrows have free endpoints and a smaller middle bend handle, with one Undo step per gesture and cancellation without document edits. Click-only text-box and table placement still allow blank-space pan and object movement; a normal click places the new object. Clicking an armed creation tool again returns to idle. Keep text editing, resize and rotate gestures native.
- Temporary panning preserves the selected text, armed tool and document. Middle-button navigation never pastes the primary selection. Space inside editable text keeps normal typing behavior.
- Keep note scope accessible and preserve the surrounding walkthrough/pin context without adding a General Notes title to the compact header. Preserve server-acknowledged save status and errors/retry. Give the writing entry the same comfortable touch height as other controls.
- Offer Go to start and readable fit-width navigation. Preserve spatial positions rather than shrinking a long sheet to fit its entire height.

## Acceptance

Verify direct writing, resume, paragraph/style/mark/list commands, checked items, text-box/table/shape/ink creation and editing, erasing, history, save/reload, interrupted saves, retry/recovery, readonly mutation denial, document switching, expansion and narrow desktop/touch layouts. Exercise wheel, pan, zoom, fit, resize, placement and movement at the origin. Compare page/Notes/media/audio/Summary timings using the existing repeatable generated fixtures. The separate under-50ms performance goal remains open until measured and complete.

For significant Notes UI/UX changes, use several proposal and adversarial sub-agents at extra-high reasoning. Compare their proposals against rendered desktop/touch evidence, preserve keyboard access, implement the useful changes, and repeat the review after fixes. Agent reviews complement interaction tests; they do not replace them.

These editing and navigation changes are browser-only. Existing authorized read/navigation agent tools retain validated semantic note access; no write/delegation grant is added. AgentID activation and durable delegated authorization remain separate owner decisions.

This goal applies to Notes in the web app at walkthru.tools. The native capture app's readonly canvas preview is a documented parity gap; a native editing implementation requires an explicit platform design rather than assuming browser code runs in React Native.
