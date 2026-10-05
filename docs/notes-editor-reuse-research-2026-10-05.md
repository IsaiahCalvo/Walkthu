# Notes editor and table reuse research — October 5, 2026

## Recommendation

Use Walkthru's existing Tiptap/ProseMirror document editor as the first app reuse
path for tables, lists, body text and headings. Keep the approved Survey controls
and canvas presentation. Use Notesnook and BlockNote as interaction references.
Continue the separate BlockSuite foundation evaluation for the full canvas; this
research does not replace that lab or integrate it into the app.

The shared conversation is [Research table UI Libraries](https://chatgpt.com/share/6ac3f0f3-e398-83ea-a23e-db848363a5b2).
Its initial markdown retrieval returned only “Chat history.” Its raw page
contained the serialized conversation, from which the actual research answer and
source links were recovered. The generated mockup and replacement Site from
that conversation were not used as design direction or deployment targets.

## What is already in the real app

Verified at private branch HEAD 8b60aeb26ec86900f1d9526a4f7b087974891ad7:

- apps/web/package.json already declares Tiptap 3.22.5-compatible dependencies:
  StarterKit, React, ProseMirror, table extensions, TaskList and TaskItem.
- tiptap-editor.tsx configures StarterKit; paragraph/heading alignment; nested
  task items; and TableKit with resizable tables and custom cell/header extensions.
- tiptap-toolbar-model.ts already calls insert/delete row/column, merge/split,
  header toggling, and vertical-alignment commands.
- tiptap-table-styles.ts stores vertical alignment on cell/header nodes.
- A custom DrawingCanvas node is configured; draw.io is currently disabled.
  Neither establishes the standalone Survey canvas's shape/gesture semantics.

This app editor, the custom study, and the BlockSuite lab are separate surfaces.
Existing app code establishes source reuse opportunities, not fresh runtime
verification. No app files or dependencies were changed in this work.

## Requested content types

| Content | Reusable foundation | What Walkthru still supplies |
| --- | --- | --- |
| Body text | Tiptap paragraph/text nodes, marks, transactions and history | Approved typography, floating selection controls, keyboard accessory |
| Titles | Heading node with configured levels | “Title” creation choice and visual style |
| Bullet/number lists | StarterKit/list extensions and list-item commands | Lists inside Text, conversion rules and compact choices |
| Checklists | TaskList + nested TaskItem | Checkbox styling, checked-state preservation and touch targets |
| Text boxes | Rich text hosted inside a canvas object or custom node view | Signed X/Y bounds, drag/resize, fill/border, scene selection |
| Tables | TableKit/prosemirror-tables selections and structural transactions | Edge rails, action menus, cell colors/borders, mobile sheets |
| Shapes/ink | Existing Survey geometry and scene tools; separate BlockSuite surface candidate | Exact picker, arrow endings, partial erase, snapping and scene history |

A text box is not simply a text-editor extension that automatically supplies
canvas dragging/resizing. Likewise, rich-text tables do not supply canvas pan,
pinch, world-coordinate growth, or whole-object transforms.

## Candidates verified against primary sources

| Candidate | Useful pieces | Fit and limits |
| --- | --- | --- |
| Tiptap + ProseMirror Tables | CellSelection, row/column commands, merge/split, headers, column resizing; paragraphs, headings, task lists | Best immediate app fit because already installed/configured. UI remains customizable. Core repositories are MIT; hosted products and additional paid components are separate. |
| BlockNote | Paragraphs/headings/list blocks; table widths, header rows/columns, cell colors and merge/split options | Strong block-editor comparison. Advanced table example uses core/react/mantine and table options; it is not automatically an XL feature. Repository core is MPL-2.0; XL packages are GPL-3.0 or commercial. Switching would change content/schema/UI and require migration work. |
| Notesnook | Top column controls, left row controls, insert/delete/move, merge/split and cell properties, resizing across platforms | Best interaction reference for our row/column controls. Its repository is GPL-3.0; the shared conversation's broad open-source label is not permission to copy it without honoring that license. |
| Quill Resizable Table | Row/column/whole-table drag resizing, edge plus buttons, context commands | MIT plugin, but coupled to Quill. README does not establish merge/split or complete mobile/keyboard support. Adding Quill beside existing engines creates another content/history model. |
| Lexical table | Table headers, cell selection/navigation and copy/paste | Another editor foundation; current docs explicitly exclude nested tables and describe pasted nested content removal. More integration work than reusing the existing app editor. |
| BlockSuite/AFFiNE lab | Real document/edgeless models, native text/table/drawing, signed coordinates | Existing full-canvas candidate. Current lab 0.22.4 uses internal TestWorkspace and browser-local Yjs/localStorage; supported adapters, cloud persistence and approved Survey UI are still missing. |

The conversation also referenced CKEditor, Univer, Tablesmit, Apple Numbers,
Google Sheets and AG Grid. Those are additional references, not newly tested
dependencies here. Spreadsheet/data-grid products address larger data workflows;
they do not replace the note editor or canvas scene. No package was installed on
the strength of the shared conversation alone.

## Concrete table improvements to take from the references

1. Reveal top column rails and left row rails for an active table. Keep quick
   insertion at the bottom/right edges and make the target row/column explicit.
2. Use editor cell/row/column selections, rather than deriving every command from
   whichever DOM cell last held focus. Structural changes use engine transactions.
3. Keep separate text formatting, cell styling and structural actions. Use the
   copied Survey picker for color; support fill, border and vertical alignment
   through stored node attributes.
4. Add merge/split only with a valid rectangular cell selection and model-backed
   rowspan/colspan invariants. Reuse app commands already present; verify menu
   enablement and Undo instead of implementing another DOM-only algorithm.
5. Use visible touch controls and a mobile action sheet. Preserve the keyboard
   accessory for typing. Wide tables scroll within the table rather than forcing
   tiny unreadable columns.
6. Offer direct resizing plus a keyboard/tap alternative, and preserve cell
   content/selection through resize, reorder, list conversion and one-step Undo.

For app work, first audit the existing Tiptap table commands with real gestures.
For the full canvas, test the same acceptance set against the existing BlockSuite
lab before choosing a shared model. Do not let Tiptap and BlockSuite both own the
same document/history without an explicit adapter and persistence contract.

## Source changes prepared for the two browser comments

The current study index.html now removes the trailing scroll-hint arrow and its
animation-time overflow measurement. Initial choices share row width equally;
chosen panel icons share the left portion while formatting occupies the right.
The 47px secondary row and existing straight icon animation are retained.

Mobile Snap is moved, as the existing button, into the bottom rail opposite the
attachment button. A three-column header layout centers the complete zoom/fit
control independently of Back and Undo/Redo.

Root owns index.html. No parallel writers or engine/library replacement occurred.
These source edits have syntax checks only: visual fit, touch targets, toolbar
animation and live event behavior are unverified.

## Verification and publication limits

The current cloud runtime reports enforced unrestricted policy, but shell
requests to GitHub, npm and the existing Site's managed Git remote all still fail
with proxy CONNECT 503. Node is 24.19.0, not Node22; Claude Code is absent; bundled
headless Chromium is missing and no callable internal browser is exposed.

A fresh credential for the same existing Site can be issued, but its managed
source cannot be fetched/pushed from this executor. The bundled Sites workflow
script is also unavailable through executor skills or cloud resource reads.
No Site version was saved/deployed. The live Site remains version 2 at the same
URL. No replacement Site, here.now URL, model substitution, local browser access
or app/backend writes were used.

Resume with Node22, working proxy access, bundled headless Chromium and
authenticated claude-opus-5-5 --effort medium plus fresh adversarial reviewers.
Check all toolbar states at 320/375/390/740/1200, Snap toggling and zoom/fit, run
the portable suite, and publish this source on the same Site.

## Primary sources read

- [Shared conversation](https://chatgpt.com/share/6ac3f0f3-e398-83ea-a23e-db848363a5b2)
- [Tiptap tables](https://tiptap.dev/docs/editor/extensions/nodes/table),
  [headings](https://tiptap.dev/docs/editor/extensions/nodes/heading),
  [task lists](https://tiptap.dev/docs/editor/extensions/nodes/task-list),
  [MIT license](https://github.com/ueberdosis/tiptap/blob/main/LICENSE.md)
- [ProseMirror Tables source/API](https://github.com/ProseMirror/prosemirror-tables),
  [license](https://github.com/ProseMirror/prosemirror-tables/blob/master/LICENSE)
- [BlockNote advanced table example](https://www.blocknotejs.org/examples/ui-components/advanced-tables),
  [table model/options](https://www.blocknotejs.org/docs/features/blocks/tables),
  [license split](https://github.com/TypeCellOS/BlockNote/blob/main/LICENSE.txt)
- [Notesnook table interactions](https://notesnook.com/help/rich-text-editor/tables),
  [license](https://github.com/streetwriters/notesnook/blob/master/LICENSE)
- [Quill Resizable Table README](https://github.com/abhijeetsatpute/quill-resizable-table),
  [MIT license](https://github.com/abhijeetsatpute/quill-resizable-table/blob/main/LICENSE)
- [Lexical tables and nesting limitation](https://lexical.dev/docs/packages/lexical-table)
- Private branch: apps/web/package.json; pin-layer/tiptap-editor.tsx,
  tiptap-toolbar-model.ts and tiptap-table-styles.ts; blocksuite-lab/README.md;
  cloud handoff and current audit reports.
